using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Controlalo.Tests.Api;

/// <summary>Las herramientas MCP con SQL Server y Azurite reales. Todos los datos son inventados.</summary>
[Trait("Category", "Integration")]
public class McpTests
{
    private sealed class Reloj : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => DateTimeOffset.Parse("2026-03-20T15:00:00Z");
    }

    private static object Compra(
        string id, string comercio, decimal monto, string recibido, string moneda = "USD") => new
    {
        messageId = id, receivedAt = recibido, merchant = comercio, amount = monto, currency = moneda,
        cardLast4 = "7391", purchaseType = "CANARIO-TIPO", status = "Aprobada", bankTimeText = "CANARIO-HORA",
    };

    /// <summary>Datos de ejemplo; quedan en el búfer hasta la primera herramienta o petición de usuario.</summary>
    private static async Task<ApiDePrueba> ConDatos()
    {
        var api = ApiDePrueba.ConContenedores(cambios: s => s.AddSingleton<TimeProvider>(new Reloj()));
        object[] lote =
        [
            Compra("CANARIO-ID-1", "VIDEO EJEMPLO", 10m, "2026-01-05T12:00:00Z"),
            Compra("CANARIO-ID-2", "VIDEO EJEMPLO", 10m, "2026-02-05T12:00:00Z"),
            Compra("CANARIO-ID-3", "TIENDA EJEMPLO", 30m, "2026-02-10T12:00:00Z"),
            Compra("CANARIO-ID-4", "VIDEO EJEMPLO", 12m, "2026-03-05T12:00:00Z"),
            Compra("CANARIO-ID-5", "MCDONALDS", 8m, "2026-03-06T12:00:00Z"),
            Compra("CANARIO-ID-6", "CC BANCO GENERAL", 500m, "2026-03-07T12:00:00Z"),
            // 1 de abril en UTC, 31 de marzo en Panamá.
            Compra("CANARIO-ID-7", "CAFÉ EJEMPLO", 3m, "2026-04-01T04:59:00Z"),
        ];
        Assert.Equal(HttpStatusCode.OK, (await api.Pedir(HttpMethod.Post, "/api/ingest/bac", lote, clave: ApiDePrueba.Clave)).StatusCode);
        return api;
    }

    private static async Task<JsonElement> Json(ApiDePrueba api, string herramienta, object? argumentos = null)
    {
        var (error, texto) = await api.Herramienta(herramienta, argumentos);
        Assert.False(error, $"{herramienta}: {texto}");
        return JsonDocument.Parse(texto).RootElement.Clone();
    }

    private static decimal Numero(JsonElement e, string nombre) => e.GetProperty(nombre).GetDecimal();

    private static List<string> Nombres(JsonElement e, string lista, string campo) =>
        [.. e.GetProperty(lista).EnumerateArray().Select(x => x.GetProperty(campo).GetString()!)];

    [Fact]
    public async Task Cada_herramienta_con_datos_de_ejemplo()
    {
        await using var api = await ConDatos();

        // La primera herramienta traslada el búfer antes de leer (9.6).
        var resumen = await Json(api, "resumen_mes");
        Assert.Equal(("2026-03", 23m, 1.15m), (resumen.GetProperty("mes").GetString(), Numero(resumen, "gastado"), Numero(resumen, "promedioDiario")));
        await api.Usuario(HttpMethod.Put, "/api/presupuestos", new { montoMensual = 100, vigenteDesde = "2026-01" });
        resumen = await Json(api, "resumen_mes", new { mes = "2026-03" });
        Assert.Equal((100m, 77m, 23m, 35.65m),
            (Numero(resumen, "presupuesto"), Numero(resumen, "restante"), Numero(resumen, "porcentajeUsado"), Numero(resumen, "proyeccion")));

        var porCategoria = await Json(api, "gasto_por_categoria", new { mes = "2026-03" });
        Assert.Equal(["Sin categoría", "Comida"], Nombres(porCategoria, "categorias", "categoria"));
        Assert.Equal(65.22m, Numero(porCategoria.GetProperty("categorias")[0], "porcentaje"));

        var comparacion = await Json(api, "comparar_meses", new { mesA = "2026-02", mesB = "2026-03" });
        Assert.Equal((40m, 23m, -17m), (Numero(comparacion, "totalA"), Numero(comparacion, "totalB"), Numero(comparacion, "diferencia")));

        var top = await Json(api, "top_comercios", new { desde = "2026-01", hasta = "2026-03", limite = 2 });
        Assert.Equal(["VIDEO EJEMPLO", "TIENDA EJEMPLO"], Nombres(top, "comercios", "nombre"));
        Assert.Equal(32m, Numero(top.GetProperty("comercios")[0], "total"));
        Assert.Equal(["VIDEO EJEMPLO", "MCDONALDS"], Nombres(await Json(api, "top_comercios", new { limite = 2 }), "comercios", "nombre"));

        var busqueda = await Json(api, "buscar_movimientos", new { texto = "cafe", hasta = "2026-03-31" });
        var cafe = busqueda.GetProperty("movimientos")[0];
        Assert.Equal(("2026-03-31", "Gasto"), (cafe.GetProperty("fecha").GetString(), cafe.GetProperty("tipo").GetString()));
        busqueda = await Json(api, "buscar_movimientos", new { desde = "2026-03-06", hasta = "2026-03-07", limite = 1 });
        Assert.Equal(2, busqueda.GetProperty("total").GetInt32());
        Assert.Equal(["Excluido"], Nombres(busqueda, "movimientos", "tipo"));
        Assert.Equal(["MCDONALDS"], Nombres(await Json(api, "buscar_movimientos", new { categoria = "comida" }), "movimientos", "comercio"));

        var recurrentes = await Json(api, "gastos_recurrentes", new { meses = 2 });
        Assert.Equal(["VIDEO EJEMPLO"], Nombres(recurrentes, "comercios", "comercio"));
        Assert.Equal(10m, Numero(recurrentes.GetProperty("comercios")[0], "montoTipico"));
    }

    [Theory]
    [InlineData("top_comercios", """{"limite":21}""", "entre 1 y 20")]
    [InlineData("top_comercios", """{"limite":0}""", "entre 1 y 20")]
    [InlineData("top_comercios", """{"desde":"2025-03","hasta":"2026-03"}""", "12 meses")]
    [InlineData("top_comercios", """{"desde":"2026-03","hasta":"2026-02"}""", "anterior")]
    [InlineData("top_comercios", """{"desde":"2026-03"}""", "juntos")]
    [InlineData("top_comercios", """{"mes":"2026-03","desde":"2026-01","hasta":"2026-02"}""", "no ambos")]
    [InlineData("buscar_movimientos", """{"limite":51}""", "entre 1 y 50")]
    [InlineData("buscar_movimientos", """{"desde":"2025-03-20","hasta":"2026-03-20"}""", "12 meses")]
    [InlineData("buscar_movimientos", """{"desde":"ayer"}""", "AAAA-MM-DD")]
    [InlineData("buscar_movimientos", """{"categoria":"Viajes"}""", "Categoría desconocida")]
    [InlineData("buscar_movimientos", """{"limite":"muchos"}""", "Revisa los parámetros")]
    [InlineData("gastos_recurrentes", """{"meses":13}""", "entre 2 y 12")]
    [InlineData("gastos_recurrentes", """{"meses":1}""", "entre 2 y 12")]
    [InlineData("resumen_mes", """{"mes":"marzo"}""", "AAAA-MM")]
    [InlineData("comparar_meses", """{"mesA":"2026-03"}""", "Revisa los parámetros")]
    public async Task Los_parametros_fuera_de_rango_dan_un_error_claro(string herramienta, string argumentos, string mensaje)
    {
        await using var api = await ConDatos();
        var (error, texto) = await api.Herramienta(herramienta, JsonDocument.Parse(argumentos).RootElement);
        Assert.True(error, texto);
        Assert.Contains(mensaje, texto);
    }

    [Theory]
    [InlineData("top_comercios", """{"desde":"2025-04","hasta":"2026-03","limite":20}""")]
    [InlineData("buscar_movimientos", """{"desde":"2025-03-21","hasta":"2026-03-20","limite":50}""")]
    [InlineData("buscar_movimientos", """{"hasta":"2025-02-28"}""")]
    [InlineData("gastos_recurrentes", """{"meses":12}""")]
    public async Task Los_limites_exactos_se_aceptan(string herramienta, string argumentos)
    {
        await using var api = await ConDatos();
        await Json(api, herramienta, JsonDocument.Parse(argumentos).RootElement);
    }

    [Fact]
    public async Task Ninguna_herramienta_devuelve_campos_prohibidos_ni_cambia_la_base()
    {
        await using var api = await ConDatos();
        // Nota, regla con motivo y presupuesto, para que haya algo que filtrar.
        var movimientos = (await api.Usuario(HttpMethod.Get, "/api/movimientos")).GetProperty("elementos");
        foreach (var m in movimientos.EnumerateArray())
            await api.Usuario(HttpMethod.Patch, $"/api/movimientos/{m.GetProperty("id").GetInt32()}", new { nota = "CANARIO-NOTA" });
        await api.Usuario(HttpMethod.Post, "/api/reglas",
            new { patron = "PATRON CANARIO-REGLA", tipoCoincidencia = "Contiene", accion = "Excluir", motivoExclusion = "CANARIO-MOTIVO" });
        await api.Usuario(HttpMethod.Put, "/api/presupuestos", new { montoMensual = 100, vigenteDesde = "2026-01" });

        Task<string> Foto() => api.Base(async db => JsonSerializer.Serialize(new object[]
        {
            await db.Movimientos.AsNoTracking().OrderBy(x => x.Id).ToListAsync(),
            await db.Categorias.AsNoTracking().OrderBy(x => x.Id).ToListAsync(),
            await db.Reglas.AsNoTracking().OrderBy(x => x.Id).ToListAsync(),
            await db.Presupuestos.AsNoTracking().OrderBy(x => x.Id).ToListAsync(),
            await db.AvisosNoLeidos.AsNoTracking().OrderBy(x => x.Id).ToListAsync(),
        }));
        var antes = await Foto();

        var herramientas = (await api.ResultadoMcp("tools/list")).GetProperty("tools").EnumerateArray()
            .Select(t => t.GetProperty("name").GetString()!).ToList();
        Assert.Equal(6, herramientas.Count);
        var respuestas = "";
        foreach (var nombre in herramientas)
            respuestas += (await Json(api, nombre, nombre switch
            {
                "comparar_meses" => new { mesA = "2026-02", mesB = "2026-03" },
                "gastos_recurrentes" => new { meses = 2 },
                _ => new { },
            })).GetRawText();
        // La nota no sirve para buscar.
        var porNota = await Json(api, "buscar_movimientos", new { texto = "CANARIO-NOTA" });

        Assert.Equal(0, porNota.GetProperty("total").GetInt32());
        foreach (var prohibido in new[] { "CANARIO", "7391", "ultimos4", "idExterno", "messageId", "nota", "motivo" })
            Assert.DoesNotContain(prohibido, respuestas, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(antes, await Foto());
    }
}
