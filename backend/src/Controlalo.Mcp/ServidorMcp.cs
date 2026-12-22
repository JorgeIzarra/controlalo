using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using ModelContextProtocol;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace Controlalo.Mcp;

/// <summary>Streamable HTTP sin estado: cada POST trae un mensaje JSON-RPC. La clave la valida quien llama.</summary>
public static class ServidorMcp
{
    /// <param name="antesDeLeer">Se ejecuta antes de cada herramienta, no al conectar ni al listar.</param>
    public static async Task AtenderAsync(
        HttpContext http, IEnumerable<McpServerTool> herramientas, Func<CancellationToken, Task> antesDeLeer,
        ILoggerFactory logs, ILogger log)
    {
        var respuesta = http.Response;
        if (!HttpMethods.IsPost(http.Request.Method))
        {
            // Sin sesiones no hay flujo que abrir (GET) ni que cerrar (DELETE).
            respuesta.StatusCode = StatusCodes.Status405MethodNotAllowed;
            respuesta.Headers.Allow = HttpMethods.Post;
            return;
        }

        var ct = http.RequestAborted;
        JsonRpcMessage? mensaje;
        try
        {
            mensaje = await JsonSerializer.DeserializeAsync<JsonRpcMessage>(http.Request.Body, McpJsonUtilities.DefaultOptions, ct);
        }
        catch (JsonException)
        {
            mensaje = null;
        }
        if (mensaje is null)
        {
            respuesta.StatusCode = StatusCodes.Status400BadRequest;
            return;
        }

        var opciones = new McpServerOptions
        {
            ServerInfo = new() { Name = "controlalo", Version = "1.0.0" },
            ServerInstructions = "Gastos personales del usuario, solo lectura. Montos en USD; meses y fechas en hora de Panamá.",
            ToolCollection = [.. herramientas],
        };
        opciones.Filters.Request.CallToolFilters.Add(siguiente => async (peticion, cancelar) =>
        {
            // El resultado se arma aquí: el SDK antepone un texto en inglés a las excepciones.
            try
            {
                await antesDeLeer(cancelar);
                return await siguiente(peticion, cancelar);
            }
            catch (McpException ex) when (ex is not McpProtocolException)
            {
                return Fallo(ex.Message);
            }
            catch (Exception ex) when (ex is not McpException && !cancelar.IsCancellationRequested)
            {
                // Solo el tipo: el mensaje puede traer valores (10.6).
                log.LogError("Error {Tipo} en una herramienta MCP", ex.GetType().Name);
                return Fallo(ex is ArgumentException or JsonException
                    ? "Revisa los parámetros de la herramienta."
                    : "No se pudieron consultar los datos. Intenta de nuevo.");
            }
        });

        await using var transporte = new StreamableHttpServerTransport(logs) { Stateless = true };
        await using var servidor = McpServer.Create(transporte, opciones, logs);
        var atencion = servidor.RunAsync(ct);
        respuesta.ContentType = "text/event-stream";
        respuesta.Headers.CacheControl = "no-store";
        // false: era una notificación o una respuesta del cliente, sin nada que contestar.
        if (!await transporte.HandlePostRequestAsync(mensaje, respuesta.Body, ct))
        {
            respuesta.ContentType = null;
            respuesta.StatusCode = StatusCodes.Status202Accepted;
        }
        await transporte.DisposeAsync();
        await atencion;
    }

    private static CallToolResult Fallo(string mensaje) =>
        new() { IsError = true, Content = [new TextContentBlock { Text = mensaje }] };
}
