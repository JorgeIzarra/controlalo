namespace Controlalo.Core;

public record GastoCategoria(int CategoriaId, decimal Total, decimal Porcentaje);

public record CambioCategoria(int CategoriaId, decimal TotalA, decimal TotalB, decimal Diferencia);

public record Compra(DateTimeOffset FechaUtc, decimal Monto, TipoMovimiento Tipo, string Comercio, string ComercioNormalizado);

public record GastoComercio(string Comercio, decimal Total, int Compras);

public record GastoRecurrente(string Comercio, decimal MontoTipico);

/// <summary>Cálculos de las herramientas de análisis (9.5).</summary>
public static class Analisis
{
    /// <summary>Total del mes por categoría y qué parte del gasto es, de mayor a menor.</summary>
    public static IReadOnlyList<GastoCategoria> PorCategoria(DateOnly mes, DateTimeOffset ahora, IEnumerable<Movimiento> movimientos)
    {
        var resumen = Inicio.Calcular(mes, ahora, movimientos, []);
        return resumen.Categorias
            .OrderByDescending(c => c.Gastado).ThenBy(c => c.CategoriaId)
            .Select(c => new GastoCategoria(c.CategoriaId, c.Gastado,
                resumen.Gastado == 0 ? 0 : Math.Round(c.Gastado * 100 / resumen.Gastado, 2, MidpointRounding.AwayFromZero)))
            .ToList();
    }

    /// <summary>Diferencia (B − A) por categoría, con los cambios más grandes primero.</summary>
    public static IReadOnlyList<CambioCategoria> Comparar(
        DateOnly mesA, DateOnly mesB, DateTimeOffset ahora, IReadOnlyCollection<Movimiento> movimientos)
    {
        var a = PorCategoria(mesA, ahora, movimientos).ToDictionary(c => c.CategoriaId, c => c.Total);
        var b = PorCategoria(mesB, ahora, movimientos).ToDictionary(c => c.CategoriaId, c => c.Total);
        return a.Keys.Union(b.Keys)
            .Select(id => new CambioCategoria(id, a.GetValueOrDefault(id), b.GetValueOrDefault(id), b.GetValueOrDefault(id) - a.GetValueOrDefault(id)))
            .OrderByDescending(c => Math.Abs(c.Diferencia)).ThenBy(c => c.CategoriaId)
            .ToList();
    }

    /// <summary>Comercios con más gasto. Como en el inicio, un mes futuro no cuenta.</summary>
    public static IReadOnlyList<GastoComercio> TopComercios(IEnumerable<Compra> compras, DateTimeOffset ahora, int limite)
    {
        var mesActual = MesPanama.De(ahora);
        return PorComercio(compras.Where(c => MesPanama.De(c.FechaUtc) <= mesActual))
            .Select(g => new GastoComercio(Nombre(g), g.Sum(c => c.Monto), g.Count()))
            .OrderByDescending(g => g.Total).ThenBy(g => g.Comercio, StringComparer.Ordinal)
            .Take(limite)
            .ToList();
    }

    /// <summary>
    /// Comercios con gasto en cada uno de los <paramref name="meses"/> meses completos anteriores al actual.
    /// El monto típico es la mediana de lo gastado por mes.
    /// </summary>
    public static IReadOnlyList<GastoRecurrente> Recurrentes(IEnumerable<Compra> compras, DateTimeOffset ahora, int meses)
    {
        var mesActual = MesPanama.De(ahora);
        var primero = mesActual.AddMonths(-meses);
        return PorComercio(compras.Where(c => MesPanama.De(c.FechaUtc) is var mes && mes >= primero && mes < mesActual))
            .Select(g => (Grupo: g, PorMes: g.GroupBy(c => MesPanama.De(c.FechaUtc)).Select(m => m.Sum(c => c.Monto)).Order().ToList()))
            .Where(g => g.PorMes.Count == meses)
            .Select(g => new GastoRecurrente(Nombre(g.Grupo),
                Math.Round((g.PorMes[(meses - 1) / 2] + g.PorMes[meses / 2]) / 2, 2, MidpointRounding.AwayFromZero)))
            .OrderByDescending(g => g.MontoTipico).ThenBy(g => g.Comercio, StringComparer.Ordinal)
            .ToList();
    }

    private static IEnumerable<IGrouping<string, Compra>> PorComercio(IEnumerable<Compra> compras) =>
        compras.Where(c => c.Tipo == TipoMovimiento.Gasto).GroupBy(c => c.ComercioNormalizado);

    // El nombre tal como llegó la última vez.
    private static string Nombre(IEnumerable<Compra> grupo) => grupo.MaxBy(c => c.FechaUtc)!.Comercio;
}
