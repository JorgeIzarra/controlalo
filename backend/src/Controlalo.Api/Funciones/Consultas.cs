using System.Globalization;
using System.Text;
using Controlalo.Api.Datos;
using Controlalo.Api.Ingesta;
using Controlalo.Api.Web;
using Controlalo.Core;
using Microsoft.AspNetCore.Http;
using Microsoft.Azure.Functions.Worker;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Controlalo.Api.Funciones;

/// <summary>Rutas que no usan la base.</summary>
public class FuncionesEstado
{
    [Function("Salud")]
    public async Task Salud([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "health")] HttpRequest req) =>
        await req.Responder(new { estado = "ok" });

    [Function("Yo")]
    public async Task Yo([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "me")] HttpRequest req) =>
        await req.Responder(new { sub = (string)req.HttpContext.Items["sub"]! });

    /// <summary>Recibe el preflight; la tubería lo responde antes de llegar aquí.</summary>
    [Function("Preflight")]
    public void Preflight([HttpTrigger(AuthorizationLevel.Anonymous, "options", Route = "{*ruta}")] HttpRequest req) { }
}

public class FuncionesTemporizador(Traslado traslado, ILoggerFactory logs)
{
    /// <summary>Una vez al día, 06:00 en Panamá (9.6).</summary>
    [Function("TrasladoDiario")]
    public async Task Diario([TimerTrigger("0 0 11 * * *")] TimerInfo temporizador, CancellationToken ct)
    {
        try
        {
            await traslado.DiarioAsync(ct);
        }
        catch (Exception ex)
        {
            // Sin relanzar: el host registraría el mensaje, que puede traer valores.
            logs.CreateLogger("Controlalo").LogError("El traslado diario falló: {Tipo}", ex.GetType().Name);
        }
    }
}

public class FuncionesConsultas(ControlaloDb db)
{
    [Function("Resumen")]
    public async Task Resumen([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "resumen")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var ahora = DateTimeOffset.UtcNow;
        var mes = req.Query["mes"].ToString() is { Length: > 0 } texto ? Http.Mes(texto) : MesPanama.De(ahora);

        var delMes = await FuncionesMovimientos.DelMes(db.Movimientos.AsNoTracking(), mes).ToListAsync(ct);
        var presupuestos = await db.Presupuestos.AsNoTracking().ToListAsync(ct);
        var categorias = await db.Categorias.AsNoTracking().ToDictionaryAsync(c => c.Id, ct);
        var r = Inicio.Calcular(
            mes, ahora,
            delMes.Select(m => new Movimiento(m.FechaUtc, m.Monto, m.Tipo, m.CategoriaId)),
            presupuestos.Select(p => new Presupuesto(p.CategoriaId, p.MontoMensual, p.VigenteDesde)));

        var alertas = r.Categorias.Select(c => (c.Aviso, CategoriaId: (int?)c.CategoriaId))
            .Prepend((r.Aviso, CategoriaId: (int?)null))
            .Where(a => a.Aviso != Aviso.Ninguno)
            .Select(a => new { nivel = a.Aviso == Aviso.Al100 ? 100 : 80, categoriaId = a.CategoriaId });

        await req.Responder(new
        {
            mes = mes.ToString("yyyy-MM"),
            r.Presupuesto,
            r.Gastado,
            r.Restante,
            r.PorcentajeUsado,
            promedioDiario = r.PromedioDiario ?? 0,
            r.Proyeccion,
            categorias = r.Categorias.Select(c => new
            {
                c.CategoriaId,
                categorias[c.CategoriaId].Nombre,
                categorias[c.CategoriaId].Icono,
                c.Gastado,
                c.Limite,
                c.PorcentajeUsado,
            }),
            alertas,
            porRevisar = delMes.Count(m => m.PorRevisar),
            avisosNoLeidos = await db.AvisosNoLeidos.CountAsync(a => !a.Resuelto, ct),
        });
    }

    [Function("Exportar")]
    public async Task Exportar([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "exportar")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var formato = req.Query["formato"].ToString();
        if (formato is not ("csv" or "json")) throw new Fallo(400, "El formato debe ser csv o json.");

        var movimientos = await db.Movimientos.AsNoTracking().OrderBy(m => m.FechaUtc).ThenBy(m => m.Id).ToListAsync(ct);
        var categorias = await db.Categorias.AsNoTracking().OrderBy(c => c.Id).ToListAsync(ct);
        req.HttpContext.Response.Headers.ContentDisposition = $"attachment; filename=controlalo.{formato}";
        if (formato == "json")
        {
            await req.Responder(new
            {
                movimientos,
                categorias,
                presupuestos = await db.Presupuestos.AsNoTracking().OrderBy(p => p.Id).ToListAsync(ct),
                reglas = await db.Reglas.AsNoTracking().OrderBy(r => r.Id).ToListAsync(ct),
                avisos = await db.AvisosNoLeidos.AsNoTracking().OrderBy(a => a.Id).ToListAsync(ct),
            });
            return;
        }

        req.HttpContext.Response.ContentType = "text/csv; charset=utf-8";
        await req.HttpContext.Response.WriteAsync(Csv(movimientos, categorias.ToDictionary(c => c.Id, c => c.Nombre)), Encoding.UTF8, ct);
    }

    private static string Csv(IEnumerable<FilaMovimiento> movimientos, Dictionary<int, string> categorias)
    {
        var csv = new StringBuilder("fechaUtc,fuente,comercio,monto,moneda,tipo,motivoExclusion,categoria,ultimos4,tipoCompra,estadoBanco,textoFechaBanco,porRevisar,nota\r\n");
        foreach (var m in movimientos)
        {
            csv.AppendJoin(',',
                m.FechaUtc.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture),
                m.Fuente,
                Celda(m.Comercio),
                m.Monto.ToString(CultureInfo.InvariantCulture),
                m.Moneda,
                m.Tipo,
                Celda(m.MotivoExclusion),
                Celda(m.CategoriaId is { } id ? categorias[id] : null),
                m.Ultimos4,
                Celda(m.TipoCompra),
                Celda(m.EstadoBanco),
                Celda(m.TextoFechaBanco),
                m.PorRevisar ? "si" : "no",
                Celda(m.Nota)).Append("\r\n");
        }
        return csv.ToString();
    }

    /// <summary>Escapa el CSV y desarma las fórmulas: un comercio "=..." no debe ejecutarse en una hoja de cálculo.</summary>
    public static string Celda(string? valor)
    {
        if (string.IsNullOrEmpty(valor)) return "";
        if (valor[0] is '=' or '+' or '-' or '@' or '\t' or '\r') valor = "'" + valor;
        return valor.AsSpan().ContainsAny(",\"\r\n") ? $"\"{valor.Replace("\"", "\"\"")}\"" : valor;
    }
}
