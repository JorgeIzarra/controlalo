using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using Controlalo.Api.Ingesta;
using Microsoft.AspNetCore.Http;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Middleware;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

namespace Controlalo.Api.Web;

/// <summary>
/// CORS, autenticación (10.1 y 10.2), traslado del búfer (9.6), errores y log (10.6) de toda petición HTTP.
/// Todo exige un token de Google salvo /health, /ingest/* y el preflight de CORS.
/// </summary>
public class Tuberia(
    IConfiguration config,
    BaseConfigurationManager clavesGoogle,
    Traslado traslado,
    ILoggerFactory logs)
{
    private readonly ILogger _log = logs.CreateLogger("Controlalo");
    private readonly HashSet<string> _origenes = Lista(config["ALLOWED_ORIGINS"]);
    private readonly HashSet<string> _clientes = Lista(config["GOOGLE_CLIENT_IDS"]);
    private readonly HashSet<string> _subs = Lista(config["ALLOWED_GOOGLE_SUBS"]);

    public static BaseConfigurationManager ClavesDeGoogle() =>
        new Microsoft.IdentityModel.Protocols.ConfigurationManager<OpenIdConnectConfiguration>(
            "https://accounts.google.com/.well-known/openid-configuration",
            new OpenIdConnectConfigurationRetriever());

    public async Task InvocarAsync(HttpContext http, Func<Task> siguiente)
    {
        var reloj = Stopwatch.StartNew();
        var ruta = http.Request.Path;
        try
        {
            Cors(http);
            if (HttpMethods.IsOptions(http.Request.Method))
            {
                http.Response.StatusCode = StatusCodes.Status204NoContent;
                return;
            }

            if (ruta.StartsWithSegments("/api/ingest"))
            {
                ValidarClaveDeIngesta(http.Request);
            }
            else if (!string.Equals(ruta.Value, "/api/health", StringComparison.OrdinalIgnoreCase))
            {
                http.Items["sub"] = await ValidarTokenAsync(http.Request);
                if (!ruta.StartsWithSegments("/api/me"))
                    await traslado.AntesDeUsarLaBaseAsync(http.RequestAborted);
            }

            await siguiente();
        }
        catch (Fallo fallo)
        {
            await Http.Problema(http, fallo);
        }
        catch (DbUpdateException ex) when (EsDuplicado(ex))
        {
            await Http.Problema(http, new Fallo(409, "Ya existe un registro igual."));
        }
        catch (Exception) when (http.RequestAborted.IsCancellationRequested)
        {
            // El cliente se fue: no es un fallo de la API.
            if (!http.Response.HasStarted) http.Response.StatusCode = 499;
        }
        catch (Exception ex)
        {
            // Solo el tipo: el mensaje de SQL puede traer valores (10.6).
            _log.LogError("Error {Tipo} en {Ruta}", ex.GetType().Name, ruta.Value);
            if (!http.Response.HasStarted)
                await Http.Problema(http, new Fallo(500, "Error interno del servidor."));
        }
        finally
        {
            // La ruta va sin consulta: ?q= lleva comercios.
            _log.LogInformation("{Ruta} {Codigo} {Duracion} ms", ruta.Value, http.Response.StatusCode, reloj.ElapsedMilliseconds);
        }
    }

    public static bool EsDuplicado(DbUpdateException ex) => ex.InnerException is SqlException { Number: 2601 or 2627 };

    private void Cors(HttpContext http)
    {
        var cabeceras = http.Response.Headers;
        cabeceras.Vary = "Origin";
        var origen = http.Request.Headers.Origin.ToString();
        if (!_origenes.Contains(origen)) return;
        cabeceras.AccessControlAllowOrigin = origen;
        cabeceras.AccessControlAllowMethods = "GET, POST, PUT, PATCH, DELETE";
        cabeceras.AccessControlAllowHeaders = "Authorization, Content-Type";
        cabeceras.AccessControlMaxAge = "3600";
    }

    private void ValidarClaveDeIngesta(HttpRequest req)
    {
        var esperada = config["INGEST_KEY"];
        // Se comparan los hashes para que tampoco se filtre el largo de la clave.
        if (string.IsNullOrEmpty(esperada) || !CryptographicOperations.FixedTimeEquals(
                SHA256.HashData(Encoding.UTF8.GetBytes(req.Headers["X-Ingest-Key"].ToString())),
                SHA256.HashData(Encoding.UTF8.GetBytes(esperada))))
            throw new Fallo(401, "Clave de ingesta ausente o incorrecta.");
    }

    private async Task<string> ValidarTokenAsync(HttpRequest req)
    {
        var cabecera = req.Headers.Authorization.ToString();
        if (!cabecera.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            throw new Fallo(401, "Inicia sesión para continuar.");

        var resultado = await new JsonWebTokenHandler().ValidateTokenAsync(cabecera[7..].Trim(), new TokenValidationParameters
        {
            ConfigurationManager = clavesGoogle,
            ValidIssuers = ["accounts.google.com", "https://accounts.google.com"],
            ValidAudiences = _clientes,
            ValidAlgorithms = [SecurityAlgorithms.RsaSha256],
            RequireExpirationTime = true,
            ClockSkew = TimeSpan.FromMinutes(1),
        });
        if (!resultado.IsValid || !resultado.Claims.TryGetValue("sub", out var valor) || valor is not string sub || sub.Length == 0)
            throw new Fallo(401, "La sesión no es válida o venció.");

        return _subs.Contains(sub) ? sub : throw new Fallo(403, "Esta cuenta no tiene acceso.", sub);
    }

    private static HashSet<string> Lista(string? valor) =>
        new((valor ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries), StringComparer.Ordinal);
}

/// <summary>Conecta la tubería con el worker; los temporizadores pasan de largo.</summary>
public class TuberiaWorker(Tuberia tuberia) : IFunctionsWorkerMiddleware
{
    public Task Invoke(FunctionContext context, FunctionExecutionDelegate next) =>
        context.GetHttpContext() is { } http ? tuberia.InvocarAsync(http, () => next(context)) : next(context);
}
