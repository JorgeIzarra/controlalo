namespace Controlalo.Core;

/// <param name="Id">Fijo; sirve también de orden.</param>
/// <param name="Icono">Nombre de MaterialCommunityIcons.</param>
public record Categoria(int Id, string Nombre, string Icono);

/// <summary>Datos iniciales (8.3).</summary>
public static class DatosIniciales
{
    private const int Comida = 1;
    private const int Transporte = 3;
    private const int Entretenimiento = 4;
    public const int SinCategoriaId = 10;

    public static IReadOnlyList<Categoria> Categorias { get; } =
    [
        new(Comida, "Comida", "food"),
        new(2, "Supermercado", "cart"),
        new(Transporte, "Transporte", "car"),
        new(Entretenimiento, "Entretenimiento", "movie-open"),
        new(5, "Compras", "shopping"),
        new(6, "Servicios", "file-document"),
        new(7, "Salud", "medical-bag"),
        new(8, "Educación", "school"),
        new(9, "Otros", "dots-horizontal"),
        new(SinCategoriaId, "Sin categoría", "help-circle"),
    ];

    public static IReadOnlyList<Regla> Reglas { get; } =
    [
        Excluir("CC BANCO GENERAL", "Compra de saldo"),
        Excluir("CASHBACK", "Canje de cashback"),
        Categorizar("UBER EATS", Comida),
        Categorizar("UBER RIDES", Transporte),
        Categorizar("UBER *", Transporte),
        Categorizar("MCDONALDS", Comida),
        Categorizar("CINEPOLIS", Entretenimiento),
    ];

    private static Regla Excluir(string patron, string motivo) =>
        new(patron, TipoCoincidencia.Contiene, AccionRegla.Excluir, MotivoExclusion: motivo);

    private static Regla Categorizar(string patron, int categoriaId) =>
        new(patron, TipoCoincidencia.Contiene, AccionRegla.Categoria, categoriaId);
}
