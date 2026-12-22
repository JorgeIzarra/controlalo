using System.Net;
using System.Text.Json;
using Azure.Core;
using Azure.Data.Tables;
using Azure.Identity;
using Controlalo.Api.Datos;
using Controlalo.Api.Funciones;
using Controlalo.Api.Ingesta;
using Controlalo.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Controlalo.Tests.Api;

/// <summary>SQL Server y Azurite reales. Todos los datos son inventados.</summary>
[Trait("Category", "Integration")]
public class IntegracionTests
{
    private static readonly HttpMethod Get = HttpMethod.Get, Post = HttpMethod.Post, Put = HttpMethod.Put,
        Patch = HttpMethod.Patch, Delete = HttpMethod.Delete;

    private static Dictionary<string, object?> Compra(
        string id, string comercio = "TIENDA EJEMPLO", decimal monto = 8.40m, string moneda = "USD",
        string estado = "Aprobada", string recibido = "2026-03-10T19:20:12Z") => new()
    {
        ["messageId"] = id, ["receivedAt"] = recibido, ["merchant"] = comercio, ["amount"] = monto,
        ["currency"] = moneda, ["cardLast4"] = "0000", ["purchaseType"] = "Internet", ["status"] = estado,
        ["bankTimeText"] = "2026/03/10-13:20:05",
    };

    [Fact]
    public async Task Quitar_el_presupuesto_global_guarda_null_desde_su_mes_sin_tocar_los_anteriores()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await api.Usuario(Put, "/api/presupuestos",
            new { categoriaId = (int?)null, montoMensual = 100m, vigenteDesde = "2026-01" }, HttpStatusCode.NoContent);
        await api.Usuario(Put, "/api/presupuestos",
            new { categoriaId = (int?)null, montoMensual = (decimal?)null, vigenteDesde = "2026-03" }, HttpStatusCode.NoContent);

        var guardado = await api.Base(db => db.Presupuestos.SingleAsync(
            p => p.CategoriaId == null && p.VigenteDesde == new DateOnly(2026, 3, 1)));
        Assert.Null(guardado.MontoMensual);

