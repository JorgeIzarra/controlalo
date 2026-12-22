using System.ComponentModel;
using System.Globalization;
using System.Reflection;
using Controlalo.Api.Datos;
using Controlalo.Api.Funciones;
using Controlalo.Api.Web;
using Controlalo.Core;
using Controlalo.Mcp;
using Microsoft.EntityFrameworkCore;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Controlalo.Api.Mcp;

/// <summary>Las herramientas de 9.5. Solo consultan (sin rastreo de EF) y calculan con Controlalo.Core.</summary>
public class HerramientasMcp(ControlaloDb db, TimeProvider reloj)
{
    private const int MaximoComercios = 20, MaximoMovimientos = 50, MaximoMeses = 12;

    public IEnumerable<McpServerTool> Todas() =>
        from metodo in typeof(HerramientasMcp).GetMethods()
        where metodo.IsDefined(typeof(McpServerToolAttribute))
        select McpServerTool.Create(metodo, this);

    [McpServerTool(Name = "resumen_mes", ReadOnly = true)]
    [Description("Cuánto queda por gastar en un mes: presupuesto, gastado, restante, porcentaje usado, gasto diario promedio y proyección al cierre. Sin presupuesto definido no hay restante.")]
    public async Task<ResumenDelMes> ResumenMes(
        [Description("Mes en formato AAAA-MM. Si se omite, el mes actual.")] string? mes = null,
        CancellationToken ct = default)
    {
        var (dia, ahora) = (MesPedido(mes), reloj.GetUtcNow());
        var presupuestos = await db.Presupuestos.AsNoTracking().ToListAsync(ct);
        var r = Inicio.Calcular(
            dia, ahora, await MovimientosDe([dia], ct),
            presupuestos.Select(p => new Presupuesto(p.CategoriaId, p.MontoMensual, p.VigenteDesde)));
        return new(Texto(dia), r.Presupuesto, r.Gastado, r.Restante, r.PorcentajeUsado, r.PromedioDiario, r.Proyeccion);
    }

    [McpServerTool(Name = "gasto_por_categoria", ReadOnly = true)]
    [Description("Total gastado en un mes por categoría y el porcentaje que representa cada una.")]
    public async Task<GastoPorCategoria> PorCategoria(
        [Description("Mes en formato AAAA-MM. Si se omite, el mes actual.")] string? mes = null,
        CancellationToken ct = default)
    {
        var dia = MesPedido(mes);
        var totales = Analisis.PorCategoria(dia, reloj.GetUtcNow(), await MovimientosDe([dia], ct));
        var nombres = await Categorias(ct);
        return new(Texto(dia), totales.Sum(t => t.Total),
            totales.Select(t => new TotalCategoria(nombres[t.CategoriaId], t.Total, t.Porcentaje)).ToList());
    }

    [McpServerTool(Name = "comparar_meses", ReadOnly = true)]
    [Description("Compara el gasto de dos meses, en total y por categoría. La diferencia es mes B menos mes A.")]
    public async Task<Comparacion> CompararMeses(
        [Description("Primer mes (la referencia), en formato AAAA-MM.")] string mesA,
        [Description("Segundo mes, en formato AAAA-MM.")] string mesB,
        CancellationToken ct = default)
    {
        var (a, b) = (MesPedido(mesA), MesPedido(mesB));
        var cambios = Analisis.Comparar(a, b, reloj.GetUtcNow(), await MovimientosDe([a, b], ct));
        var nombres = await Categorias(ct);
        var (totalA, totalB) = (cambios.Sum(c => c.TotalA), cambios.Sum(c => c.TotalB));
        return new(Texto(a), Texto(b), totalA, totalB, totalB - totalA,
            cambios.Select(c => new DiferenciaCategoria(nombres[c.CategoriaId], c.TotalA, c.TotalB, c.Diferencia)).ToList());
    }

