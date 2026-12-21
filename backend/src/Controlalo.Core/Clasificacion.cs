using System.Globalization;
using System.Net;
using System.Text;

namespace Controlalo.Core;

public enum TipoMovimiento { Gasto, Excluido }

public enum TipoCoincidencia { Exacto, Contiene }

public enum AccionRegla { Categoria, Excluir }

public record Regla(string Patron, TipoCoincidencia TipoCoincidencia, AccionRegla Accion, int? CategoriaId = null, string? MotivoExclusion = null);

public record Clasificacion(TipoMovimiento Tipo, string? MotivoExclusion, int? CategoriaId, bool PorRevisar);

public static class Comercios
{
    /// <summary>Mayúsculas, sin acentos, espacios simples y entidades HTML decodificadas (8.2).</summary>
    public static string Normalizar(string comercio)
    {
        var sinAcentos = new StringBuilder();
        foreach (var c in WebUtility.HtmlDecode(comercio).Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                sinAcentos.Append(c);
        }

        var palabras = sinAcentos.ToString().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        return string.Join(' ', palabras).ToUpperInvariant();
    }
}

public static class Clasificador
{
    public const string NoAprobada = "No aprobada";
    public const string MonedaNoSoportada = "Moneda no soportada";

    /// <summary>Orden de clasificación de 8.2.</summary>
    /// <param name="estadoBanco">null en movimientos manuales: no hay estado que validar.</param>
    /// <param name="manual">La clasificación actual, solo si el movimiento tiene ClasificacionManual.</param>
    public static Clasificacion Clasificar(
        string comercio, string moneda, string? estadoBanco, IEnumerable<Regla> reglas, Clasificacion? manual = null)
    {
        if (manual is not null)
            return manual;

        if (estadoBanco is not null && !estadoBanco.Trim().Equals("Aprobada", StringComparison.OrdinalIgnoreCase))
            return new(TipoMovimiento.Excluido, NoAprobada, null, false);

        if (!moneda.Trim().Equals("USD", StringComparison.OrdinalIgnoreCase))
            return new(TipoMovimiento.Excluido, MonedaNoSoportada, null, true);

        var normalizado = Comercios.Normalizar(comercio);
        var coincidentes = reglas
            .Select(regla => (Regla: regla, Patron: Comercios.Normalizar(regla.Patron)))
            .Where(r => r.Patron.Length > 0 && (r.Regla.TipoCoincidencia == TipoCoincidencia.Exacto
                ? normalizado == r.Patron
                : normalizado.Contains(r.Patron, StringComparison.Ordinal)))
            .OrderBy(r => r.Regla.TipoCoincidencia) // Exacto antes que Contiene
            .ThenByDescending(r => r.Patron.Length)
            .ThenBy(r => r.Patron, StringComparer.Ordinal)
            .Select(r => r.Regla)
            .ToList();

        var exclusion = coincidentes.FirstOrDefault(r => r.Accion == AccionRegla.Excluir);
        if (exclusion is not null)
            return new(TipoMovimiento.Excluido, exclusion.MotivoExclusion, null, false);

        var categoria = coincidentes.FirstOrDefault(r => r.Accion == AccionRegla.Categoria);
        return new(
            TipoMovimiento.Gasto,
            null,
            categoria?.CategoriaId ?? DatosIniciales.SinCategoriaId,
            normalizado.Contains("PENDING", StringComparison.Ordinal));
    }
}
