using Azure.Data.Tables;
using Controlalo.Api.Datos;
using Controlalo.Api.Ingesta;
using Controlalo.Api.Web;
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
        servicios.AddSingleton(_ => new Bufer(new TableClient(config["AzureWebJobsStorage"], "bufer")));
        servicios.AddSingleton(Tuberia.ClavesDeGoogle());
        servicios.AddSingleton<Traslado>();
        servicios.AddSingleton<Tuberia>();
        // EF y Azure registran valores y URLs: solo pasan los registros propios (10.6).
        servicios.AddLogging(l => l
            .AddFilter((categoria, nivel) => categoria == "Controlalo" ? nivel >= LogLevel.Information : nivel >= LogLevel.Warning)
            .AddFilter("Microsoft.EntityFrameworkCore", LogLevel.None));
        return servicios;
    }
}