    [McpServerTool(Name = "top_comercios", ReadOnly = true)]
    [Description("Comercios con más gasto en un mes (mes) o en un rango de hasta 12 meses (desde y hasta). Sin ninguno, el mes actual.")]
    public async Task<TopDeComercios> TopComercios(
        [Description("Un solo mes, AAAA-MM. No se combina con desde y hasta.")] string? mes = null,
        [Description("Primer mes del rango, AAAA-MM. Va junto con hasta.")] string? desde = null,
        [Description("Último mes del rango (incluido), AAAA-MM. Va junto con desde.")] string? hasta = null,
        [Description("Cuántos comercios devolver, de 1 a 20. Por defecto 10.")] int limite = 10,
        CancellationToken ct = default)
    {
        ExigirLimite(limite, MaximoComercios);
        if ((desde is null) != (hasta is null)) throw new McpException("Indica desde y hasta juntos.");
        if (mes is not null && desde is not null) throw new McpException("Usa mes, o desde y hasta, pero no ambos.");

        var primero = MesPedido(desde ?? mes);
        var ultimo = desde is null ? primero : MesPedido(hasta);
        ExigirRango(primero, ultimo.AddMonths(1).AddDays(-1));

        var compras = await ComprasEntre(primero, ultimo.AddMonths(1), ct);
        return new(Texto(primero), Texto(ultimo),
            Analisis.TopComercios(compras, reloj.GetUtcNow(), limite).Select(g => new Comercio(g.Comercio, g.Total, g.Compras)).ToList());
    }

    [McpServerTool(Name = "buscar_movimientos", ReadOnly = true)]
    [Description("Busca movimientos (gastos y excluidos) por comercio, fechas y categoría, del más reciente al más antiguo. Solo los de tipo Gasto suman al gasto.")]
    public async Task<Busqueda> BuscarMovimientos(
        [Description("Parte del nombre del comercio; no distingue mayúsculas ni acentos.")] string? texto = null,
        [Description("Primer día, AAAA-MM-DD. Por defecto, 12 meses antes de hasta.")] string? desde = null,
        [Description("Último día (incluido), AAAA-MM-DD. Por defecto, hoy. El rango máximo es de 12 meses.")] string? hasta = null,
        [Description("Nombre de la categoría, por ejemplo Comida o Transporte.")] string? categoria = null,
        [Description("Cuántos movimientos devolver, de 1 a 50. Por defecto 20.")] int limite = 20,
        CancellationToken ct = default)
    {
        ExigirLimite(limite, MaximoMovimientos);
        var fin = hasta is null ? DateOnly.FromDateTime(MesPanama.HoraLocal(reloj.GetUtcNow()).DateTime) : Dia(hasta);
        var inicio = desde is null ? fin.AddMonths(-MaximoMeses).AddDays(1) : Dia(desde);
        // Sin desde, el rango ya es de 12 meses; validarlo fallaría si hasta es un 28 de febrero.
        if (desde is not null) ExigirRango(inicio, fin);

        var nombres = await Categorias(ct);
        var consulta = Entre(inicio, fin.AddDays(1));
        if (!string.IsNullOrWhiteSpace(categoria))
        {
            var buscada = Comercios.Normalizar(categoria);
            var id = nombres.FirstOrDefault(c => Comercios.Normalizar(c.Value) == buscada).Key;
            if (id == 0) throw new McpException("Categoría desconocida. Las que hay: " + string.Join(", ", nombres.Values) + ".");
            consulta = consulta.Where(m => m.CategoriaId == id);
        }
        // Solo el comercio: buscar en las notas revelaría lo que dicen.
        if (!string.IsNullOrWhiteSpace(texto))
        {
            var normalizado = Comercios.Normalizar(texto);
            consulta = consulta.Where(m => m.ComercioNormalizado.Contains(normalizado));
        }

        var total = await consulta.CountAsync(ct);
        var filas = await consulta
            .OrderByDescending(m => m.FechaUtc).ThenByDescending(m => m.Id).Take(limite)
            .Select(m => new { m.FechaUtc, m.Comercio, m.Monto, m.Moneda, m.CategoriaId, m.Tipo })
            .ToListAsync(ct);
        return new(Texto(inicio, "yyyy-MM-dd"), Texto(fin, "yyyy-MM-dd"), total, filas.Select(m => new MovimientoEncontrado(
            MesPanama.HoraLocal(m.FechaUtc).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            m.Comercio, m.Monto, m.Moneda,
            m.CategoriaId is { } id ? nombres[id] : null,
            m.Tipo.ToString())).ToList());
    }

