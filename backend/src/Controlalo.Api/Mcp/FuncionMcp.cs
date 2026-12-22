using Controlalo.Api.Datos;
using Controlalo.Api.Ingesta;
using Controlalo.Api.Web;
using Controlalo.Mcp;
using Microsoft.AspNetCore.Http;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Extensions.Logging;

namespace Controlalo.Api.Mcp;

public class FuncionMcp(ControlaloDb db, TimeProvider reloj, Traslado traslado, ILoggerFactory logs)
{
    [Function("Mcp")]
    public async Task Atender(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", "get", "delete", Route = "mcp")] HttpRequest req)
    {
        // Segunda barrera: si la tubería no tomó esta ruta por la del MCP, no se abre con otra credencial.
        if (!req.HttpContext.Items.ContainsKey(Tuberia.ClaveDeAnalisisValida))
            throw new Fallo(401, "Clave de análisis ausente o incorrecta.");

        await ServidorMcp.AtenderAsync(
            req.HttpContext, new HerramientasMcp(db, reloj).Todas(), traslado.AntesDeUsarLaBaseAsync,
            logs, logs.CreateLogger("Controlalo"));
    }
}
