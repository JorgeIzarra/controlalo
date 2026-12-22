using Controlalo.Api.Datos;
using Controlalo.Api.Web;
using Controlalo.Core;
using Microsoft.AspNetCore.Http;
using Microsoft.Azure.Functions.Worker;
using Microsoft.EntityFrameworkCore;

namespace Controlalo.Api.Funciones;

public record DatosCategoria(int? Id, string? Nombre, string? Icono, int? Orden, bool? Activa);

public record DatosPresupuesto(int? CategoriaId, decimal? MontoMensual, string? VigenteDesde);

public record DatosRegla(
    string? Patron, TipoCoincidencia? TipoCoincidencia, AccionRegla? Accion, int? CategoriaId,
    string? MotivoExclusion, bool? AplicarAExistentes);

public class FuncionesCategorias(ControlaloDb db)
{
    [Function("ListarCategorias")]
    public async Task Listar([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "categorias")] HttpRequest req) =>
        await req.Responder(await db.Categorias.AsNoTracking()
            .OrderBy(c => c.Orden).ThenBy(c => c.Id).ToListAsync(req.HttpContext.RequestAborted));

    [Function("CrearCategoria")]
    public async Task Crear([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "categorias")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var datos = await req.Leer<DatosCategoria>();
        var categoria = new FilaCategoria
        {
            Nombre = Texto(datos.Nombre, "nombre"),
            Icono = Texto(datos.Icono, "icono"),
            Orden = datos.Orden ?? await db.Categorias.MaxAsync(c => c.Orden, ct) + 1,
            Activa = true,
        };
        db.Categorias.Add(categoria);
        await db.SaveChangesAsync(ct);
        await req.Responder(categoria, 201);
    }

    [Function("EditarCategoria")]
    public async Task Editar([HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "categorias")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var datos = await req.Leer<DatosCategoria>();
        var categoria = await Buscar(datos.Id ?? throw new Fallo(400, "Falta el id."), ct);
        categoria.Nombre = Texto(datos.Nombre, "nombre");
        categoria.Icono = Texto(datos.Icono, "icono");
        categoria.Orden = datos.Orden ?? categoria.Orden;
        Activar(categoria, datos.Activa ?? categoria.Activa);
        await db.SaveChangesAsync(ct);
        await req.Responder(categoria);
    }

    [Function("BorrarCategoria")]
    public async Task Borrar(
        [HttpTrigger(AuthorizationLevel.Anonymous, "delete", Route = "categorias/{id:int}")] HttpRequest req, int id)
    {
        var ct = req.HttpContext.RequestAborted;
        Activar(await Buscar(id, ct), false);
        await db.SaveChangesAsync(ct);
        await req.SinContenido();
    }

    private async Task<FilaCategoria> Buscar(int id, CancellationToken ct) =>
        await db.Categorias.FindAsync([id], ct) ?? throw new Fallo(404, "No existe la categoría.");

    private static void Activar(FilaCategoria categoria, bool activa)
    {
        if (!activa && categoria.Id == DatosIniciales.SinCategoriaId)
            throw new Fallo(409, "La categoría \"Sin categoría\" no se puede desactivar.");
        categoria.Activa = activa;
    }

    private static string Texto(string? valor, string campo) =>
        valor?.Trim() is { Length: > 0 and <= 50 } t ? t : throw new Fallo(400, $"El {campo} debe tener entre 1 y 50 caracteres.");
}