    [McpServerTool(Name = "gastos_recurrentes", ReadOnly = true)]
    [Description("Comercios con gasto en todos y cada uno de los últimos meses completos (sin contar el actual), con su monto mensual típico. Sirve para detectar suscripciones y pagos fijos.")]
    public async Task<Recurrentes> GastosRecurrentes(
        [Description("Cuántos meses completos hacia atrás, de 2 a 12. Por defecto 3.")] int meses = 3,
        CancellationToken ct = default)
    {
        if (meses is < 2 or > MaximoMeses) throw new McpException("Los meses deben estar entre 2 y 12.");
        var ahora = reloj.GetUtcNow();
        var actual = MesPanama.De(ahora);
        var primero = actual.AddMonths(-meses);
        var compras = await ComprasEntre(primero, actual, ct);
        return new(meses, Texto(primero), Texto(actual.AddMonths(-1)),
            Analisis.Recurrentes(compras, ahora, meses).Select(g => new Recurrente(g.Comercio, g.MontoTipico)).ToList());
    }

    private IQueryable<FilaMovimiento> Entre(DateOnly desde, DateOnly antesDe)
    {
        DateTimeOffset inicio = MesPanama.InicioDelDia(desde), fin = MesPanama.InicioDelDia(antesDe);
        return db.Movimientos.AsNoTracking().Where(m => m.FechaUtc >= inicio && m.FechaUtc < fin);
    }

    private async Task<List<Movimiento>> MovimientosDe(IEnumerable<DateOnly> meses, CancellationToken ct)
    {
        var movimientos = new List<Movimiento>();
        foreach (var mes in meses.Distinct())
            movimientos.AddRange(await FuncionesMovimientos.DelMes(db.Movimientos.AsNoTracking(), mes)
                .Select(m => new Movimiento(m.FechaUtc, m.Monto, m.Tipo, m.CategoriaId))
                .ToListAsync(ct));
        return movimientos;
    }

    private Task<List<Compra>> ComprasEntre(DateOnly desde, DateOnly antesDe, CancellationToken ct) =>
        Entre(desde, antesDe)
            .Select(m => new Compra(m.FechaUtc, m.Monto, m.Tipo, m.Comercio, m.ComercioNormalizado))
            .ToListAsync(ct);

    private Task<Dictionary<int, string>> Categorias(CancellationToken ct) =>
        db.Categorias.AsNoTracking().OrderBy(c => c.Id).ToDictionaryAsync(c => c.Id, c => c.Nombre, ct);

    private DateOnly MesPedido(string? texto)
    {
        if (texto is null) return MesPanama.De(reloj.GetUtcNow());
        try
        {
            return Http.Mes(texto);
        }
        catch (Fallo fallo)
        {
            throw new McpException(fallo.Message);
        }
    }

    private static DateOnly Dia(string texto) =>
        DateOnly.TryParseExact(texto, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var dia)
        && dia.Year is >= 2000 and <= 9000
            ? dia
            : throw new McpException("La fecha debe tener el formato AAAA-MM-DD.");

    private static void ExigirRango(DateOnly desde, DateOnly hasta)
    {
        if (hasta < desde) throw new McpException("El final del rango es anterior al inicio.");
        if (hasta >= desde.AddMonths(MaximoMeses)) throw new McpException("El rango máximo es de 12 meses.");
    }

    private static void ExigirLimite(int limite, int maximo)
    {
        if (limite < 1 || limite > maximo) throw new McpException($"El límite debe estar entre 1 y {maximo}.");
    }

    private static string Texto(DateOnly fecha, string formato = "yyyy-MM") => fecha.ToString(formato, CultureInfo.InvariantCulture);
}
