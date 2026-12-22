using Controlalo.Core;

namespace Controlalo.Tests;

public class ClasificacionTests
{
    private const int Comida = 1, Transporte = 3, SinCategoria = DatosIniciales.SinCategoriaId;

    private static Clasificacion Clasificar(
        string comercio, string moneda = "USD", string? estado = "Aprobada", IEnumerable<Regla>? reglas = null) =>
        Clasificador.Clasificar(comercio, moneda, estado, reglas ?? DatosIniciales.Reglas);

    // Tabla "Clasificación esperada" del Apéndice A, una fila por caso.
    [Theory]
    [InlineData("RESTAURANTE EJEMPLO", "USD", "Aprobada", "2026-03-10T19:20:12Z", TipoMovimiento.Gasto, null, SinCategoria, false, 3)]
    [InlineData("UBER * PENDING", "USD", "Aprobada", "2026-04-01T05:15:48Z", TipoMovimiento.Gasto, null, Transporte, true, 4)]
    [InlineData("CAFE &amp; SNACKS EJEMPLO", "USD", "Aprobada", "2026-03-12T14:05:18Z", TipoMovimiento.Gasto, null, SinCategoria, false, 3)]
    [InlineData("CC BANCO GENERAL 4%", "USD", "Aprobada", "2026-03-15T15:00:07Z", TipoMovimiento.Excluido, "Compra de saldo", null, false, 3)]
    [InlineData("TIENDA EJEMPLO", "USD", "Rechazada", "2026-03-18T16:00:05Z", TipoMovimiento.Excluido, "No aprobada", null, false, 3)]
    [InlineData("TIENDA EXTERIOR EJEMPLO", "EUR", "Aprobada", "2026-03-20T18:00:04Z", TipoMovimiento.Excluido, "Moneda no soportada", null, true, 3)]
    [InlineData("CASHBACK PANAMA", "USD", "Aprobada", "2026-03-22T15:30:06Z", TipoMovimiento.Excluido, "Canje de cashback", null, false, 3)]
    public void ApendiceA(
        string comercio, string moneda, string estado, string recepcion,
        TipoMovimiento tipo, string? motivo, int? categoriaId, bool porRevisar, int mes)
    {
        Assert.Equal(new Clasificacion(tipo, motivo, categoriaId, porRevisar), Clasificar(comercio, moneda, estado));
        Assert.Equal(new DateOnly(2026, mes, 1), MesPanama.De(DateTimeOffset.Parse(recepcion)));
    }

    [Theory]
    [InlineData("  café \t  Pequeño\u00a0 ", "CAFE PEQUENO")]
    [InlineData("cafe &amp; snacks", "CAFE & SNACKS")]
    [InlineData("a&nbsp;&nbsp;b", "A B")]
    public void Normaliza(string comercio, string esperado) => Assert.Equal(esperado, Comercios.Normalizar(comercio));

    [Theory]
    [InlineData("Uber Eats ejemplo", Comida)]
    [InlineData("UBER * EATS", Transporte)]
    [InlineData("UBER X EJEMPLO", SinCategoria)] // "*" es literal
    public void ReglasSemillaDeUber(string comercio, int categoriaId) =>
        Assert.Equal(categoriaId, Clasificar(comercio).CategoriaId);

    [Fact]
    public void ExactoGanaAContieneYContieneElMasLargo()
    {
        Regla[] reglas =
        [
            new("TIENDA", TipoCoincidencia.Contiene, AccionRegla.Categoria, 5),
            new("TIENDA EJEMPLO", TipoCoincidencia.Contiene, AccionRegla.Categoria, 6),
            new("tiénda  ejemplo norte", TipoCoincidencia.Exacto, AccionRegla.Categoria, 7),
            new("   ", TipoCoincidencia.Contiene, AccionRegla.Excluir, MotivoExclusion: "vacía"),
        ];

        Assert.Equal(7, Clasificar("TIENDA EJEMPLO NORTE", reglas: reglas).CategoriaId);
        Assert.Equal(6, Clasificar("TIENDA EJEMPLO SUR", reglas: reglas).CategoriaId);
        Assert.Equal(5, Clasificar("OTRA TIENDA", reglas: reglas).CategoriaId);
    }

