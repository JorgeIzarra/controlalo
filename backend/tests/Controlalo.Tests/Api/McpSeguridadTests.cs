using System.Net;
using Controlalo.Api.Mcp;
using Controlalo.Api.Web;
using Controlalo.Mcp;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;

namespace Controlalo.Tests.Api;

/// <summary>PRD 9.5, 10.4 y 10.5 del servidor MCP. No necesitan Docker.</summary>
public class McpSeguridadTests
{
    private static readonly object Llamada = new { name = "resumen_mes", arguments = new { } };

    private sealed class Reloj : TimeProvider
    {
        public DateTimeOffset Ahora = DateTimeOffset.Parse("2026-03-20T15:00:00Z");
        public override DateTimeOffset GetUtcNow() => Ahora;
    }

    [Theory]
    [InlineData("initialize")]
    [InlineData("tools/list")]
    [InlineData("tools/call")]
    public async Task Sin_la_clave_de_analisis_todo_es_401(string metodo)
    {
        using var trampa = new SqlTrampa();
        await using var api = ApiDePrueba.SinContenedores(trampa.Cadena);

        foreach (var clave in new[] { null, "otra-clave", ApiDePrueba.Clave, ApiDePrueba.Token(), ApiDePrueba.ClaveMcp + "x" })
        {
            var r = await api.Mcp(metodo, Llamada, clave);
            Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
            Assert.Equal("Bearer", r.Headers.WwwAuthenticate.ToString());
        }
        // La clave fuera de la cabecera estándar no vale.
        foreach (var peticion in new[] { "/api/mcp?code=" + ApiDePrueba.ClaveMcp, "/api/MCP/" })
            Assert.Equal(HttpStatusCode.Unauthorized, (await api.Pedir(HttpMethod.Post, peticion, "{}", clave: ApiDePrueba.ClaveMcp)).StatusCode);
        Assert.Equal(0, trampa.Conexiones);
    }

    [Fact]
    public async Task La_funcion_no_abre_si_la_tuberia_no_valido_la_clave()
    {
        await using var api = ApiDePrueba.SinContenedores();
        await using var ambito = api.Servicios.CreateAsyncScope();
        var funcion = ActivatorUtilities.CreateInstance<FuncionMcp>(ambito.ServiceProvider);
        var http = new DefaultHttpContext();

        var fallo = await Assert.ThrowsAsync<Fallo>(() => funcion.Atender(http.Request));

        Assert.Equal(401, fallo.Estado);
    }

    [Fact]
    public async Task Sin_clave_configurada_el_MCP_no_abre()
    {
        await using var api = ApiDePrueba.SinContenedores(claveMcp: "");
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Mcp("tools/list", clave: "")).StatusCode);
    }

    [Theory]
    [MemberData(nameof(SeguridadTests.RutasDeUsuario), MemberType = typeof(SeguridadTests))]
    public async Task La_clave_de_analisis_no_abre_rutas_de_usuario(string metodo, string ruta)
    {
        await using var api = ApiDePrueba.SinContenedores();
        var r = await api.Pedir(new HttpMethod(metodo), ruta, token: ApiDePrueba.ClaveMcp);
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Theory]
    [InlineData("/api/ingest/bac")]
    [InlineData("/api/ingest/no-leidos")]
    public async Task La_clave_de_analisis_no_abre_la_ingesta(string ruta)
    {
        await using var api = ApiDePrueba.SinContenedores();
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await api.Pedir(HttpMethod.Post, ruta, "[]", ApiDePrueba.ClaveMcp)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await api.Pedir(HttpMethod.Post, ruta, "[]", clave: ApiDePrueba.ClaveMcp)).StatusCode);
    }

    [Fact]
    public async Task Conectar_y_listar_no_despiertan_la_base()
    {
        using var trampa = new SqlTrampa();
        await using var api = ApiDePrueba.SinContenedores(trampa.Cadena);

        await api.ResultadoMcp("initialize", new
        {
            protocolVersion = "2025-06-18", capabilities = new { }, clientInfo = new { name = "prueba", version = "1" },
        });
        var aviso = await api.Mcp("notifications/initialized", id: null);
        var lista = (await api.ResultadoMcp("tools/list")).GetProperty("tools").EnumerateArray().ToList();

        Assert.Equal(HttpStatusCode.Accepted, aviso.StatusCode);
        Assert.Equal(
            ["buscar_movimientos", "comparar_meses", "gasto_por_categoria", "gastos_recurrentes", "resumen_mes", "top_comercios"],
            lista.Select(t => t.GetProperty("name").GetString()!).Order());
        Assert.All(lista, t =>
        {
            Assert.NotEmpty(t.GetProperty("description").GetString()!);
            Assert.True(t.GetProperty("annotations").GetProperty("readOnlyHint").GetBoolean());
            Assert.All(t.GetProperty("inputSchema").GetProperty("properties").EnumerateObject(),
                p => Assert.NotEmpty(p.Value.GetProperty("description").GetString()!));
        });
        Assert.Equal(0, trampa.Conexiones);
    }

    [Theory]
    [InlineData("GET")]
    [InlineData("DELETE")]
    public async Task GET_y_DELETE_responden_405(string metodo)
    {
        await using var api = ApiDePrueba.SinContenedores();
        var r = await api.Pedir(new HttpMethod(metodo), "/api/mcp", token: ApiDePrueba.ClaveMcp);
        Assert.Equal(HttpStatusCode.MethodNotAllowed, r.StatusCode);
    }

    [Fact]
    public async Task Un_cuerpo_roto_es_400()
    {
        await using var api = ApiDePrueba.SinContenedores();
        var r = await api.Pedir(HttpMethod.Post, "/api/mcp", "CANARIO no es JSON", ApiDePrueba.ClaveMcp);
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task Hay_un_limite_por_minuto_que_un_extrano_no_gasta()
    {
        var reloj = new Reloj();
        await using var api = ApiDePrueba.SinContenedores(cambios: s => s.AddSingleton<TimeProvider>(reloj));
        async Task<HttpStatusCode> Listar(string clave = ApiDePrueba.ClaveMcp) => (await api.Mcp("tools/list", clave: clave)).StatusCode;

        for (var i = 0; i < LimitePorMinuto.Maximo; i++) await Listar("otra-clave");
        for (var i = 0; i < LimitePorMinuto.Maximo; i++) Assert.Equal(HttpStatusCode.OK, await Listar());
        Assert.Equal(HttpStatusCode.TooManyRequests, await Listar());

        reloj.Ahora = reloj.Ahora.AddMinutes(1);
        Assert.Equal(HttpStatusCode.OK, await Listar());
    }

    [Fact]
    public async Task Un_fallo_interno_no_da_detalles_ni_deja_valores_en_los_logs()
    {
        // Sin cadena de conexión: el traslado falla antes de leer.
        await using var api = ApiDePrueba.SinContenedores();

        var (error, texto) = await api.Herramienta("buscar_movimientos", new { texto = "CANARIO-COMERCIO" });

        Assert.True(error);
        Assert.Equal("No se pudieron consultar los datos. Intenta de nuevo.", texto);
        var logs = string.Join('\n', api.Logs);
        Assert.Contains("en una herramienta MCP", logs);
        Assert.Contains("/api/mcp 200", logs);
        Assert.DoesNotContain("CANARIO", logs);
        Assert.DoesNotContain(ApiDePrueba.ClaveMcp, logs);
        Assert.DoesNotContain("   at ", logs);
    }
}
