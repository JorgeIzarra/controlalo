using Controlalo.Core;

namespace Controlalo.Api.Datos;

public class FilaMovimiento
{
    public const string Bac = "bac";
    public const string Manual = "manual";

    public int Id { get; set; }
    public required string Fuente { get; set; }
    public required string IdExterno { get; set; }
    public DateTimeOffset FechaUtc { get; set; }
    public required string Comercio { get; set; }
    public required string ComercioNormalizado { get; set; }
    public decimal Monto { get; set; }
    public required string Moneda { get; set; }
    public string? Ultimos4 { get; set; }
    public string? TipoCompra { get; set; }
    public string? EstadoBanco { get; set; }
    public string? TextoFechaBanco { get; set; }
    public TipoMovimiento Tipo { get; set; }
    public string? MotivoExclusion { get; set; }
    public int? CategoriaId { get; set; }
    public bool ClasificacionManual { get; set; }
    public bool PorRevisar { get; set; }
    public string? Nota { get; set; }
    public DateTimeOffset CreadoUtc { get; set; }
    public DateTimeOffset ActualizadoUtc { get; set; }
}

public class FilaCategoria
{
    public int Id { get; set; }
    public required string Nombre { get; set; }
    public required string Icono { get; set; }
    public int Orden { get; set; }
    public bool Activa { get; set; }
}

public class FilaRegla
{
    public int Id { get; set; }
    /// <summary>Siempre normalizado, para que el índice único atrape los duplicados.</summary>
    public required string Patron { get; set; }
    public TipoCoincidencia TipoCoincidencia { get; set; }
    public AccionRegla Accion { get; set; }
    public int? CategoriaId { get; set; }
    public string? MotivoExclusion { get; set; }
    public DateTimeOffset CreadoUtc { get; set; }

    public Regla ARegla() => new(Patron, TipoCoincidencia, Accion, CategoriaId, MotivoExclusion);
}

public class FilaPresupuesto
{
    public int Id { get; set; }
    public int? CategoriaId { get; set; }
    public decimal? MontoMensual { get; set; }
    /// <summary>Día 1 del mes.</summary>
    public DateOnly VigenteDesde { get; set; }
}

public class FilaAviso
{
    public const string FormatoDesconocido = "FormatoDesconocido";
    public const string Rechazado = "Rechazado";

    public int Id { get; set; }
    public required string Fuente { get; set; }
    public required string IdExterno { get; set; }
    public DateTimeOffset FechaUtc { get; set; }
    public required string Asunto { get; set; }
    public required string Motivo { get; set; }
    public bool Resuelto { get; set; }
}
