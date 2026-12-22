using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Controlalo.Api.Web;

namespace Controlalo.Api.Ingesta;

public record MovimientoBufer(
    string MessageId, DateTimeOffset ReceivedAt, string Merchant, decimal Amount, string Currency,
    string? CardLast4, string? PurchaseType, string Status, string? BankTimeText);

public record AvisoBufer(string Id, DateTimeOffset Fecha, string Asunto, string Motivo);

public record EntradaBufer(string Particion, string Fila, string Datos, DateTimeOffset Guardado);

/// <summary>Búfer de ingesta en Table Storage (9.6). Nunca toca SQL.</summary>
public class Bufer(TableClient tabla)
{
    public const string Movimientos = "movimiento";
    public const string Avisos = "aviso";
    private bool _creada;

    public async Task GuardarAsync<T>(string particion, T dato, CancellationToken ct)
    {
        await CrearAsync(ct);
        // El JSON como texto: Table Storage no tiene tipo decimal.
        var entidad = new TableEntity(particion, Guid.CreateVersion7().ToString("N"))
        {
            ["Datos"] = JsonSerializer.Serialize(dato, Http.Json),
        };
        await tabla.AddEntityAsync(entidad, ct);
    }

    public async Task<List<EntradaBufer>> LeerAsync(CancellationToken ct)
    {
        await CrearAsync(ct);
        var entradas = new List<EntradaBufer>();
        await foreach (var e in tabla.QueryAsync<TableEntity>(cancellationToken: ct))
            entradas.Add(new(e.PartitionKey, e.RowKey, e.TryGetValue("Datos", out var d) && d is string texto ? texto : "", e.Timestamp ?? DateTimeOffset.UtcNow));
        return entradas;
    }

    public Task BorrarAsync(EntradaBufer e, CancellationToken ct) =>
        tabla.DeleteEntityAsync(e.Particion, e.Fila, ETag.All, ct);

    private async Task CrearAsync(CancellationToken ct)
    {
        if (_creada) return;
        await tabla.CreateIfNotExistsAsync(ct);
        _creada = true;
    }
}
