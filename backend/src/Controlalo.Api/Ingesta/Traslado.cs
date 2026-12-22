using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Azure;
using Azure.Identity;
using Controlalo.Api.Datos;
using Controlalo.Api.Web;
using Controlalo.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Controlalo.Api.Ingesta;

/// <summary>Pasa el búfer a SQL (9.6), deduplicando (8.1) y clasificando (8.2).</summary>
public class Traslado(Bufer bufer, IServiceScopeFactory ambitos, ILoggerFactory logs, TimeProvider reloj)
{
    public static readonly TimeSpan Retencion = TimeSpan.FromDays(30);

    private readonly ILogger _log = logs.CreateLogger("Controlalo");
    // La app pide varias rutas a la vez: la segunda espera y ya ve los datos.
    private readonly SemaphoreSlim _turno = new(1, 1);
    private bool _migrada;

    // Un campo que falta o viene null es una entrada corrupta, no un movimiento a medias.
    private static readonly JsonSerializerOptions Estricto =
        new(Http.Json) { RespectNullableAnnotations = true, RespectRequiredConstructorParameters = true };

    /// <summary>Inicio de una petición de usuario: la base ya va a despertar.</summary>
    public async Task AntesDeUsarLaBaseAsync(CancellationToken ct)
    {
        await _turno.WaitAsync(ct);
        try
        {
            await using var ambito = ambitos.CreateAsyncScope();
            var db = ambito.ServiceProvider.GetRequiredService<ControlaloDb>();
            // Migra en el primer uso, nunca al arrancar: una ingesta no debe despertar la base.
            if (!_migrada)
            {
                await db.Database.MigrateAsync(ct);
                _migrada = true;
            }

            try
            {
                await TrasladarAsync(db, await bufer.LeerAsync(ct), ct);
            }
            // Sin conexión, el SDK de Azure lanza AggregateException tras sus reintentos.
            catch (Exception ex) when (ex is RequestFailedException or AuthenticationFailedException or AggregateException)
            {
                // Lo pendiente sigue en el búfer; el usuario puede ver lo que ya está en SQL.
                _log.LogError("Búfer no disponible: {Tipo}", ex.GetType().Name);
            }
        }
        finally
        {
            _turno.Release();
        }
    }

    /// <summary>Temporizador diario: con el búfer vacío no despierta la base.</summary>
    public async Task DiarioAsync(CancellationToken ct)
    {
        if ((await bufer.LeerAsync(ct)).Count > 0)
            await AntesDeUsarLaBaseAsync(ct);
    }

    private async Task TrasladarAsync(ControlaloDb db, List<EntradaBufer> entradas, CancellationToken ct)
    {
        if (entradas.Count == 0) return;
        var reglas = (await db.Reglas.AsNoTracking().ToListAsync(ct)).Select(r => r.ARegla()).ToList();
        foreach (var entrada in entradas)
        {
            try
            {
                if (entrada.Particion == Bufer.Movimientos)
                    await AgregarAsync(db, Leer<MovimientoBufer>(entrada), reglas, ct);
                else
                    await AgregarAsync(db, Leer<AvisoBufer>(entrada), ct);
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (Tuberia.EsDuplicado(ex))
            {
                // Otra instancia lo trasladó a la vez.
            }
            catch (Exception ex) when (ex is DbUpdateException or JsonException)
            {
                // Una entrada mala no bloquea las demás; se conserva hasta vencer la retención.
                _log.LogError("No se pudo trasladar una entrada: {Tipo}", ex.GetType().Name);
                db.ChangeTracker.Clear();
                if (entrada.Guardado > reloj.GetUtcNow() - Retencion || !await AvisarVencidaAsync(db, entrada, ct)) continue;
            }
            db.ChangeTracker.Clear();
            await bufer.BorrarAsync(entrada, ct);
        }
    }

    /// <summary>Antes de borrar una entrada vencida queda un aviso: nada se pierde en silencio (RF-03).</summary>
    private async Task<bool> AvisarVencidaAsync(ControlaloDb db, EntradaBufer entrada, CancellationToken ct)
    {
        try
        {
            await AgregarAsync(db, new AvisoBufer(
                IdDe(entrada.Datos), entrada.Guardado, "No se pudo guardar un aviso recibido", FilaAviso.Rechazado), ct);
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException ex) when (Tuberia.EsDuplicado(ex))
        {
            return true;
        }
        catch (DbUpdateException ex)
        {
            _log.LogError("No se pudo avisar de una entrada vencida: {Tipo}", ex.GetType().Name);
            db.ChangeTracker.Clear();
            return false;
        }
    }

    /// <summary>El id del mensaje si aún se puede leer; si no, una huella del contenido.</summary>
    private static string IdDe(string datos)
    {
        try
        {
            using var json = JsonDocument.Parse(datos);
            foreach (var nombre in (string[])["messageId", "id"])
                if (json.RootElement.ValueKind == JsonValueKind.Object && json.RootElement.TryGetProperty(nombre, out var v)
                    && v.ValueKind == JsonValueKind.String && v.TextoSano() is { Length: > 0 and <= 128 } id)
                    return id;
        }
        catch (JsonException)
        {
        }
        return "sin-id-" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(datos)));
    }

    private static T Leer<T>(EntradaBufer e) =>
        JsonSerializer.Deserialize<T>(e.Datos, Estricto) ?? throw new JsonException();

    private static async Task AgregarAsync(ControlaloDb db, MovimientoBufer m, List<Regla> reglas, CancellationToken ct)
    {
        if (await db.Movimientos.AnyAsync(x => x.Fuente == FilaMovimiento.Bac && x.IdExterno == m.MessageId, ct)) return;
        var c = Clasificador.Clasificar(m.Merchant, m.Currency, m.Status, reglas);
        var ahora = DateTimeOffset.UtcNow;
        db.Movimientos.Add(new FilaMovimiento
        {
            Fuente = FilaMovimiento.Bac,
            IdExterno = m.MessageId,
            FechaUtc = m.ReceivedAt.ToUniversalTime(),
            Comercio = m.Merchant,
            ComercioNormalizado = Comercios.Normalizar(m.Merchant),
            Monto = m.Amount,
            Moneda = m.Currency,
            Ultimos4 = m.CardLast4,
            TipoCompra = m.PurchaseType,
            EstadoBanco = m.Status,
            TextoFechaBanco = m.BankTimeText,
            Tipo = c.Tipo,
            MotivoExclusion = c.MotivoExclusion,
            CategoriaId = c.CategoriaId,
            PorRevisar = c.PorRevisar,
            CreadoUtc = ahora,
            ActualizadoUtc = ahora,
        });
    }

    private static async Task AgregarAsync(ControlaloDb db, AvisoBufer a, CancellationToken ct)
    {
        if (await db.AvisosNoLeidos.AnyAsync(x => x.Fuente == FilaMovimiento.Bac && x.IdExterno == a.Id, ct)) return;
        db.AvisosNoLeidos.Add(new FilaAviso
        {
            Fuente = FilaMovimiento.Bac,
            IdExterno = a.Id,
            FechaUtc = a.Fecha.ToUniversalTime(),
            Asunto = a.Asunto,
            Motivo = a.Motivo,
        });
    }
}
