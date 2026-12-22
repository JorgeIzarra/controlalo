using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using Azure.Data.Tables;
using Controlalo.Api;
using Controlalo.Api.Datos;
using Controlalo.Api.Ingesta;
using Controlalo.Api.Web;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

namespace Controlalo.Tests.Api;

/// <summary>
/// La tubería y las funciones reales sobre un servidor en memoria: las rutas salen de los atributos [HttpTrigger].
/// </summary>
public sealed class ApiDePrueba : IAsyncDisposable
{
    public const string Clave = "clave-de-ingesta-inventada";
    public const string Cliente = "cliente-web-prueba";
    public const string Sub = "sub-permitido";
    public const string ClaveMcp = "clave-de-analisis-inventada";
    public const string Origen = "http://localhost:8081";

    internal static readonly RsaSecurityKey Llave = new(RSA.Create(2048)) { KeyId = "prueba" };
    private readonly IHost _host;
    private readonly string? _baseTemporal;

    public ConcurrentQueue<string> Logs { get; } = new();
    public HttpClient Http { get; }
    public IServiceProvider Servicios => _host.Services;

    private ApiDePrueba(
        Dictionary<string, string?> variables, string? baseTemporal, Action<IServiceCollection>? cambios = null)
    {
        _baseTemporal = baseTemporal;
        var config = new ConfigurationBuilder().AddInMemoryCollection(variables).Build();
        var tabla = "bufer" + Guid.NewGuid().ToString("N");
        _host = new HostBuilder()
            .ConfigureLogging(l => l.ClearProviders().AddProvider(new Captura(Logs)))
            .ConfigureWebHost(web => web.UseTestServer()
                .ConfigureServices(s =>
                {
                    s.AddRouting();
                    s.AddSingleton<IConfiguration>(config);
                    s.AgregarControlalo(config);
                    var google = new OpenIdConnectConfiguration();
                    google.SigningKeys.Add(Llave);
                    s.AddSingleton<BaseConfigurationManager>(new StaticConfigurationManager<OpenIdConnectConfiguration>(google));
                    s.AddSingleton(_ => new TableClient(config["AzureWebJobsStorage"], tabla));
                    cambios?.Invoke(s);
                })
                .Configure(app =>
                {
                    app.UseRouting();
                    app.Use((http, siguiente) =>
                        http.RequestServices.GetRequiredService<Tuberia>().InvocarAsync(http, () => siguiente(http)));
                    app.UseEndpoints(MapearFunciones);
                }))
            .Start();
        Http = _host.GetTestClient();
    }

    /// <summary>Sin contenedores: para lo que se rechaza antes de tocar la base o el búfer.</summary>
    public static ApiDePrueba SinContenedores(
        string sql = "", string clave = Clave, string claveMcp = ClaveMcp, Action<IServiceCollection>? cambios = null)
    {
        var variables = Variables(sql, clave);
        variables["MCP_KEY"] = claveMcp;
        return new(variables, null, cambios);
    }

    /// <summary>SQL Server real (variable SQL_CONNECTION) y Azurite, con base y tabla propias.</summary>
    public static ApiDePrueba ConContenedores(string? sql = null, Action<IServiceCollection>? cambios = null)
    {
        if (sql is not null) return new(Variables(sql, Clave), null, cambios);
        var servidor = Environment.GetEnvironmentVariable("SQL_CONNECTION")
            ?? throw new InvalidOperationException("Define SQL_CONNECTION con el SQL Server de pruebas.");
        var cadena = new SqlConnectionStringBuilder(servidor) { InitialCatalog = "controlalo_" + Guid.NewGuid().ToString("N") };
        return new(Variables(cadena.ConnectionString, Clave), cadena.ConnectionString, cambios);
    }

    private static Dictionary<string, string?> Variables(string sql, string clave) => new()
    {
        ["SQL_CONNECTION"] = sql,
        ["INGEST_KEY"] = clave,
        ["MCP_KEY"] = ClaveMcp,
        ["GOOGLE_CLIENT_IDS"] = "cliente-android-prueba, " + Cliente,
        ["ALLOWED_GOOGLE_SUBS"] = Sub,
        ["ALLOWED_ORIGINS"] = Origen,
        ["AzureWebJobsStorage"] = Environment.GetEnvironmentVariable("AzureWebJobsStorage") ?? "UseDevelopmentStorage=true",
    };

