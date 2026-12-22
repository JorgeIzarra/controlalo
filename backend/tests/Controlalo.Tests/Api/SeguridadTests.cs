using System.Net;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.IdentityModel.Tokens;

namespace Controlalo.Tests.Api;

/// <summary>PRD 10.4 y 10.6 (sin MCP). No necesitan Docker.</summary>
public class SeguridadTests
{
    public static TheoryData<string, string> RutasDeUsuario()
    {
        var datos = new TheoryData<string, string>();
        foreach (var (_, _, d) in ApiDePrueba.Funciones())
        {
            var ruta = d.Route!;
            if (ruta == "health" || ruta.StartsWith("ingest/") || d.Methods![0] == "options") continue;
            datos.Add(d.Methods![0].ToUpperInvariant(), "/api/" + Regex.Replace(ruta, @"\{id:int\}", "1"));
        }
        return datos;
    }

    [Theory]
    [MemberData(nameof(RutasDeUsuario))]
    public async Task Toda_ruta_de_usuario_exige_un_token_de_Google_valido_y_permitido(string metodo, string ruta)
    {
        await using var api = ApiDePrueba.SinContenedores();
        var otraLlave = new RsaSecurityKey(RSA.Create(2048)) { KeyId = "prueba" };
        async Task<HttpStatusCode> Con(string? token = null, string? clave = null) =>
            (await api.Pedir(new HttpMethod(metodo), ruta, token: token, clave: clave)).StatusCode;

        Assert.Equal(HttpStatusCode.Unauthorized, await Con());
        Assert.Equal(HttpStatusCode.Unauthorized, await Con("no-es-un-token"));
        Assert.Equal(HttpStatusCode.Unauthorized, await Con(ApiDePrueba.Token(minutos: -10)));
        Assert.Equal(HttpStatusCode.Unauthorized, await Con(ApiDePrueba.Token(llave: otraLlave)));
        Assert.Equal(HttpStatusCode.Unauthorized, await Con(ApiDePrueba.Token(aud: "cliente-ajeno")));
        Assert.Equal(HttpStatusCode.Unauthorized, await Con(ApiDePrueba.Token(iss: "https://ejemplo.invalid")));
        Assert.Equal(HttpStatusCode.Forbidden, await Con(ApiDePrueba.Token(sub: "sub-ajeno")));
        Assert.Equal(HttpStatusCode.Unauthorized, await Con(clave: ApiDePrueba.Clave));
        Assert.Equal(HttpStatusCode.Unauthorized, await Con(ApiDePrueba.Clave));
    }

    [Theory]
    [InlineData("accounts.google.com", "cliente-web-prueba")]
    [InlineData("https://accounts.google.com", "cliente-android-prueba")]
    public async Task Me_responde_el_sub_de_una_cuenta_permitida(string iss, string aud)
    {
        await using var api = ApiDePrueba.SinContenedores();
        var r = await api.Pedir(HttpMethod.Get, "/api/me", token: ApiDePrueba.Token(iss: iss, aud: aud));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("""{"sub":"sub-permitido"}""", await r.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Me_dice_el_sub_al_negar_una_cuenta()
    {
        await using var api = ApiDePrueba.SinContenedores();
        var r = await api.Pedir(HttpMethod.Get, "/api/me", token: ApiDePrueba.Token(sub: "sub-nuevo"));
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.Equal("application/problem+json", r.Content.Headers.ContentType!.MediaType);
        Assert.Contains("\"sub\":\"sub-nuevo\"", await r.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("/api/ingest/bac")]
    [InlineData("/api/ingest/no-leidos")]
    [InlineData("/api/INGEST/bac")]
    public async Task La_ingesta_solo_abre_con_su_clave(string ruta)
    {
        await using var api = ApiDePrueba.SinContenedores();
        async Task<HttpStatusCode> Con(string? token = null, string? clave = null) =>
            (await api.Pedir(HttpMethod.Post, ruta, "[]", token, clave)).StatusCode;

        Assert.Equal(HttpStatusCode.Unauthorized, await Con());
        Assert.Equal(HttpStatusCode.Unauthorized, await Con(clave: "otra-clave"));
        Assert.Equal(HttpStatusCode.Unauthorized, await Con(ApiDePrueba.Token()));
    }

    [Fact]
    public async Task Sin_clave_configurada_la_ingesta_no_abre()
    {
        await using var api = ApiDePrueba.SinContenedores(clave: "");
        var r = await api.Pedir(HttpMethod.Post, "/api/ingest/bac", "[]", clave: "");
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Fact]
    public async Task Cors_solo_para_los_origenes_permitidos()
    {
        await using var api = ApiDePrueba.SinContenedores();
        var preflight = await api.Pedir(HttpMethod.Options, "/api/movimientos/1", origen: ApiDePrueba.Origen);
        Assert.Equal(HttpStatusCode.NoContent, preflight.StatusCode);
        Assert.Equal(ApiDePrueba.Origen, preflight.Headers.GetValues("Access-Control-Allow-Origin").Single());

        // También en un 401, para que la web pueda leerlo.
        var sinToken = await api.Pedir(HttpMethod.Get, "/api/resumen", origen: ApiDePrueba.Origen);
        Assert.True(sinToken.Headers.Contains("Access-Control-Allow-Origin"));

        var ajeno = await api.Pedir(HttpMethod.Get, "/api/health", origen: "https://ejemplo.invalid");
        Assert.False(ajeno.Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Fact]
    public async Task Ni_los_logs_ni_los_errores_llevan_cabeceras_cuerpos_consultas_ni_trazas()
    {
        // Sin cadena de conexión: la ruta de usuario termina en 500.
        await using var api = ApiDePrueba.SinContenedores();
        var token = ApiDePrueba.Token();

        var error = await api.Pedir(HttpMethod.Post, "/api/movimientos?q=CANARIO-CONSULTA", """{"comercio":"CANARIO-CUERPO"}""", token);
        await api.Pedir(HttpMethod.Post, "/api/ingest/bac", "CANARIO-CUERPO no es JSON", clave: ApiDePrueba.Clave);
        await api.Pedir(HttpMethod.Post, "/api/ingest/bac", "[]", clave: "CANARIO-CLAVE");

        Assert.Equal(HttpStatusCode.InternalServerError, error.StatusCode);
        Assert.Equal("""{"title":"Error interno del servidor.","status":500}""", await error.Content.ReadAsStringAsync());
        var logs = string.Join('\n', api.Logs);
        Assert.Contains("/api/movimientos 500", logs);
        Assert.Contains("/api/ingest/bac 400", logs);
        Assert.DoesNotContain("CANARIO", logs);
        Assert.DoesNotContain(token, logs);
        Assert.DoesNotContain("   at ", logs);
    }
}
