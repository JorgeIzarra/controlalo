using Azure.Data.Tables;
using Azure.Identity;
using Controlalo.Api.Datos;
using Controlalo.Api.Ingesta;
using Controlalo.Api.Web;
using Controlalo.Mcp;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Controlalo.Api;

public static class Servicios
{
    /// <summary>Lo comparten el worker y las pruebas.</summary>
    public static IServiceCollection AgregarControlalo(this IServiceCollection servicios, IConfiguration config)
    {
        servicios.AddDbContext<ControlaloDb>(o =>
            o.UseSqlServer(config["SQL_CONNECTION"] ?? "", sql => sql.EnableRetryOnFailure()));
        servicios.AddSingleton(_ => TablaDelBufer(config));
        servicios.AddSingleton<Bufer>();
        servicios.AddSingleton(TimeProvider.System);
        servicios.AddSingleton(Tuberia.ClavesDeGoogle());
        servicios.AddSingleton<Traslado>();
        servicios.AddSingleton<LimitePorMinuto>();
        servicios.AddSingleton<Tuberia>();
        // EF y Azure registran valores y URLs: solo pasan los registros propios (10.6).
        servicios.AddLogging(l => l
            .AddFilter((categoria, nivel) => categoria == "Controlalo" ? nivel >= LogLevel.Information : nivel >= LogLevel.Warning)
            .AddFilter("Microsoft.EntityFrameworkCore", LogLevel.None)
            // El SDK registra las excepciones con su mensaje.
            .AddFilter("ModelContextProtocol", LogLevel.None));
        return servicios;
    }

    /// <summary>La tabla se llama "bufer": la infraestructura debe usar el mismo nombre.</summary>
    private static TableClient TablaDelBufer(IConfiguration config)
    {
        const string tabla = "bufer";
        // Cadena de conexión en local (Azurite); en Azure, identidad administrada y solo el nombre de la cuenta.
        return config["AzureWebJobsStorage"] is { Length: > 0 } cadena
            ? new TableClient(cadena, tabla)
            : new TableClient(
                new Uri($"https://{config["AzureWebJobsStorage:accountName"] ?? config["AzureWebJobsStorage__accountName"]}.table.core.windows.net"),
                tabla, new DefaultAzureCredential());
    }
}