        foreach (var mes in new[] { "2026-03", "2026-04" })
        {
            var sin = await api.Usuario(Get, "/api/resumen?mes=" + mes);
            foreach (var campo in new[] { "presupuesto", "restante", "porcentajeUsado" })
                Assert.Equal(JsonValueKind.Null, sin.GetProperty(campo).ValueKind);
        }
        var antes = await api.Usuario(Get, "/api/resumen?mes=2026-02");
        Assert.Equal((100m, 100m, 0m), (antes.GetProperty("presupuesto").GetDecimal(),
            antes.GetProperty("restante").GetDecimal(), antes.GetProperty("porcentajeUsado").GetDecimal()));
    }

    [Fact]
    public async Task La_vista_previa_de_una_regla_muestra_los_cambios_sin_escribir_y_respeta_los_manuales()
    {
        await using var api = ApiDePrueba.ConContenedores();
        // 52 cambiarían (tope de 50), uno ya está cambiado a mano y otro no coincide.
        foreach (var lote in Enumerable.Range(1, 52)
            .Select(i => Compra($"p{i}", "PANADERIA LUNA", recibido: $"2026-03-01T12:{i:00}:00Z")).Chunk(50))
            await Ingerir(api, lote);
        await Ingerir(api, Compra("manual", "PANADERIA SOL", recibido: "2026-03-02T12:00:00Z"), Compra("otro", "FERRETERIA"));
        var sol = (await Movimientos(api, "?q=SOL")).Single();
        await api.Usuario(Patch, $"/api/movimientos/{Id(sol)}", new { categoriaId = 5 });
        // Ya está en Comida por la regla inicial: coincide, pero no cambiaría.
        await Ingerir(api, Compra("uber", "UBER EATS"));
        await Movimientos(api);
        var antes = await Foto(api);

        var yaEsta = await api.Usuario(Post, "/api/reglas/vista-previa",
            new { patron = "UBER", tipoCoincidencia = "Contiene", accion = "Categoria", categoriaId = 1 });
        Assert.Equal((0, 0), (yaEsta.GetProperty("total").GetInt32(), yaEsta.GetProperty("cambios").GetArrayLength()));

        var r = await api.Usuario(Post, "/api/reglas/vista-previa",
            new { patron = "panadería", tipoCoincidencia = "Contiene", accion = "Categoria", categoriaId = 1, aplicarAExistentes = true });

        Assert.Equal((52, 1), (r.GetProperty("total").GetInt32(), r.GetProperty("manualesSinTocar").GetInt32()));
        var cambios = r.GetProperty("cambios").EnumerateArray().ToList();
        Assert.Equal(50, cambios.Count);
        var fechas = cambios.Select(c => c.GetProperty("fechaUtc").GetDateTimeOffset()).ToList();
        Assert.Equal(fechas.OrderDescending(), fechas);
        Assert.Equal(new DateTimeOffset(2026, 3, 1, 12, 52, 0, TimeSpan.Zero), fechas[0]);
        Assert.Equal(("Gasto", 10, "Gasto", 1), (Texto(cambios[0], "tipoAntes"), cambios[0].GetProperty("categoriaIdAntes").GetInt32(),
            Texto(cambios[0], "tipoDespues"), cambios[0].GetProperty("categoriaIdDespues").GetInt32()));
        Assert.Equal(JsonValueKind.Null, cambios[0].GetProperty("motivoExclusionDespues").ValueKind);

        var excluir = await api.Usuario(Post, "/api/reglas/vista-previa",
            new { patron = "FERRETERIA", tipoCoincidencia = "Exacto", accion = "Excluir", motivoExclusion = "Pago propio" });
        var cambio = Assert.Single(excluir.GetProperty("cambios").EnumerateArray());
        Assert.Equal(("Excluido", "Pago propio"), (Texto(cambio, "tipoDespues"), Texto(cambio, "motivoExclusionDespues")));
        Assert.Equal(JsonValueKind.Null, cambio.GetProperty("categoriaIdDespues").ValueKind);

        Assert.Equal(antes, await Foto(api));

        await api.Usuario(Post, "/api/reglas/vista-previa",
            new { patron = " ", tipoCoincidencia = "Contiene", accion = "Categoria", categoriaId = 1 }, HttpStatusCode.BadRequest);
        var sinToken = await api.Pedir(Post, "/api/reglas/vista-previa",
            new { patron = "x", tipoCoincidencia = "Contiene", accion = "Excluir" });
        Assert.Equal(HttpStatusCode.Unauthorized, sinToken.StatusCode);
    }

    [Fact]
    public async Task La_vista_previa_coincide_con_lo_que_aplica_la_regla_al_competir_con_las_existentes()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await Ingerir(api, Compra("corta", "UBER EATS"), Compra("larga", "UBER EATS PANAMA"),
            Compra("mas", "UBER EATS PANAMA NORTE"), Compra("exacta", "UBER EATS PANAMA SUR"));
        await api.Usuario(Post, "/api/reglas",
            new { patron = "UBER EATS PANAMA SUR", tipoCoincidencia = "Exacto", accion = "Categoria", categoriaId = 2, aplicarAExistentes = true },
            HttpStatusCode.Created);
        var antes = await Clasificados(api);
        // Gana a "UBER EATS" por más larga y pierde contra la Exacto.
        var regla = new { patron = "UBER EATS PANAMA", tipoCoincidencia = "Contiene", accion = "Categoria", categoriaId = 5, aplicarAExistentes = true };

        var previa = (await api.Usuario(Post, "/api/reglas/vista-previa", regla)).GetProperty("cambios").EnumerateArray()
            .ToDictionary(Id, c => (Texto(c, "tipoDespues"), c.GetProperty("categoriaIdDespues").GetInt32()));
        await api.Usuario(Post, "/api/reglas", regla, HttpStatusCode.Created);

        var aplicados = (await Clasificados(api)).Where(m => m.Value != antes[m.Key]).ToDictionary();
        Assert.Equal(2, aplicados.Count);
        Assert.Equal(aplicados.OrderBy(m => m.Key), previa.OrderBy(m => m.Key));
    }

    private static async Task<Dictionary<int, (string?, int)>> Clasificados(ApiDePrueba api) =>
        (await Movimientos(api)).ToDictionary(Id, m => (Texto(m, "tipo"), m.GetProperty("categoriaId").GetInt32()));

    private static Task<string> Foto(ApiDePrueba api) => api.Base(async db => JsonSerializer.Serialize(new
    {
        Movimientos = await db.Movimientos.AsNoTracking().OrderBy(m => m.Id).ToListAsync(),
        Reglas = await db.Reglas.AsNoTracking().OrderBy(r => r.Id).ToListAsync(),
    }));

    private static async Task<JsonElement> Ingerir(ApiDePrueba api, params object[] lote)
    {
        var r = await api.Pedir(Post, "/api/ingest/bac", lote, clave: ApiDePrueba.Clave);
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return JsonDocument.Parse(await r.Content.ReadAsStringAsync()).RootElement;
    }

    private static async Task<List<JsonElement>> Movimientos(ApiDePrueba api, string consulta = "") =>
        [.. (await api.Usuario(Get, "/api/movimientos" + consulta)).GetProperty("elementos").EnumerateArray()];

    private static int Id(JsonElement e) => e.GetProperty("id").GetInt32();

    private static string? Texto(JsonElement e, string nombre) => e.GetProperty(nombre).GetString();

    private static async Task<int> EnBufer(ApiDePrueba api) =>
        (await api.Servicios.GetRequiredService<Bufer>().LeerAsync(default)).Count;

    [Fact]
    public async Task La_ingesta_no_abre_ninguna_conexion_a_SQL()
    {
        using var trampa = new SqlTrampa();
        await using var api = ApiDePrueba.ConContenedores(trampa.Cadena);

        await Ingerir(api, Compra("m1"), Compra("m2", monto: -1));
        var noLeidos = await api.Pedir(Post, "/api/ingest/no-leidos",
            new[] { new { id = "m3", fecha = "2026-03-16T15:00:00Z", asunto = "Aviso de ejemplo" } }, clave: ApiDePrueba.Clave);
        await api.Pedir(Get, "/api/health");
        await api.Pedir(Get, "/api/me", token: ApiDePrueba.Token());

        Assert.Equal(HttpStatusCode.OK, noLeidos.StatusCode);
        Assert.Equal(3, await EnBufer(api));
        Assert.Equal(0, trampa.Conexiones);

        // Control: la trampa sí ve las conexiones de una ruta de usuario.
        using var limite = new CancellationTokenSource(TimeSpan.FromSeconds(3));
        try { await api.Pedir(Get, "/api/resumen", token: ApiDePrueba.Token(), ct: limite.Token); }
        catch (OperationCanceledException) { }
        Assert.True(trampa.Conexiones > 0);
    }

    [Fact]
    public async Task El_temporizador_con_el_bufer_vacio_no_despierta_la_base()
    {
        using var trampa = new SqlTrampa();
        await using var api = ApiDePrueba.ConContenedores(trampa.Cadena);
        await api.Servicios.GetRequiredService<Traslado>().DiarioAsync(default);
        Assert.Equal(0, trampa.Conexiones);
    }

    [Fact]
    public async Task El_temporizador_traslada_y_vacia_el_bufer()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await Ingerir(api, Compra("m1"));

        await api.Servicios.GetRequiredService<Traslado>().DiarioAsync(default);

        Assert.Equal(0, await EnBufer(api));
        var m = await api.Base(db => db.Movimientos.SingleAsync());
        Assert.Equal((8.40m, TimeSpan.Zero, "2026-03-10 19:20:12"),
            (m.Monto, m.FechaUtc.Offset, m.FechaUtc.ToString("yyyy-MM-dd HH:mm:ss")));
    }

    [Fact]
    public async Task Un_lote_con_invalidos_guarda_los_validos_y_no_pierde_los_demas()
    {
        await using var api = ApiDePrueba.ConContenedores();
        var sinEstado = Compra("sin-estado");
        sinEstado.Remove("status");

        var r = await Ingerir(api,
            Compra("ok", "UBER * PENDING", 4.10m),
            sinEstado,
            Compra("tres-decimales", monto: 1.005m),
            Compra("fecha-mala", recibido: "ayer"),
            "no es un objeto");

        Assert.Equal(1, r.GetProperty("recibidos").GetInt32());
        Assert.Equal(["sin-estado", "tres-decimales", "fecha-mala", null],
            r.GetProperty("rechazados").EnumerateArray().Select(x => Texto(x, "messageId")));

        var m = Assert.Single(await Movimientos(api));
        Assert.Equal(("Gasto", 3, true), (Texto(m, "tipo"), m.GetProperty("categoriaId").GetInt32(), m.GetProperty("porRevisar").GetBoolean()));
        var avisos = (await api.Usuario(Get, "/api/avisos")).EnumerateArray().ToList();
        Assert.Equal(4, avisos.Count);
        Assert.All(avisos, a => Assert.Equal("Rechazado", Texto(a, "motivo")));
        Assert.DoesNotContain(avisos, a => Texto(a, "asunto")!.Contains("TIENDA"));
    }

    [Fact]
    public async Task Un_texto_con_UTF16_roto_no_tumba_el_lote()
    {
        await using var api = ApiDePrueba.ConContenedores();
        var lote = """
            [{"messageId":"roto","receivedAt":"2026-03-10T19:20:12Z","merchant":"\ud800","amount":1,"currency":"USD","status":"Aprobada"},
             {"messageId":"bueno","receivedAt":"2026-03-10T19:20:12Z","merchant":"TIENDA EJEMPLO","amount":1,"currency":"USD","status":"Aprobada"}]
            """;

        var r = await api.Pedir(Post, "/api/ingest/bac", lote, clave: ApiDePrueba.Clave);

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("bueno", (await api.Base(async db =>
        {
            await api.Usuario(Get, "/api/movimientos");
            return await db.Movimientos.SingleAsync();
        })).IdExterno);
    }

    private sealed class Reloj : TimeProvider
    {
        public TimeSpan Adelanto { get; set; }
        public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + Adelanto;
    }

    [Fact]
    public async Task Una_entrada_corrupta_se_conserva_sin_frenar_y_al_vencer_deja_un_aviso()
    {
        var reloj = new Reloj();
        await using var api = ApiDePrueba.ConContenedores(cambios: s => s.AddSingleton<TimeProvider>(reloj));
        await Ingerir(api, Compra("bueno")); // crea la tabla
        var tabla = api.Servicios.GetRequiredService<TableClient>();
        string[] corruptas = ["no es JSON", """{"messageId":"a-medias"}""", """{"messageId":"nulos","merchant":null}"""];
        for (var i = 0; i < corruptas.Length; i++)
            await tabla.AddEntityAsync(new TableEntity(Bufer.Movimientos, "0" + i) { ["Datos"] = corruptas[i] });
        await tabla.AddEntityAsync(new TableEntity(Bufer.Movimientos, "09") { ["Datos"] = 5 });

        Assert.Single(await Movimientos(api));
        Assert.Equal(4, await EnBufer(api));
        Assert.Equal(0, (await api.Usuario(Get, "/api/avisos")).GetArrayLength());

        reloj.Adelanto = Traslado.Retencion - TimeSpan.FromHours(1);
        await api.Usuario(Get, "/api/movimientos");
        Assert.Equal(4, await EnBufer(api));

        reloj.Adelanto = Traslado.Retencion + TimeSpan.FromHours(1);
        var avisos = (await api.Usuario(Get, "/api/avisos")).EnumerateArray().ToList();
        Assert.Equal(0, await EnBufer(api));
        Assert.Equal(4, avisos.Count);
        var ids = await api.Base(db => db.AvisosNoLeidos.Select(a => a.IdExterno).ToListAsync());
        Assert.Contains("a-medias", ids);
        Assert.Contains("nulos", ids);
        Assert.Equal(2, ids.Count(id => id.StartsWith("sin-id-")));
    }

    [Fact]
    public async Task Una_caida_del_bufer_no_tumba_la_peticion_de_usuario()
    {
        var sinNadie = new TableClient(
            new Uri("http://127.0.0.1:1/cuenta"), "bufer",
            new TableSharedKeyCredential("cuenta", Convert.ToBase64String(new byte[32])),
            new TableClientOptions { Retry = { MaxRetries = 1 } });
        await using var api = ApiDePrueba.ConContenedores(cambios: s => s.AddSingleton(sinNadie));

        Assert.Equal(10, (await api.Usuario(Get, "/api/categorias")).GetArrayLength());
        Assert.Contains(api.Logs, l => l.StartsWith("Búfer no disponible"));
    }

    private sealed class CredencialQueFalla : TokenCredential
    {
        public override AccessToken GetToken(TokenRequestContext requestContext, CancellationToken cancellationToken) =>
            throw new AuthenticationFailedException("La credencial administrada no está disponible.");

        public override ValueTask<AccessToken> GetTokenAsync(TokenRequestContext requestContext, CancellationToken cancellationToken) =>
            ValueTask.FromException<AccessToken>(new AuthenticationFailedException("La credencial administrada no está disponible."));
    }

    [Fact]
    public async Task Un_fallo_de_la_credencial_del_bufer_no_tumba_la_peticion_de_usuario()
    {
        var sinCredencial = new TableClient(
            new Uri("https://cuenta.table.core.windows.net"), "bufer", new CredencialQueFalla(),
            new TableClientOptions { Retry = { MaxRetries = 0 } });
        await using var api = ApiDePrueba.ConContenedores(cambios: s => s.AddSingleton(sinCredencial));

        Assert.Equal(10, (await api.Usuario(Get, "/api/categorias")).GetArrayLength());
        Assert.Contains(api.Logs, l => l.StartsWith("Búfer no disponible"));
    }

    [Fact]
    public async Task Un_texto_JSON_roto_en_cualquier_cuerpo_es_un_400()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await Ingerir(api, Compra("m1"));
        var id = Id(Assert.Single(await Movimientos(api)));
        const string Roto = "\"\\ud800\"";
        (HttpMethod, string, string)[] casos =
        [
            (Patch, $"/api/movimientos/{id}", $$"""{"nota":{{Roto}}}"""),
            (Patch, $"/api/movimientos/{id}", $$"""{"comercio":{{Roto}}}"""),
            (Patch, $"/api/movimientos/{id}", $$"""{"tipo":{{Roto}}}"""),
            (Post, "/api/movimientos", $$"""{"fechaUtc":"2026-03-05T12:00:00Z","monto":1,"comercio":{{Roto}}}"""),
            (Post, "/api/movimientos", $$"""{"fechaUtc":{{Roto}},"monto":1,"comercio":"x"}"""),
            (Patch, "/api/movimientos", $$"""{"ids":[{{id}}],"tipo":{{Roto}}}"""),
            (Post, "/api/categorias", $$"""{"nombre":{{Roto}},"icono":"paw"}"""),
            (Put, "/api/categorias", $$"""{"id":1,"nombre":"x","icono":{{Roto}}}"""),
            (Put, "/api/presupuestos", $$"""{"montoMensual":1,"vigenteDesde":{{Roto}}}"""),
            (Post, "/api/reglas", $$"""{"patron":{{Roto}},"tipoCoincidencia":"Exacto","accion":"Excluir"}"""),
            (Post, "/api/reglas", $$"""{"patron":"x","tipoCoincidencia":"Exacto","accion":"Excluir","motivoExclusion":{{Roto}}}"""),
        ];
        foreach (var (metodo, ruta, cuerpo) in casos)
        {
            var r = await api.Pedir(metodo, ruta, cuerpo, ApiDePrueba.Token());
            Assert.True(r.StatusCode == HttpStatusCode.BadRequest, $"{metodo} {ruta} {cuerpo}: {(int)r.StatusCode}");
        }
    }

    [Fact]
    public async Task Los_duplicados_se_descartan_al_trasladar_tambien_con_peticiones_a_la_vez()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await api.Usuario(Get, "/api/categorias"); // deja la base migrada
        var lote = Enumerable.Range(1, 20).Select(i => (object)Compra("m" + i)).ToArray();
        await Ingerir(api, lote);
        await Ingerir(api, lote);

        // Dos instancias: cada una con su propio turno sobre el mismo búfer.
        var otra = ActivatorUtilities.CreateInstance<Traslado>(api.Servicios);
        await Task.WhenAll(
            api.Usuario(Get, "/api/resumen"), api.Usuario(Get, "/api/movimientos"), otra.AntesDeUsarLaBaseAsync(default));
        await Ingerir(api, lote); // reenvío después del traslado

        Assert.Equal(20, (await api.Usuario(Get, "/api/movimientos")).GetProperty("total").GetInt32());
        Assert.Equal(0, await EnBufer(api));
    }

    [Fact]
    public async Task Datos_iniciales_y_resumen_del_mes_en_hora_de_Panama()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await Ingerir(api,
            Compra("marzo", monto: 80m, recibido: "2026-04-01T04:59:59Z"), // 31 de marzo en Panamá
            Compra("abril", recibido: "2026-04-01T05:00:00Z"),
            Compra("saldo", "CC BANCO GENERAL 4%", 500m),
            Compra("euro", monto: 15m, moneda: "EUR"));
        await api.Usuario(Put, "/api/presupuestos", new { categoriaId = (int?)null, montoMensual = 100m, vigenteDesde = "2026-01" });
        await api.Usuario(Put, "/api/presupuestos", new { categoriaId = 10, montoMensual = 80m, vigenteDesde = "2026-03" });

        var categorias = await api.Usuario(Get, "/api/categorias");
        Assert.Equal(Enumerable.Range(1, 10), categorias.EnumerateArray().Select(Id));
        Assert.Equal(DatosIniciales.Reglas.Count, (await api.Usuario(Get, "/api/reglas")).GetArrayLength());

        var r = await api.Usuario(Get, "/api/resumen?mes=2026-03");
        Assert.Equal((80m, 20m, 80m, 1), (r.GetProperty("gastado").GetDecimal(), r.GetProperty("restante").GetDecimal(),
            r.GetProperty("porcentajeUsado").GetDecimal(), r.GetProperty("porRevisar").GetInt32()));
        Assert.Equal("""[{"nivel":80,"categoriaId":null},{"nivel":100,"categoriaId":10}]""", r.GetProperty("alertas").GetRawText());
        Assert.Equal("Sin categoría", Texto(r.GetProperty("categorias")[0], "nombre"));

        var futuro = await api.Usuario(Get, "/api/resumen?mes=2099-01");
        Assert.Equal(JsonValueKind.Null, futuro.GetProperty("promedioDiario").ValueKind);
        Assert.Equal(JsonValueKind.Null, futuro.GetProperty("proyeccion").ValueKind);
        await api.Usuario(Get, "/api/resumen?mes=marzo", espera: HttpStatusCode.BadRequest);
        Assert.Equal(3, (await Movimientos(api, "?mes=2026-03")).Count);
        Assert.Single(await Movimientos(api, "?mes=2026-03&tipo=Gasto&categoriaId=10&q=tienda"));
    }

    [Fact]
    public async Task Filtra_por_revisar_y_lo_combina_con_los_demas_filtros()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await Ingerir(api,
            Compra("pendiente-marzo", "UBER * PENDING", 4.10m, recibido: "2026-03-10T19:20:12Z"),
            Compra("normal-marzo", "TIENDA EJEMPLO", 8.40m, recibido: "2026-03-11T19:20:12Z"),
            Compra("pendiente-euro", "TIENDA EURO PENDING", 15m, moneda: "EUR", recibido: "2026-03-12T15:00:00Z"),
            Compra("pendiente-abril", "COMERCIO * PENDING", 2m, recibido: "2026-04-02T15:00:00Z"),
            Compra("normal-abril", "PANADERIA EJEMPLO", 3m, recibido: "2026-04-03T15:00:00Z"));

        // Ausente: no filtra.
        Assert.Equal(5, (await Movimientos(api)).Count);

        var revisar = await Movimientos(api, "?porRevisar=true");
        Assert.Equal(["COMERCIO * PENDING", "TIENDA EURO PENDING", "UBER * PENDING"],
            revisar.Select(m => Texto(m, "comercio")).Order());
        Assert.All(revisar, m => Assert.True(m.GetProperty("porRevisar").GetBoolean()));

        var confirmados = await Movimientos(api, "?porRevisar=false");
        Assert.Equal(["PANADERIA EJEMPLO", "TIENDA EJEMPLO"], confirmados.Select(m => Texto(m, "comercio")).Order());
        Assert.All(confirmados, m => Assert.False(m.GetProperty("porRevisar").GetBoolean()));

        // Combinado con mes, tipo, categoriaId y q.
        Assert.Equal(["TIENDA EURO PENDING", "UBER * PENDING"],
            (await Movimientos(api, "?mes=2026-03&porRevisar=true")).Select(m => Texto(m, "comercio")).Order());
        Assert.Equal(["TIENDA EJEMPLO"],
            (await Movimientos(api, "?mes=2026-03&porRevisar=false")).Select(m => Texto(m, "comercio")));
        Assert.Equal(["UBER * PENDING"],
            (await Movimientos(api, "?porRevisar=true&tipo=Gasto&categoriaId=3&q=uber")).Select(m => Texto(m, "comercio")));
        Assert.Equal(["TIENDA EURO PENDING"],
            (await Movimientos(api, "?porRevisar=true&tipo=Excluido")).Select(m => Texto(m, "comercio")));

        // Combinado con la paginación: el total cuenta solo los filtrados.
        var pagina = await api.Usuario(Get, "/api/movimientos?porRevisar=true&tamano=2&pagina=2");
        Assert.Equal((3, 1), (pagina.GetProperty("total").GetInt32(), pagina.GetProperty("elementos").GetArrayLength()));
        Assert.Equal("UBER * PENDING", Texto(Assert.Single(pagina.GetProperty("elementos").EnumerateArray()), "comercio"));

        // Cualquier otro valor es un 400 con problem+json.
        foreach (var invalido in new[] { "1", "si", "True", "false%20" })
        {
            var r = await api.Pedir(Get, $"/api/movimientos?porRevisar={invalido}", token: ApiDePrueba.Token());
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal("application/problem+json", r.Content.Headers.ContentType!.MediaType);
        }
    }

    [Fact]
    public async Task Solo_se_borran_y_reescriben_los_manuales()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await Ingerir(api, Compra("m1"));
        var automatico = Id(Assert.Single(await Movimientos(api)));
        var nuevo = new { fechaUtc = "2026-03-05T12:00:00-05:00", monto = 12m, comercio = "Frutas en la esquina", nota = "nota" };
        var manual = await api.Usuario(Post, "/api/movimientos", nuevo, HttpStatusCode.Created);
        await api.Usuario(Post, "/api/movimientos", nuevo, HttpStatusCode.Created); // dos manuales no chocan
        Assert.Equal(("manual", 10, "2026-03-05T17:00:00+00:00"),
            (Texto(manual, "fuente"), manual.GetProperty("categoriaId").GetInt32(), Texto(manual, "fechaUtc")));

        var editado = await api.Usuario(Patch, $"/api/movimientos/{Id(manual)}", new { monto = 13.5m, comercio = "MCDONALDS" });
        Assert.Equal((13.5m, 1, "nota"),
            (editado.GetProperty("monto").GetDecimal(), editado.GetProperty("categoriaId").GetInt32(), Texto(editado, "nota")));
        Assert.Null(Texto(await api.Usuario(Patch, $"/api/movimientos/{Id(manual)}", """{"nota":null}"""), "nota"));

        await api.Usuario(Patch, $"/api/movimientos/{automatico}", new { monto = 1m }, HttpStatusCode.Conflict);
        await api.Usuario(Delete, $"/api/movimientos/{automatico}", espera: HttpStatusCode.Conflict);
        await api.Usuario(Delete, $"/api/movimientos/{Id(manual)}", espera: HttpStatusCode.NoContent);
        await api.Usuario(Delete, $"/api/movimientos/{Id(manual)}", espera: HttpStatusCode.NotFound);
        await api.Usuario(Post, "/api/movimientos", new { fechaUtc = "2026-03-05T12:00:00Z", monto = 0m, comercio = "x" }, HttpStatusCode.BadRequest);
        Assert.Equal(2, (await Movimientos(api)).Count);
    }

    [Fact]
    public async Task La_edicion_en_lote_es_todo_o_nada()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await Ingerir(api, Compra("m1"), Compra("m2", "UBER * PENDING"), Compra("m3", moneda: "EUR"));
        var movimientos = await Movimientos(api);
        var dolares = movimientos.Where(m => Texto(m, "moneda") == "USD").Select(Id).ToArray();

        await api.Usuario(Patch, "/api/movimientos", new { ids = dolares.Append(9999), categoriaId = 2 }, HttpStatusCode.NotFound);
        await api.Usuario(Patch, "/api/movimientos", new { ids = movimientos.Select(Id), tipo = "Gasto" }, HttpStatusCode.Conflict);
        Assert.DoesNotContain(await Movimientos(api), m => m.GetProperty("clasificacionManual").GetBoolean());

        await api.Usuario(Patch, "/api/movimientos", new { ids = dolares, tipo = "Excluido" }, HttpStatusCode.NoContent);
        var excluidos = await Movimientos(api, "?tipo=Excluido");
        Assert.Equal(3, excluidos.Count);
        Assert.All(excluidos.Where(m => Texto(m, "moneda") == "USD"), m => Assert.Equal(
            ("Excluido a mano", true, false),
            (Texto(m, "motivoExclusion"), m.GetProperty("clasificacionManual").GetBoolean(), m.GetProperty("porRevisar").GetBoolean())));

        await api.Usuario(Patch, "/api/movimientos", new { ids = dolares, categoriaId = 2, tipo = "Gasto" }, HttpStatusCode.NoContent);
        Assert.All(await Movimientos(api, "?tipo=Gasto"), m =>
            Assert.Equal((2, null), (m.GetProperty("categoriaId").GetInt32(), Texto(m, "motivoExclusion"))));
    }

    [Fact]
    public async Task Las_reglas_respetan_lo_cambiado_a_mano_y_no_se_repiten()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await Ingerir(api, Compra("m1", "Panadería  Ejemplo"), Compra("m2", "PANADERIA EJEMPLO"), Compra("m3", "PANADERIA EJEMPLO"));
        var ids = (await Movimientos(api)).Select(Id).Order().ToArray();

        // "Aplicar a este comercio" crea la regla Exacto y luego la actualiza.
        await api.Usuario(Patch, $"/api/movimientos/{ids[0]}", new { categoriaId = 2, aplicarAlComercio = true });
        await api.Usuario(Patch, $"/api/movimientos/{ids[0]}", new { categoriaId = 5, aplicarAlComercio = true });
        var exacta = Assert.Single((await api.Usuario(Get, "/api/reglas")).EnumerateArray(), r => Texto(r, "tipoCoincidencia") == "Exacto");
        Assert.Equal(("PANADERIA EJEMPLO", 5), (Texto(exacta, "patron"), exacta.GetProperty("categoriaId").GetInt32()));
        await api.Usuario(Delete, $"/api/reglas/{Id(exacta)}", espera: HttpStatusCode.NoContent);

        var regla = new { patron = "panadería", tipoCoincidencia = "Contiene", accion = "Categoria", categoriaId = 1, aplicarAExistentes = true };
        await api.Usuario(Post, "/api/reglas", regla, HttpStatusCode.Created);
        await api.Usuario(Post, "/api/reglas", regla, HttpStatusCode.Conflict);

        var categorias = (await Movimientos(api)).ToDictionary(Id, m => m.GetProperty("categoriaId").GetInt32());
        Assert.Equal((5, 1, 1), (categorias[ids[0]], categorias[ids[1]], categorias[ids[2]]));
    }

    [Fact]
    public async Task Presupuestos_categorias_y_avisos()
    {
        await using var api = ApiDePrueba.ConContenedores();
        var global = new { categoriaId = (int?)null, montoMensual = 100m, vigenteDesde = "2026-01" };
        await api.Usuario(Put, "/api/presupuestos", global, HttpStatusCode.NoContent);
        await api.Usuario(Put, "/api/presupuestos", global with { montoMensual = 200m }, HttpStatusCode.NoContent);
        var vigente = Assert.Single((await api.Usuario(Get, "/api/presupuestos?mes=2026-03")).EnumerateArray());
        Assert.Equal((200m, "2026-01"), (vigente.GetProperty("montoMensual").GetDecimal(), Texto(vigente, "vigenteDesde")));
        // El índice único cubre también el global (CategoriaId null).
        await Assert.ThrowsAsync<DbUpdateException>(() => api.Base(db =>
        {
            db.Presupuestos.Add(new FilaPresupuesto { VigenteDesde = new DateOnly(2026, 1, 1) });
            return db.SaveChangesAsync();
        }));

        var nueva = await api.Usuario(Post, "/api/categorias", new { nombre = "Mascotas", icono = "paw", orden = 11 }, HttpStatusCode.Created);
        await api.Usuario(Put, "/api/categorias", new { id = Id(nueva), nombre = "Animales", icono = "paw", orden = 2, activa = true });
        await api.Usuario(Delete, $"/api/categorias/{Id(nueva)}", espera: HttpStatusCode.NoContent);
        await api.Usuario(Delete, "/api/categorias/10", espera: HttpStatusCode.Conflict);
        var guardada = (await api.Usuario(Get, "/api/categorias")).EnumerateArray().Single(c => Id(c) == Id(nueva));
        Assert.Equal(("Animales", false), (Texto(guardada, "nombre"), guardada.GetProperty("activa").GetBoolean()));

        var aviso = new[] { new { id = "a1", fecha = "2026-03-16T15:00:00Z", asunto = "Aviso de ejemplo" } };
        await api.Pedir(Post, "/api/ingest/no-leidos", aviso, clave: ApiDePrueba.Clave);
        await api.Pedir(Post, "/api/ingest/no-leidos", aviso, clave: ApiDePrueba.Clave);
        var guardado = Assert.Single((await api.Usuario(Get, "/api/avisos")).EnumerateArray());
        Assert.Equal("FormatoDesconocido", Texto(guardado, "motivo"));
        await api.Usuario(Post, $"/api/avisos/{Id(guardado)}/resolver", espera: HttpStatusCode.NoContent);
        Assert.Equal(0, (await api.Usuario(Get, "/api/resumen")).GetProperty("avisosNoLeidos").GetInt32());
    }

    [Fact]
    public async Task Exporta_todo_en_CSV_y_JSON()
    {
        await using var api = ApiDePrueba.ConContenedores();
        await Ingerir(api, Compra("m1", "=FORMULA, \"EJEMPLO\""));

        var csv = await (await api.Pedir(Get, "/api/exportar?formato=csv", token: ApiDePrueba.Token())).Content.ReadAsStringAsync();
        Assert.Contains("\"'=FORMULA, \"\"EJEMPLO\"\"\",8.40,USD,Gasto", csv);

        var json = await api.Usuario(Get, "/api/exportar?formato=json");
        Assert.Equal(1, json.GetProperty("movimientos").GetArrayLength());
        Assert.Equal(10, json.GetProperty("categorias").GetArrayLength());
        await api.Usuario(Get, "/api/exportar?formato=xml", espera: HttpStatusCode.BadRequest);
    }
}
