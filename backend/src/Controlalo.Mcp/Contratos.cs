namespace Controlalo.Mcp;

// Lo único que sale hacia Claude (9.5): sin tarjetas, IDs de Gmail, notas ni configuración.

public record ResumenDelMes(
    string Mes, decimal? Presupuesto, decimal Gastado, decimal? Restante, decimal? PorcentajeUsado,
    decimal? PromedioDiario, decimal? Proyeccion);

public record TotalCategoria(string Categoria, decimal Total, decimal Porcentaje);

public record GastoPorCategoria(string Mes, decimal Gastado, IReadOnlyList<TotalCategoria> Categorias);

public record DiferenciaCategoria(string Categoria, decimal TotalA, decimal TotalB, decimal Diferencia);

public record Comparacion(
    string MesA, string MesB, decimal TotalA, decimal TotalB, decimal Diferencia, IReadOnlyList<DiferenciaCategoria> Categorias);

public record Comercio(string Nombre, decimal Total, int Compras);

public record TopDeComercios(string Desde, string Hasta, IReadOnlyList<Comercio> Comercios);

public record MovimientoEncontrado(string Fecha, string Comercio, decimal Monto, string Moneda, string? Categoria, string Tipo);

/// <param name="Total">Cuántos cumplen el filtro, aunque no quepan en el límite.</param>
public record Busqueda(string Desde, string Hasta, int Total, IReadOnlyList<MovimientoEncontrado> Movimientos);

public record Recurrente(string Comercio, decimal MontoTipico);

public record Recurrentes(int Meses, string Desde, string Hasta, IReadOnlyList<Recurrente> Comercios);
