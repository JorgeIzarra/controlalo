using Controlalo.Core;

namespace Controlalo.Tests;

public class InicioTests
{
    private static readonly DateOnly Marzo = new(2026, 3, 1);
    private static readonly DateTimeOffset DiezDeMarzo = Utc("2026-03-10T17:00:00Z");

    private static DateTimeOffset Utc(string texto) => DateTimeOffset.Parse(texto);

    private static Movimiento Gasto(decimal monto, string fecha = "2026-03-05T12:00:00Z", int? categoriaId = 1) =>
        new(Utc(fecha), monto, TipoMovimiento.Gasto, categoriaId);

    private static ResumenInicio Calcular(
        Movimiento[] movimientos, Presupuesto[]? presupuestos = null, DateTimeOffset? ahora = null, DateOnly? mes = null) =>
        Inicio.Calcular(mes ?? Marzo, ahora ?? DiezDeMarzo, movimientos, presupuestos ?? []);

    [Fact]
    public void MesActualCuentaElDiaDeHoy()
    {
        var excluido = Gasto(999m) with { Tipo = TipoMovimiento.Excluido };

        var r = Calcular([Gasto(100m), Gasto(1m), excluido], [new(null, 500m, Marzo)]);

        Assert.Equal(101m, r.Gastado);
        Assert.Equal(399m, r.Restante);
        Assert.Equal(20.2m, r.PorcentajeUsado);
        Assert.Equal(10.1m, r.PromedioDiario);
        Assert.Equal(313.1m, r.Proyeccion);
    }

    [Theory]
    [InlineData("2026-03-01T05:00:00Z", 100)] // primer instante de marzo en Panamá
    [InlineData("2026-03-01T04:59:59Z", 0)]
    [InlineData("2026-04-01T04:59:59Z", 100)] // último instante de marzo
    [InlineData("2026-04-01T05:00:00Z", 0)]
    public void FinDeMesEnPanama(string fecha, int gastado) =>
        Assert.Equal(gastado, Calcular([Gasto(100m, fecha)]).Gastado);

    [Theory]
    [InlineData("2026-03-01T05:00:00Z", 310)] // día 1: proyecta 31 días
    [InlineData("2026-04-01T04:59:59Z", 10)] // día 31, aunque en UTC ya es abril
    public void AhoraSeLeeEnPanama(string ahora, int proyeccion) =>
        Assert.Equal(proyeccion, Calcular([Gasto(10m, "2026-03-01T12:00:00Z")], ahora: Utc(ahora)).Proyeccion);

    [Fact]
    public void CambioDeAnio() =>
        Assert.Equal(new DateOnly(2026, 12, 1), MesPanama.De(Utc("2027-01-01T04:59:59Z")));

    [Theory]
    [InlineData(2026, 1, 31)]
    [InlineData(2028, 2, 29)]
    public void MesPasadoUsaElMesCompleto(int anio, int mes, int dias)
    {
        var r = Calcular(
            [Gasto(10m * dias, $"{anio}-{mes:00}-15T12:00:00Z")],
            ahora: Utc("2028-03-10T17:00:00Z"), mes: new DateOnly(anio, mes, 1));

        Assert.Equal(10m, r.PromedioDiario);
        Assert.Equal(r.Gastado, r.Proyeccion);
    }

    [Fact]
    public void MesFuturoNoGastaNiProyecta()
    {
        var r = Calcular(
            [Gasto(50m, "2026-04-05T12:00:00Z")], [new(null, 500m, Marzo)], mes: new DateOnly(2026, 4, 1));

        Assert.Equal(0m, r.Gastado);
        Assert.Equal(500m, r.Restante);
        Assert.Null(r.PromedioDiario);
        Assert.Null(r.Proyeccion);
    }

    [Fact]
    public void SinPresupuestoNoHayRestanteNiPorcentajeNiAviso()
    {
        var r = Calcular([Gasto(100m)]);

        Assert.Null(r.Restante);
        Assert.Null(r.PorcentajeUsado);
        Assert.Equal(Aviso.Ninguno, r.Aviso);
    }

    [Theory]
    [InlineData(100, 79.99, Aviso.Ninguno)]
    [InlineData(100, 80, Aviso.Al80)]
    [InlineData(100, 99.99, Aviso.Al80)]
    [InlineData(100, 100, Aviso.Al100)]
    [InlineData(100, 150, Aviso.Al100)]
    [InlineData(1000, 799.99, Aviso.Ninguno)]
    [InlineData(0, 0, Aviso.Ninguno)]
    [InlineData(0, 1, Aviso.Al100)]
    public void AvisosGlobalYPorCategoria(decimal limite, decimal gastado, Aviso aviso)
    {
        var r = Calcular([Gasto(gastado)], [new(null, limite, Marzo), new(1, limite, Marzo)]);

        Assert.Equal(aviso, r.Aviso);
        Assert.Equal(aviso, Assert.Single(r.Categorias).Aviso);
        Assert.Equal(limite - gastado, r.Restante); // puede ser negativo
        Assert.True(aviso != Aviso.Ninguno || r.PorcentajeUsado is null or < 80);
    }

    [Fact]
    public void CadaCategoriaUsaSuGastoYSuLimite()
    {
        var r = Calcular(
            [Gasto(85m), Gasto(10m, categoriaId: 3)],
            [new(null, 1000m, Marzo), new(1, 100m, Marzo), new(3, 50m, Marzo)]);

        Assert.Equal(Aviso.Ninguno, r.Aviso);
        Assert.Equal(
            [new(1, 85m, 100m, 85m, Aviso.Al80), new(3, 10m, 50m, 20m, Aviso.Ninguno)],
            r.Categorias);
    }

    [Fact]
    public void CategoriasConGastoOConLimite()
    {
        var r = Calcular([Gasto(10m, categoriaId: null)], [new(3, 50m, Marzo)]);

        Assert.Equal(
            [new(3, 0m, 50m, 0m, Aviso.Ninguno), new(DatosIniciales.SinCategoriaId, 10m, null, null, Aviso.Ninguno)],
            r.Categorias);
    }

    [Fact]
    public void RegistrosVigentesConservaLosSinLimite()
    {
        Presupuesto[] presupuestos =
        [
            new(null, 300m, new(2026, 1, 1)),
            new(null, null, Marzo),
            new(1, 50m, new(2026, 2, 1)),
            new(1, 60m, new(2026, 4, 1)),
        ];

        Assert.Equal(
            [new(null, null, Marzo), new(1, 50m, new(2026, 2, 1))],
            Inicio.RegistrosVigentes(presupuestos, Marzo));
    }

    [Fact]
    public void RigeElPresupuestoMasRecienteHastaElMes()
    {
        Presupuesto[] presupuestos =
        [
            new(null, 300m, new(2026, 1, 1)),
            new(null, 400m, Marzo),
            new(null, null, new(2026, 5, 1)),
        ];
        decimal? En(int mes) => Calcular([], presupuestos, mes: new DateOnly(2026, mes, 1)).Presupuesto;

        Assert.Equal(300m, En(2));
        Assert.Equal(400m, En(3));
        Assert.Equal(400m, En(4));
        Assert.Null(En(5)); // "sin límite" no revive el anterior
        Assert.Null(Calcular([], presupuestos, mes: new DateOnly(2025, 12, 1)).Presupuesto);
    }
}