    public static string Token(
        string sub = Sub, string aud = Cliente, string iss = "https://accounts.google.com",
        int minutos = 30, SecurityKey? llave = null) =>
        new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = iss,
            Audience = aud,
            Claims = new Dictionary<string, object> { ["sub"] = sub },
            IssuedAt = DateTime.UtcNow.AddHours(-2),
            NotBefore = DateTime.UtcNow.AddHours(-2),
            Expires = DateTime.UtcNow.AddMinutes(minutos),
            SigningCredentials = new(llave ?? Llave, SecurityAlgorithms.RsaSha256),
        });

    public async Task<HttpResponseMessage> Pedir(
        HttpMethod metodo, string ruta, object? cuerpo = null, string? token = null, string? clave = null,
        string? origen = null, CancellationToken ct = default)
    {
        var peticion = new HttpRequestMessage(metodo, ruta);
        if (cuerpo is string texto) peticion.Content = new StringContent(texto);
        else if (cuerpo is not null) peticion.Content = JsonContent.Create(cuerpo);
        if (token is not null) peticion.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (clave is not null) peticion.Headers.Add("X-Ingest-Key", clave);
        if (origen is not null) peticion.Headers.Add("Origin", origen);
        return await Http.SendAsync(peticion, ct);
    }

    public Task<HttpResponseMessage> Mcp(
        string metodoMcp, object? parametros = null, string? clave = ClaveMcp, int? id = 1)
    {
        var peticion = new HttpRequestMessage(HttpMethod.Post, "/api/mcp")
        {
            Content = JsonContent.Create(new Dictionary<string, object?> { ["jsonrpc"] = "2.0", ["method"] = metodoMcp, ["params"] = parametros ?? new { } }
                .Concat(id is null ? [] : [new("id", id)]).ToDictionary()),
        };
        peticion.Headers.Accept.ParseAdd("application/json, text/event-stream");
        if (clave is not null) peticion.Headers.Authorization = new AuthenticationHeaderValue("Bearer", clave);
        return Http.SendAsync(peticion);
    }

    /// <summary>El "result" de una petición MCP que debe responder 200.</summary>
    public async Task<JsonElement> ResultadoMcp(string metodoMcp, object? parametros = null)
    {
        var r = await Mcp(metodoMcp, parametros);
        var texto = await r.Content.ReadAsStringAsync();
        Assert.True(r.IsSuccessStatusCode, $"{metodoMcp}: {(int)r.StatusCode} {texto}");
        var datos = texto.Split('\n').Single(l => l.StartsWith("data: "))[6..];
        return JsonDocument.Parse(datos).RootElement.GetProperty("result").Clone();
    }

    /// <summary>Ejecuta una herramienta: si falló y su texto.</summary>
    public async Task<(bool Error, string Texto)> Herramienta(string nombre, object? argumentos = null)
    {
        var r = await ResultadoMcp("tools/call", new { name = nombre, arguments = argumentos ?? new { } });
        return (r.TryGetProperty("isError", out var e) && e.GetBoolean(),
            r.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    /// <summary>Petición de usuario permitido que debe responder bien.</summary>
    public async Task<JsonElement> Usuario(HttpMethod metodo, string ruta, object? cuerpo = null, HttpStatusCode? espera = null)
    {
        var r = await Pedir(metodo, ruta, cuerpo, Token());
        var texto = await r.Content.ReadAsStringAsync();
        Assert.True(espera is null ? r.IsSuccessStatusCode : r.StatusCode == espera, $"{metodo} {ruta}: {(int)r.StatusCode} {texto}");
        return texto.StartsWith('{') || texto.StartsWith('[') ? JsonDocument.Parse(texto).RootElement.Clone() : default;
    }

    public async Task<T> Base<T>(Func<ControlaloDb, Task<T>> consulta)
    {
        await using var ambito = Servicios.CreateAsyncScope();
        return await consulta(ambito.ServiceProvider.GetRequiredService<ControlaloDb>());
    }

    public static IEnumerable<(Type Tipo, MethodInfo Metodo, HttpTriggerAttribute Disparador)> Funciones() =>
        from tipo in typeof(Tuberia).Assembly.GetTypes()
        from metodo in tipo.GetMethods()
        where metodo.GetCustomAttribute<FunctionAttribute>() is not null
        from parametro in metodo.GetParameters()
        let disparador = parametro.GetCustomAttribute<HttpTriggerAttribute>()
        where disparador is not null
        select (tipo, metodo, disparador);

    private static void MapearFunciones(Microsoft.AspNetCore.Routing.IEndpointRouteBuilder rutas)
    {
        foreach (var (tipo, metodo, disparador) in Funciones())
        {
            rutas.MapMethods("/api/" + disparador.Route, disparador.Methods!, async (HttpContext http) =>
            {
                var argumentos = metodo.GetParameters().Select(p => p.ParameterType == typeof(HttpRequest)
                    ? (object)http.Request
                    : int.Parse((string)http.Request.RouteValues[p.Name!]!)).ToArray();
                if (metodo.Invoke(ActivatorUtilities.CreateInstance(http.RequestServices, tipo), argumentos) is Task tarea)
                    await tarea;
            });
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (_baseTemporal is not null)
            await Base(db => db.Database.EnsureDeletedAsync());
        Http.Dispose();
        _host.Dispose();
    }

    private sealed class Captura(ConcurrentQueue<string> logs) : ILoggerProvider, ILogger
    {
        public ILogger CreateLogger(string categoria) => this;
        public IDisposable? BeginScope<TState>(TState estado) where TState : notnull => null;
        public bool IsEnabled(LogLevel nivel) => true;
        public void Log<TState>(LogLevel nivel, EventId id, TState estado, Exception? ex, Func<TState, Exception?, string> formato) =>
            logs.Enqueue(formato(estado, ex) + ex);
        public void Dispose() { }
    }
}

/// <summary>Un "SQL Server" que solo cuenta quién llama.</summary>
public sealed class SqlTrampa : IDisposable
{
    private readonly TcpListener _escucha = new(IPAddress.Loopback, 0);
    private int _conexiones;

    public SqlTrampa()
    {
        _escucha.Start();
        _ = Task.Run(async () =>
        {
            try
            {
                while (true)
                {
                    using var cliente = await _escucha.AcceptTcpClientAsync();
                    Interlocked.Increment(ref _conexiones);
                }
            }
            catch (Exception e) when (e is SocketException or ObjectDisposedException) { }
        });
    }

    public int Conexiones => Volatile.Read(ref _conexiones);

    public string Cadena =>
        $"Server=tcp:127.0.0.1,{((IPEndPoint)_escucha.LocalEndpoint).Port};Database=x;User Id=nadie;Password=x;Connect Timeout=2;Encrypt=False";

    public void Dispose() => _escucha.Stop();
}
