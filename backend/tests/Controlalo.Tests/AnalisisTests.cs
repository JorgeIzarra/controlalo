using Controlalo.Core;

namespace Controlalo.Tests;

public class AnalisisTests
{
    private static readonly DateTimeOffset Ahora = DateTimeOffset.Parse("2026-03-20T15:00:00Z");
    private static readonly DateOnly Febrero = new(2026, 2, 1), Marzo = new(2026, 3, 1);

    private static Movimiento Gasto(string fecha, decimal monto, int categoria) =>
        new(DateTimeOffset.Parse(fecha), monto, TipoMovimiento.Gasto, categoria);

    private static Compra Compra(string fecha, decimal monto, string comercio, TipoMovimiento tipo = TipoMovimiento.Gasto) =>
        new(DateTimeOffset.Parse(fecha), monto, tipo, comercio, comercio.ToUpperInvariant());

    [Fact]
    public void Porcentaje_por_categoria_y_mes_de_Panama()
    {
        var r = Analisis.PorCategoria(Marzo, Ahora,
        [
            Gasto("2026-03-05T12:00:00Z", 10, 1),
            Gasto("2026-03-06T12:00:00Z", 20, 3),
            Gasto("2026-03-01T04:59:00Z", 99, 1), // todavía febrero en Panamá
            new(DateTimeOffset.Parse("2026-03-07T12:00:00Z"), 500, TipoMovimiento.Excluido, null),
        ]);
        Assert.Equal([new(3, 20, 66.67m), new(1, 10, 33.33m)], r);
    }

    [Fact]
    public void Comparar_resta_A_de_B_e_incluye_lo_que_solo_esta_en_un_mes()
    {
        var r = Analisis.Comparar(Febrero, Marzo, Ahora,
            [Gasto("2026-02-05T12:00:00Z", 30, 1), Gasto("2026-03-05T12:00:00Z", 10, 1), Gasto("2026-03-06T12:00:00Z", 5, 3)]);
        Assert.Equal([new(1, 30, 10, -20), new(3, 0, 5, 5)], r);
    }

    [Fact]
    public void Top_agrupa_por_comercio_normalizado_ignora_excluidos_y_meses_futuros()
    {
        var r = Analisis.TopComercios(
        [
            Compra("2026-03-02T12:00:00Z", 5, "Cafe Ejemplo"),
            Compra("2026-03-03T12:00:00Z", 6, "CAFE EJEMPLO"),
            Compra("2026-03-03T12:00:00Z", 8, "Otra"),
            Compra("2026-03-03T12:00:00Z", 900, "Banco", TipoMovimiento.Excluido),
            Compra("2026-04-03T12:00:00Z", 900, "Futura"),
        ], Ahora, 1);
        Assert.Equal([new("CAFE EJEMPLO", 11, 2)], r);
    }

    [Fact]
    public void Recurrente_es_el_que_aparece_en_todos_los_meses_completos()
    {
        Compra[] compras =
        [
            Compra("2025-12-05T12:00:00Z", 9, "Video"),
            Compra("2026-01-05T12:00:00Z", 10, "Video"),
            Compra("2026-02-05T12:00:00Z", 10, "Video"),
            Compra("2026-02-06T12:00:00Z", 1, "Video"),
            Compra("2026-03-05T12:00:00Z", 500, "Video"), // el mes actual no cuenta
            Compra("2026-01-05T12:00:00Z", 7, "Una vez"),
        ];
        Assert.Equal([new("Video", 10)], Analisis.Recurrentes(compras, Ahora, 3));
        Assert.Equal([new("Video", 10.5m)], Analisis.Recurrentes(compras, Ahora, 2));
        Assert.Empty(Analisis.Recurrentes(compras, Ahora, 4));
    }

    [Fact]
    public void El_monto_tipico_es_la_mediana_y_no_el_promedio()
    {
        Compra[] compras =
        [
            Compra("2025-12-05T12:00:00Z", 10, "Luz"),
            Compra("2026-01-05T12:00:00Z", 10, "Luz"),
            Compra("2026-02-05T12:00:00Z", 100, "Luz"),
        ];
        Assert.Equal([new("Luz", 10)], Analisis.Recurrentes(compras, Ahora, 3));
    }

    [Fact]
    public void Los_meses_de_un_recurrente_son_los_de_Panama()
    {
        Compra[] compras =
        [
            // 04:59Z del día 1 es todavía el mes anterior en Panamá.
            Compra("2026-02-01T04:59:00Z", 20, "Enero y febrero"),
            Compra("2026-02-10T12:00:00Z", 20, "Enero y febrero"),
            Compra("2026-01-15T12:00:00Z", 5, "Borde de la ventana"),
            Compra("2026-03-01T04:59:00Z", 5, "Borde de la ventana"),
        ];
        Assert.Equal([new("Enero y febrero", 20), new("Borde de la ventana", 5)], Analisis.Recurrentes(compras, Ahora, 2));
    }
}