    [Fact]
    public void ExactoGanaAContieneConElMismoPatron()
    {
        // RF-09: "aplicar a este comercio" crea un Exacto sobre una regla semilla Contiene.
        Regla[] reglas =
        [
            new("MCDONALDS", TipoCoincidencia.Contiene, AccionRegla.Categoria, Comida),
            new("MCDONALDS", TipoCoincidencia.Exacto, AccionRegla.Categoria, 9),
        ];

        Assert.Equal(9, Clasificar("MCDONALDS", reglas: reglas).CategoriaId);
    }

    [Theory]
    [InlineData("CASHBACK PANAMA", "USD", "Rechazada", "No aprobada", false)]
    [InlineData("TIENDA EJEMPLO", "EUR", "Rechazada", "No aprobada", false)]
    [InlineData("CASHBACK PANAMA", "EUR", "Aprobada", "Moneda no soportada", true)]
    public void EstadoLuegoMonedaLuegoExclusion(
        string comercio, string moneda, string estado, string motivo, bool porRevisar) =>
        Assert.Equal(
            new Clasificacion(TipoMovimiento.Excluido, motivo, null, porRevisar),
            Clasificar(comercio, moneda, estado));

    [Fact]
    public void LaExclusionVaAntesQueLaCategoria()
    {
        Regla[] reglas =
        [
            new("CASHBACK PANAMA", TipoCoincidencia.Exacto, AccionRegla.Categoria, 5),
            new("CASHBACK", TipoCoincidencia.Contiene, AccionRegla.Excluir, MotivoExclusion: "Canje de cashback"),
        ];

        Assert.Equal(TipoMovimiento.Excluido, Clasificar("CASHBACK PANAMA", reglas: reglas).Tipo);
    }

    [Fact]
    public void LaClasificacionManualGanaSiempre()
    {
        var manual = new Clasificacion(TipoMovimiento.Gasto, null, Comida, false);

        Assert.Same(manual, Clasificador.Clasificar("CASHBACK PENDING", "EUR", "Rechazada", DatosIniciales.Reglas, manual));
    }

    [Fact]
    public void SinEstadoDelBancoNoSeExcluye() =>
        Assert.Equal(TipoMovimiento.Gasto, Clasificar("EJEMPLO", estado: null).Tipo);

    [Fact]
    public void PendingExcluidoNoQuedaPorRevisar() =>
        Assert.False(Clasificar("CASHBACK PENDING").PorRevisar);

    [Fact]
    public void DatosIniciales83()
    {
        Assert.Equal(
            ["Comida", "Supermercado", "Transporte", "Entretenimiento", "Compras", "Servicios", "Salud", "Educación", "Otros", "Sin categoría"],
            DatosIniciales.Categorias.Select(c => c.Nombre));
        Assert.Equal(Enumerable.Range(1, 10), DatosIniciales.Categorias.Select(c => c.Id));
        Assert.Equal(
            [
                new("CC BANCO GENERAL", TipoCoincidencia.Contiene, AccionRegla.Excluir, null, "Compra de saldo"),
                new("CASHBACK", TipoCoincidencia.Contiene, AccionRegla.Excluir, null, "Canje de cashback"),
                new("UBER EATS", TipoCoincidencia.Contiene, AccionRegla.Categoria, Comida),
                new("UBER RIDES", TipoCoincidencia.Contiene, AccionRegla.Categoria, Transporte),
                new("UBER *", TipoCoincidencia.Contiene, AccionRegla.Categoria, Transporte),
                new("MCDONALDS", TipoCoincidencia.Contiene, AccionRegla.Categoria, Comida),
                new("CINEPOLIS", TipoCoincidencia.Contiene, AccionRegla.Categoria, 4),
            ],
            DatosIniciales.Reglas);
    }
}
