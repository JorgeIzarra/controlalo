using Azure.Data.Tables;
using Controlalo.Api;
using Controlalo.Api.Web;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Controlalo.Tests.Api;

public class ServiciosTests
{
    [Theory]
    [InlineData("AzureWebJobsStorage", "UseDevelopmentStorage=true", "http://127.0.0.1:10002/devstoreaccount1")]
    [InlineData("AzureWebJobsStorage__accountName", "cuentainventada", "https://cuentainventada.table.core.windows.net/")]
    [InlineData("AzureWebJobsStorage:accountName", "cuentainventada", "https://cuentainventada.table.core.windows.net/")]
    public void Se_construyen_con_cadena_de_conexion_o_con_identidad(string variable, string valor, string uri)
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [variable] = valor }).Build();
        using var servicios = new ServiceCollection()
            .AddSingleton<IConfiguration>(config).AddLogging().AgregarControlalo(config).BuildServiceProvider();

        Assert.NotNull(servicios.GetRequiredService<Tuberia>());
        Assert.StartsWith(uri, servicios.GetRequiredService<TableClient>().Uri.ToString());
    }
}
