using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http;

namespace Controlalo.Api.Web;

/// <summary>Error que llega al cliente como problem+json. El título nunca lleva datos del usuario.</summary>
public class Fallo(int estado, string titulo, string? sub = null) : Exception(titulo)
{
    public int Estado => estado;
    public string? Sub => sub;
}

public static class Http
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        NumberHandling = JsonNumberHandling.Strict,
        Converters = { new JsonStringEnumConverter(namingPolicy: null, allowIntegerValues: false) },
    };

    public static Task Responder<T>(this HttpRequest req, T cuerpo, int estado = 200)
    {
        req.HttpContext.Response.StatusCode = estado;
        return req.HttpContext.Response.WriteAsJsonAsync(cuerpo, Json, req.HttpContext.RequestAborted);
    }

    public static Task SinContenido(this HttpRequest req)
    {
        req.HttpContext.Response.StatusCode = StatusCodes.Status204NoContent;
        return Task.CompletedTask;
    }

    public static Task Problema(HttpContext http, Fallo fallo)
    {
        http.Response.StatusCode = fallo.Estado;
        return http.Response.WriteAsJsonAsync(
            new { title = fallo.Message, status = fallo.Estado, sub = fallo.Sub },
            new JsonSerializerOptions(Json) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull },
            "application/problem+json");
    }

    public static async Task<T> Leer<T>(this HttpRequest req) where T : class
    {
        try
        {
            return await JsonSerializer.DeserializeAsync<T>(req.Body, Json, req.HttpContext.RequestAborted)
                ?? throw new Fallo(400, "Falta el cuerpo de la petición.");
        }
        // InvalidOperationException: texto JSON roto, como "\ud800".
        catch (Exception ex) when (ex is JsonException or InvalidOperationException)
        {
            throw new Fallo(400, "El cuerpo de la petición no es válido.");
        }
    }

    /// <summary>El texto, o null si trae UTF-16 o UTF-8 roto.</summary>
    public static string? TextoSano(this JsonElement v)
    {
        try
        {
            return v.GetString();
        }
        catch (InvalidOperationException)
        {
            return null;
        }
    }

    /// <summary>"AAAA-MM" como día 1 del mes.</summary>
    public static DateOnly Mes(string? texto) =>
        DateOnly.TryParseExact(texto, "yyyy-MM", CultureInfo.InvariantCulture, DateTimeStyles.None, out var mes)
        && mes.Year is >= 2000 and <= 9000
            ? mes
            : throw new Fallo(400, "El mes debe tener el formato AAAA-MM.");

    public static int? Entero(this HttpRequest req, string nombre)
    {
        var texto = req.Query[nombre].ToString();
        if (texto.Length == 0) return null;
        return int.TryParse(texto, NumberStyles.None, CultureInfo.InvariantCulture, out var n)
            ? n
            : throw new Fallo(400, $"El parámetro {nombre} debe ser un número.");
    }
}
