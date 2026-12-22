using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Controlalo.Api.Datos;
using Controlalo.Api.Ingesta;
using Controlalo.Api.Web;
using Controlalo.Core;
using Microsoft.AspNetCore.Http;
using Microsoft.Azure.Functions.Worker;

namespace Controlalo.Api.Funciones;

/// <summary>Validan y guardan solo en el búfer: nada de esta clase puede tocar SQL (9.6).</summary>
public partial class FuncionesIngesta(Bufer bufer)
{
    private const int Lote = 50;

    [Function("IngestaBac")]
    public async Task Bac(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "ingest/bac")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var lote = await LeerLote(req);
        var rechazados = new List<object>();
        foreach (var elemento in lote)
        {
            var (movimiento, campo) = Validar(elemento);
            if (movimiento is not null)
            {
                await bufer.GuardarAsync(Bufer.Movimientos, movimiento, ct);
                continue;
            }

            // Nada se pierde en silencio (RF-03).
            var id = IdDe(elemento, "messageId");
            await bufer.GuardarAsync(Bufer.Avisos, new AvisoBufer(
                id ?? Huella(elemento),
                Fecha(elemento, "receivedAt") ?? DateTimeOffset.UtcNow,
                $"Aviso rechazado: {campo} no es válido",
                FilaAviso.Rechazado), ct);
            rechazados.Add(new { messageId = id, motivo = $"{campo} no es válido" });
        }
        await req.Responder(new { recibidos = lote.Count - rechazados.Count, rechazados });
    }

    [Function("IngestaNoLeidos")]
    public async Task NoLeidos(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "ingest/no-leidos")] HttpRequest req)
    {
        var lote = await LeerLote(req);
        var rechazados = new List<object>();
        foreach (var elemento in lote)
        {
            var id = IdDe(elemento, "id");
            var fecha = Fecha(elemento, "fecha");
            var asunto = Texto(elemento, "asunto") ?? "";
            var valido = id is not null && fecha is not null;
            // El lector no reenvía nada: un elemento mal formado igual se guarda, como rechazado.
            await bufer.GuardarAsync(Bufer.Avisos, new AvisoBufer(
                id ?? Huella(elemento),
                fecha ?? DateTimeOffset.UtcNow,
                asunto.Length > 200 ? asunto[..200] : asunto,
                valido ? FilaAviso.FormatoDesconocido : FilaAviso.Rechazado), req.HttpContext.RequestAborted);
            if (!valido) rechazados.Add(new { id, motivo = id is null ? "id no es válido" : "fecha no es válida" });
        }
        await req.Responder(new { recibidos = lote.Count - rechazados.Count, rechazados });
    }

    private static async Task<List<JsonElement>> LeerLote(HttpRequest req)
    {
        var lote = await req.Leer<List<JsonElement>>();
        return lote.Count <= Lote ? lote : throw new Fallo(400, $"Un lote admite como máximo {Lote} elementos.");
    }

    /// <returns>El movimiento, o el nombre del primer campo que no vale.</returns>
    private static (MovimientoBufer?, string) Validar(JsonElement e)
    {
        if (e.ValueKind != JsonValueKind.Object) return (null, "el elemento");
        var id = IdDe(e, "messageId");
        if (id is null) return (null, "messageId");
        if (Fecha(e, "receivedAt") is not { } recibido) return (null, "receivedAt");
        var comercio = Texto(e, "merchant")?.Trim();
        if (comercio is null || comercio.Length > 200 || Comercios.Normalizar(comercio).Length is 0 or > 200)
            return (null, "merchant");
        if (!e.TryGetProperty("amount", out var a) || a.ValueKind != JsonValueKind.Number
            || !a.TryGetDecimal(out var monto) || !Montos.Valido(monto))
            return (null, "amount");
        var moneda = Texto(e, "currency")?.Trim().ToUpperInvariant();
        if (moneda is null || moneda.Length != 3 || !moneda.All(char.IsAsciiLetterUpper)) return (null, "currency");
        // Sin estado, Core lo trataría como un movimiento manual.
        var estado = Texto(e, "status")?.Trim();
        if (estado is null || estado.Length is 0 or > 50) return (null, "status");
        var tarjeta = Texto(e, "cardLast4");
        if (tarjeta is not null && !(tarjeta.Length == 4 && tarjeta.All(char.IsAsciiDigit))) return (null, "cardLast4");
        var tipoCompra = Texto(e, "purchaseType");
        if (tipoCompra?.Length > 50) return (null, "purchaseType");
        var textoFecha = Texto(e, "bankTimeText");
        if (textoFecha?.Length > 50) return (null, "bankTimeText");
        return (new(id, recibido, comercio, monto, moneda, tarjeta, tipoCompra, estado, textoFecha), "");
    }

    private static string? Texto(JsonElement e, string nombre)
    {
        if (e.ValueKind != JsonValueKind.Object || !e.TryGetProperty(nombre, out var v) || v.ValueKind != JsonValueKind.String)
            return null;
        try
        {
            return v.GetString();
        }
        catch (InvalidOperationException)
        {
            return null; // UTF-16 roto ("\ud800"): inválido, sin tumbar el lote
        }
    }

    private static string? IdDe(JsonElement e, string nombre) =>
        Texto(e, nombre) is { } id && FormatoId().IsMatch(id) ? id : null;

    /// <summary>ISO 8601 con zona explícita; sin ella se interpretaría en la hora del servidor.</summary>
    private static DateTimeOffset? Fecha(JsonElement e, string nombre) =>
        Texto(e, nombre) is { } t && FormatoFecha().IsMatch(t)
        && DateTimeOffset.TryParse(t, CultureInfo.InvariantCulture, DateTimeStyles.None, out var f)
        && f.Year is >= 2000 and <= 9000
            ? f
            : null;

    private static string Huella(JsonElement e) =>
        "sin-id-" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(e.GetRawText())));

    [GeneratedRegex(@"^[A-Za-z0-9_-]{1,128}\z")]
    private static partial Regex FormatoId();

    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})\z")]
    private static partial Regex FormatoFecha();
}

public static class Montos
{
    /// <summary>Cabe en decimal(12,2) sin redondear.</summary>
    public static bool Valido(decimal monto, bool admiteCero = false) =>
        (monto > 0 || (admiteCero && monto == 0)) && monto <= 9_999_999_999.99m && decimal.Round(monto, 2) == monto;
}
