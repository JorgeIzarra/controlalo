using System.Text.Json;
using Controlalo.Api.Datos;
using Controlalo.Api.Web;
using Controlalo.Core;
using Microsoft.AspNetCore.Http;
using Microsoft.Azure.Functions.Worker;
using Microsoft.EntityFrameworkCore;

namespace Controlalo.Api.Funciones;

public record MovimientoNuevo(DateTimeOffset? FechaUtc, decimal? Monto, string? Comercio, int? CategoriaId, string? Nota);

/// <param name="Nota">JsonElement para distinguir "no viene" de null (borrar la nota).</param>
public record CambioMovimiento(
    DateTimeOffset? FechaUtc, decimal? Monto, string? Comercio, int? CategoriaId, TipoMovimiento? Tipo,
    JsonElement Nota, bool? AplicarAlComercio);

public record CambioLote(List<int>? Ids, int? CategoriaId, TipoMovimiento? Tipo);

public class FuncionesMovimientos(ControlaloDb db)
{
    private const string ExcluidoAMano = "Excluido a mano";

    /// <summary>Límites UTC de un mes de America/Panama.</summary>
    public static IQueryable<FilaMovimiento> DelMes(IQueryable<FilaMovimiento> consulta, DateOnly mes)
    {
        DateTimeOffset Inicio(DateOnly d)
        {
            var mediodia = new DateTimeOffset(d.Year, d.Month, d.Day, 12, 0, 0, TimeSpan.Zero);
            return new DateTimeOffset(d.Year, d.Month, d.Day, 0, 0, 0, MesPanama.HoraLocal(mediodia).Offset).ToUniversalTime();
        }

        DateTimeOffset desde = Inicio(mes), hasta = Inicio(mes.AddMonths(1));
        return consulta.Where(m => m.FechaUtc >= desde && m.FechaUtc < hasta);
    }

    [Function("ListarMovimientos")]
    public async Task Listar(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "movimientos")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var consulta = db.Movimientos.AsNoTracking();

        if (req.Query["mes"].ToString() is { Length: > 0 } mes) consulta = DelMes(consulta, Http.Mes(mes));
        if (req.Entero("categoriaId") is { } categoria) consulta = consulta.Where(m => m.CategoriaId == categoria);
        if (req.Query["tipo"].ToString() is { Length: > 0 } texto)
        {
            var tipo = texto switch
            {
                nameof(TipoMovimiento.Gasto) => TipoMovimiento.Gasto,
                nameof(TipoMovimiento.Excluido) => TipoMovimiento.Excluido,
                _ => throw new Fallo(400, "El tipo debe ser Gasto o Excluido."),
            };
            consulta = consulta.Where(m => m.Tipo == tipo);
        }
        if (req.Query["porRevisar"].ToString() is { Length: > 0 } revisar)
        {
            var porRevisar = revisar switch
            {
                "true" => true,
                "false" => false,
                _ => throw new Fallo(400, "El parámetro porRevisar debe ser true o false."),
            };
            consulta = consulta.Where(m => m.PorRevisar == porRevisar);
        }
        if (req.Query["q"].ToString().Trim() is { Length: > 0 } q)
        {
            var normalizado = Comercios.Normalizar(q);
            consulta = consulta.Where(m => m.ComercioNormalizado.Contains(normalizado) || m.Nota!.Contains(q));
        }

