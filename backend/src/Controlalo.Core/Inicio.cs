namespace Controlalo.Core;

/// <summary>Meses en America/Panama; un mes se representa con su día 1.</summary>
public static class MesPanama
{
    private static readonly TimeZoneInfo Zona = TimeZoneInfo.FindSystemTimeZoneById("America/Panama");

    public static DateTimeOffset HoraLocal(DateTimeOffset instante) => TimeZoneInfo.ConvertTime(instante, Zona);

    public static DateOnly De(DateTimeOffset instante)
    {
        var local = HoraLocal(instante);
        return new(local.Year, local.Month, 1);
    }

    /// <summary>El instante UTC en que empieza ese día en Panamá.</summary>
    public static DateTimeOffset InicioDelDia(DateOnly dia)
    {
        var medianoche = dia.ToDateTime(TimeOnly.MinValue);
        return new DateTimeOffset(medianoche, Zona.GetUtcOffset(medianoche)).ToUniversalTime();
    }
}

public record Movimiento(DateTimeOffset FechaUtc, decimal Monto, TipoMovimiento Tipo, int? CategoriaId);

/// <param name="CategoriaId">null = global.</param>
/// <param name="MontoMensual">null = sin límite.</param>
public record Presupuesto(int? CategoriaId, decimal? MontoMensual, DateOnly VigenteDesde);

public enum Aviso { Ninguno, Al80, Al100 }

public record ResumenCategoria(int CategoriaId, decimal Gastado, decimal? Limite, decimal? PorcentajeUsado, Aviso Aviso);

public record ResumenInicio(
    decimal Gastado,
    decimal? Presupuesto,
    decimal? Restante,
    decimal? PorcentajeUsado,
    decimal? PromedioDiario,
    decimal? Proyeccion,
    Aviso Aviso,
    IReadOnlyList<ResumenCategoria> Categorias);

public static class Inicio
{
    /// <summary>Monto que rige cada presupuesto en el mes (9.3). La clave 0 es el global; los "sin límite" no salen.</summary>
    public static IReadOnlyDictionary<int, decimal> Vigentes(IEnumerable<Presupuesto> presupuestos, DateOnly mes)
    {
        return RegistrosVigentes(presupuestos, mes)
            .Where(p => p.MontoMensual is not null)
            .ToDictionary(p => p.CategoriaId ?? Global, p => p.MontoMensual!.Value);
    }

    /// <summary>El registro que rige cada presupuesto en el mes, incluidos los "sin límite".</summary>
    public static IEnumerable<Presupuesto> RegistrosVigentes(IEnumerable<Presupuesto> presupuestos, DateOnly mes)
    {
        var siguiente = new DateOnly(mes.Year, mes.Month, 1).AddMonths(1);
        return presupuestos
            .Where(p => p.VigenteDesde < siguiente)
            .GroupBy(p => p.CategoriaId)
            .Select(g => g.MaxBy(p => p.VigenteDesde)!);
    }

    /// <summary>Clave del presupuesto global en <see cref="Vigentes"/>; los Id de categoría empiezan en 1.</summary>
    public const int Global = 0;

    /// <summary>Cálculos del inicio (8.4) para el mes pedido.</summary>
    public static ResumenInicio Calcular(
        DateOnly mes, DateTimeOffset ahora, IEnumerable<Movimiento> movimientos, IEnumerable<Presupuesto> presupuestos)
    {
        mes = new(mes.Year, mes.Month, 1);
        var mesActual = MesPanama.De(ahora);
        var diasDelMes = DateTime.DaysInMonth(mes.Year, mes.Month);
        var diasTranscurridos = mes < mesActual ? diasDelMes : mes > mesActual ? 0 : MesPanama.HoraLocal(ahora).Day;

        // En un mes futuro no se cuenta nada, aunque haya movimientos con esa fecha.
        var gastos = movimientos
            .Where(m => diasTranscurridos > 0 && m.Tipo == TipoMovimiento.Gasto && MesPanama.De(m.FechaUtc) == mes)
            .ToList();
        var porCategoria = gastos
            .GroupBy(m => m.CategoriaId ?? DatosIniciales.SinCategoriaId)
            .ToDictionary(g => g.Key, g => g.Sum(m => m.Monto));
        var vigentes = Vigentes(presupuestos, mes);

        var gastado = gastos.Sum(m => m.Monto);
        decimal? presupuesto = vigentes.TryGetValue(Global, out var montoGlobal) ? montoGlobal : null;

        var categorias = porCategoria.Keys
            .Union(vigentes.Keys.Where(id => id != Global))
            .Order()
            .Select(id =>
            {
                var total = porCategoria.GetValueOrDefault(id);
                decimal? limite = vigentes.TryGetValue(id, out var monto) ? monto : null;
                return new ResumenCategoria(id, total, limite, Porcentaje(total, limite), AvisoDe(total, limite));
            })
            .ToList();

        return new(
            gastado,
            presupuesto,
            presupuesto - gastado,
            Porcentaje(gastado, presupuesto),
            diasTranscurridos == 0 ? null : Redondear(gastado / diasTranscurridos),
            // Multiplica antes de dividir para no arrastrar el redondeo.
            diasTranscurridos == 0 ? null : Redondear(gastado * diasDelMes / diasTranscurridos),
            AvisoDe(gastado, presupuesto),
            categorias);
    }

    private static decimal Redondear(decimal monto) => Math.Round(monto, 2, MidpointRounding.AwayFromZero);

    // Trunca para que nunca muestre 80 o 100 antes de que salte el aviso.
    private static decimal? Porcentaje(decimal gastado, decimal? limite) =>
        limite is > 0 ? Math.Round(gastado * 100 / limite.Value, 2, MidpointRounding.ToZero) : null;

    private static Aviso AvisoDe(decimal gastado, decimal? limite) =>
        limite is null || gastado <= 0 ? Aviso.Ninguno
        : gastado >= limite ? Aviso.Al100
        : gastado >= limite * 0.8m ? Aviso.Al80
        : Aviso.Ninguno;
}