public class FuncionesPresupuestos(ControlaloDb db)
{
    [Function("ListarPresupuestos")]
    public async Task Listar([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "presupuestos")] HttpRequest req)
    {
        var mes = req.Query["mes"].ToString() is { Length: > 0 } texto
            ? Http.Mes(texto)
            : MesPanama.De(DateTimeOffset.UtcNow);
        var registros = await db.Presupuestos.AsNoTracking().ToListAsync(req.HttpContext.RequestAborted);
        await req.Responder(Inicio
            .RegistrosVigentes(registros.Select(p => new Presupuesto(p.CategoriaId, p.MontoMensual, p.VigenteDesde)), mes)
            .OrderBy(p => p.CategoriaId)
            .Select(p => new { p.CategoriaId, p.MontoMensual, VigenteDesde = p.VigenteDesde.ToString("yyyy-MM") }));
    }

    [Function("GuardarPresupuesto")]
    public async Task Guardar([HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "presupuestos")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var datos = await req.Leer<DatosPresupuesto>();
        var mes = Http.Mes(datos.VigenteDesde);
        if (datos.MontoMensual is { } monto && !Montos.Valido(monto, admiteCero: true))
            throw new Fallo(400, "El monto no es válido.");
        if (datos.CategoriaId is { } id && !await db.Categorias.AnyAsync(c => c.Id == id, ct))
            throw new Fallo(400, "La categoría no existe.");

        var registro = await db.Presupuestos.SingleOrDefaultAsync(
            p => p.CategoriaId == datos.CategoriaId && p.VigenteDesde == mes, ct);
        if (registro is null)
            db.Presupuestos.Add(registro = new FilaPresupuesto { CategoriaId = datos.CategoriaId, VigenteDesde = mes });
        registro.MontoMensual = datos.MontoMensual;
        await db.SaveChangesAsync(ct);
        await req.SinContenido();
    }
}