        var pagina = Math.Clamp(req.Entero("pagina") ?? 1, 1, 100_000);
        var tamano = Math.Clamp(req.Entero("tamano") ?? 50, 1, 200);
        var total = await consulta.CountAsync(ct);
        var elementos = await consulta
            .OrderByDescending(m => m.FechaUtc).ThenByDescending(m => m.Id)
            .Skip((pagina - 1) * tamano).Take(tamano)
            .ToListAsync(ct);
        await req.Responder(new { elementos, total, pagina, tamano });
    }

    [Function("CrearMovimiento")]
    public async Task Crear(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "movimientos")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var nuevo = await req.Leer<MovimientoNuevo>();
        var comercio = Comercio(nuevo.Comercio);
        if (nuevo.CategoriaId is { } categoria) await ExigirCategoria(categoria, ct);

        var ahora = DateTimeOffset.UtcNow;
        var m = new FilaMovimiento
        {
            Fuente = FilaMovimiento.Manual,
            IdExterno = Guid.NewGuid().ToString("N"),
            FechaUtc = Fecha(nuevo.FechaUtc),
            Comercio = comercio,
            ComercioNormalizado = Comercios.Normalizar(comercio),
            Monto = Monto(nuevo.Monto),
            Moneda = "USD",
            Nota = Nota(nuevo.Nota),
            CreadoUtc = ahora,
            ActualizadoUtc = ahora,
        };
        if (nuevo.CategoriaId is null)
            await ClasificarPorReglas(m, ct);
        else
            (m.Tipo, m.CategoriaId, m.ClasificacionManual) = (TipoMovimiento.Gasto, nuevo.CategoriaId, true);

        db.Movimientos.Add(m);
        await db.SaveChangesAsync(ct);
        await req.Responder(m, 201);
    }

    [Function("EditarMovimiento")]
    public async Task Editar(
        [HttpTrigger(AuthorizationLevel.Anonymous, "patch", Route = "movimientos/{id:int}")] HttpRequest req, int id)
    {
        var ct = req.HttpContext.RequestAborted;
        var cambio = await req.Leer<CambioMovimiento>();
        var m = await db.Movimientos.FindAsync([id], ct) ?? throw new Fallo(404, "No existe el movimiento.");

        if (cambio.FechaUtc is not null || cambio.Monto is not null || cambio.Comercio is not null)
        {
            if (m.Fuente != FilaMovimiento.Manual)
                throw new Fallo(409, "La fecha, el monto y el comercio solo se cambian en movimientos manuales.");
            if (cambio.FechaUtc is not null) m.FechaUtc = Fecha(cambio.FechaUtc);
            if (cambio.Monto is not null) m.Monto = Monto(cambio.Monto);
            if (cambio.Comercio is not null)
            {
                m.Comercio = Comercio(cambio.Comercio);
                m.ComercioNormalizado = Comercios.Normalizar(m.Comercio);
                if (!m.ClasificacionManual) await ClasificarPorReglas(m, ct);
            }
        }
        if (cambio.Nota.ValueKind == JsonValueKind.Null) m.Nota = null;
        else if (cambio.Nota.ValueKind != JsonValueKind.Undefined)
            m.Nota = Nota((cambio.Nota.ValueKind == JsonValueKind.String ? cambio.Nota.TextoSano() : null)
                ?? throw new Fallo(400, "La nota debe ser un texto."));

        if (cambio.CategoriaId is { } categoria && categoria != m.CategoriaId) await ExigirCategoria(categoria, ct);
        Reclasificar(m, cambio.CategoriaId, cambio.Tipo);
        if (cambio.AplicarAlComercio == true)
            await AplicarAlComercio(m, cambio.CategoriaId ?? throw new Fallo(400, "Falta la categoría para aplicar al comercio."), ct);

        m.ActualizadoUtc = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        await req.Responder(m);
    }

    [Function("EditarMovimientos")]
    public async Task EditarLote(
        [HttpTrigger(AuthorizationLevel.Anonymous, "patch", Route = "movimientos")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var cambio = await req.Leer<CambioLote>();
        var ids = cambio.Ids?.Distinct().ToList() ?? [];
        if (ids.Count is 0 or > 1000) throw new Fallo(400, "Indica entre 1 y 1000 movimientos.");
        if (cambio.CategoriaId is null && cambio.Tipo is null) throw new Fallo(400, "Indica la categoría o el tipo.");
        if (cambio.CategoriaId is { } categoria) await ExigirCategoria(categoria, ct);

        var movimientos = await db.Movimientos.Where(m => ids.Contains(m.Id)).ToListAsync(ct);
        if (movimientos.Count != ids.Count) throw new Fallo(404, "Algún movimiento no existe.");
        foreach (var m in movimientos)
        {
            Reclasificar(m, cambio.CategoriaId, cambio.Tipo);
            m.ActualizadoUtc = DateTimeOffset.UtcNow;
        }
        await db.SaveChangesAsync(ct); // todo o nada
        await req.SinContenido();
    }

    [Function("BorrarMovimiento")]
    public async Task Borrar(
        [HttpTrigger(AuthorizationLevel.Anonymous, "delete", Route = "movimientos/{id:int}")] HttpRequest req, int id)
    {
        var ct = req.HttpContext.RequestAborted;
        var m = await db.Movimientos.FindAsync([id], ct) ?? throw new Fallo(404, "No existe el movimiento.");
        if (m.Fuente != FilaMovimiento.Manual) throw new Fallo(409, "Solo se borran los movimientos manuales.");
        db.Movimientos.Remove(m);
        await db.SaveChangesAsync(ct);
        await req.SinContenido();
    }

    /// <summary>Un cambio a mano de categoría o tipo: desde aquí ninguna regla lo toca.</summary>
    private static void Reclasificar(FilaMovimiento m, int? categoriaId, TipoMovimiento? tipo)
    {
        if (categoriaId is null && tipo is null) return;
        if (tipo is not null && !Enum.IsDefined(tipo.Value)) throw new Fallo(400, "Tipo no válido.");
        if (tipo == TipoMovimiento.Gasto && m.Moneda != "USD")
            throw new Fallo(409, "Un movimiento en otra moneda no puede contar como gasto.");

        m.Tipo = tipo ?? m.Tipo;
        m.CategoriaId = categoriaId ?? m.CategoriaId;
        if (m.Tipo == TipoMovimiento.Gasto)
        {
            m.MotivoExclusion = null;
            m.CategoriaId ??= DatosIniciales.SinCategoriaId;
        }
        else
        {
            m.MotivoExclusion ??= ExcluidoAMano;
        }
        m.ClasificacionManual = true;
        m.PorRevisar = false;
    }

    private async Task ClasificarPorReglas(FilaMovimiento m, CancellationToken ct)
    {
        var reglas = (await db.Reglas.AsNoTracking().ToListAsync(ct)).Select(r => r.ARegla());
        var c = Clasificador.Clasificar(m.Comercio, m.Moneda, m.EstadoBanco, reglas);
        (m.Tipo, m.MotivoExclusion, m.CategoriaId, m.PorRevisar) = (c.Tipo, c.MotivoExclusion, c.CategoriaId, c.PorRevisar);
    }

    /// <summary>RF-09: crea o actualiza la regla Exacto del comercio.</summary>
    private async Task AplicarAlComercio(FilaMovimiento m, int categoriaId, CancellationToken ct)
    {
        var regla = await db.Reglas.SingleOrDefaultAsync(
            r => r.Patron == m.ComercioNormalizado && r.TipoCoincidencia == TipoCoincidencia.Exacto, ct);
        if (regla is null)
        {
            regla = new FilaRegla { Patron = m.ComercioNormalizado, TipoCoincidencia = TipoCoincidencia.Exacto, CreadoUtc = DateTimeOffset.UtcNow };
            db.Reglas.Add(regla);
        }
        (regla.Accion, regla.CategoriaId, regla.MotivoExclusion) = (AccionRegla.Categoria, categoriaId, null);
    }

    private async Task ExigirCategoria(int id, CancellationToken ct)
    {
        if (!await db.Categorias.AnyAsync(c => c.Id == id && c.Activa, ct))
            throw new Fallo(400, "La categoría no existe o está desactivada.");
    }

    private static DateTimeOffset Fecha(DateTimeOffset? f) =>
        f is { Year: >= 2000 and <= 9000 } fecha ? fecha.ToUniversalTime() : throw new Fallo(400, "La fecha no es válida.");

    private static decimal Monto(decimal? monto) =>
        monto is { } m && Montos.Valido(m) ? m : throw new Fallo(400, "El monto debe ser positivo y tener como máximo 2 decimales.");

    private static string Comercio(string? comercio)
    {
        var limpio = comercio?.Trim() ?? "";
        return limpio.Length is > 0 and <= 200 && Comercios.Normalizar(limpio).Length is > 0 and <= 200
            ? limpio
            : throw new Fallo(400, "El comercio debe tener entre 1 y 200 caracteres.");
    }

    private static string? Nota(string? nota) =>
        nota?.Length > 1000 ? throw new Fallo(400, "La nota admite como máximo 1000 caracteres.")
        : string.IsNullOrWhiteSpace(nota) ? null : nota;
}