public class FuncionesReglas(ControlaloDb db)
{
    [Function("ListarReglas")]
    public async Task Listar([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "reglas")] HttpRequest req) =>
        await req.Responder(await db.Reglas.AsNoTracking().OrderBy(r => r.Id).ToListAsync(req.HttpContext.RequestAborted));

    [Function("CrearRegla")]
    public async Task Crear([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "reglas")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var (regla, aplicar) = await LeerRegla(req, ct);
        if (aplicar) await AplicarAExistentes(regla, ct);
        db.Reglas.Add(regla);
        await db.SaveChangesAsync(ct); // la regla y sus cambios, juntos
        await req.Responder(regla, 201);
    }

    /// <summary>Lo que cambiaría al crear la regla y aplicarla a los existentes; no guarda nada.</summary>
    [Function("VistaPreviaRegla")]
    public async Task VistaPrevia(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "reglas/vista-previa")] HttpRequest req)
    {
        var ct = req.HttpContext.RequestAborted;
        var (regla, _) = await LeerRegla(req, ct);
        var cambios = (await Efecto(regla, ct))
            .Where(e => e.Despues != new Clasificacion(e.Fila.Tipo, e.Fila.MotivoExclusion, e.Fila.CategoriaId, e.Fila.PorRevisar))
            .OrderByDescending(e => e.Fila.FechaUtc).ThenByDescending(e => e.Fila.Id)
            .ToList();
        await req.Responder(new
        {
            total = cambios.Count,
            manualesSinTocar = await Coincidentes(regla).CountAsync(m => m.ClasificacionManual, ct),
            cambios = cambios.Take(50).Select(e => new
            {
                e.Fila.Id,
                e.Fila.FechaUtc,
                e.Fila.Comercio,
                e.Fila.Monto,
                tipoAntes = e.Fila.Tipo,
                categoriaIdAntes = e.Fila.CategoriaId,
                tipoDespues = e.Despues.Tipo,
                categoriaIdDespues = e.Despues.CategoriaId,
                motivoExclusionDespues = e.Despues.MotivoExclusion,
            }),
        });
    }

    private async Task<(FilaRegla Regla, bool AplicarAExistentes)> LeerRegla(HttpRequest req, CancellationToken ct)
    {
        var datos = await req.Leer<DatosRegla>();
        var patron = Comercios.Normalizar(datos.Patron ?? "");
        if (patron.Length is 0 or > 200) throw new Fallo(400, "El patrón debe tener entre 1 y 200 caracteres.");
        if (datos.TipoCoincidencia is not { } coincidencia || !Enum.IsDefined(coincidencia)
            || datos.Accion is not { } accion || !Enum.IsDefined(accion))
            throw new Fallo(400, "Indica el tipo de coincidencia y la acción.");

        var regla = new FilaRegla { Patron = patron, TipoCoincidencia = coincidencia, Accion = accion, CreadoUtc = DateTimeOffset.UtcNow };
        if (accion == AccionRegla.Categoria)
        {
            if (!await db.Categorias.AnyAsync(c => c.Id == datos.CategoriaId && c.Activa, ct))
                throw new Fallo(400, "La categoría no existe o está desactivada.");
            regla.CategoriaId = datos.CategoriaId;
        }
        else
        {
            regla.MotivoExclusion = datos.MotivoExclusion?.Trim() is { Length: > 0 } m ? m : "Excluido por regla";
            if (regla.MotivoExclusion.Length > 100) throw new Fallo(400, "El motivo admite como máximo 100 caracteres.");
        }

        return (regla, datos.AplicarAExistentes == true);
    }

    [Function("BorrarRegla")]
    public async Task Borrar(
        [HttpTrigger(AuthorizationLevel.Anonymous, "delete", Route = "reglas/{id:int}")] HttpRequest req, int id)
    {
        var ct = req.HttpContext.RequestAborted;
        db.Reglas.Remove(await db.Reglas.FindAsync([id], ct) ?? throw new Fallo(404, "No existe la regla."));
        await db.SaveChangesAsync(ct);
        await req.SinContenido();
    }

    private IQueryable<FilaMovimiento> Coincidentes(FilaRegla regla) =>
        regla.TipoCoincidencia == TipoCoincidencia.Exacto
            ? db.Movimientos.Where(m => m.ComercioNormalizado == regla.Patron)
            : db.Movimientos.Where(m => m.ComercioNormalizado.Contains(regla.Patron));

    /// <summary>Solo lo que coincide con la regla nueva y no se cambió a mano; decide Core con todas las reglas.</summary>
    private async Task<List<(FilaMovimiento Fila, Clasificacion Despues)>> Efecto(FilaRegla nueva, CancellationToken ct)
    {
        var reglas = (await db.Reglas.AsNoTracking().ToListAsync(ct)).Append(nueva).Select(r => r.ARegla()).ToList();
        var filas = await Coincidentes(nueva).Where(m => !m.ClasificacionManual).ToListAsync(ct);
        return filas.Select(m => (m, Clasificador.Clasificar(m.Comercio, m.Moneda, m.EstadoBanco, reglas))).ToList();
    }

    private async Task AplicarAExistentes(FilaRegla nueva, CancellationToken ct)
    {
        foreach (var (m, c) in await Efecto(nueva, ct))
        {
            (m.Tipo, m.MotivoExclusion, m.CategoriaId, m.PorRevisar) = (c.Tipo, c.MotivoExclusion, c.CategoriaId, c.PorRevisar);
            m.ActualizadoUtc = DateTimeOffset.UtcNow;
        }
    }
}

public class FuncionesAvisos(ControlaloDb db)
{
    [Function("ListarAvisos")]
    public async Task Listar([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "avisos")] HttpRequest req) =>
        await req.Responder(await db.AvisosNoLeidos.AsNoTracking()
            .OrderBy(a => a.Resuelto).ThenByDescending(a => a.FechaUtc).ToListAsync(req.HttpContext.RequestAborted));

    [Function("ResolverAviso")]
    public async Task Resolver(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "avisos/{id:int}/resolver")] HttpRequest req, int id)
    {
        var ct = req.HttpContext.RequestAborted;
        var aviso = await db.AvisosNoLeidos.FindAsync([id], ct) ?? throw new Fallo(404, "No existe el aviso.");
        aviso.Resuelto = true;
        await db.SaveChangesAsync(ct);
        await req.SinContenido();
    }
}
