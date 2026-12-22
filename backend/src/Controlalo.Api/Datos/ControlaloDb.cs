using Controlalo.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Controlalo.Api.Datos;

public class ControlaloDb(DbContextOptions<ControlaloDb> opciones) : DbContext(opciones)
{
    public DbSet<FilaMovimiento> Movimientos => Set<FilaMovimiento>();
    public DbSet<FilaCategoria> Categorias => Set<FilaCategoria>();
    public DbSet<FilaRegla> Reglas => Set<FilaRegla>();
    public DbSet<FilaPresupuesto> Presupuestos => Set<FilaPresupuesto>();
    public DbSet<FilaAviso> AvisosNoLeidos => Set<FilaAviso>();

    protected override void ConfigureConventions(ModelConfigurationBuilder c)
    {
        c.Properties<decimal>().HavePrecision(12, 2);
        c.Properties<TipoMovimiento>().HaveConversion<string>().HaveMaxLength(10);
        c.Properties<TipoCoincidencia>().HaveConversion<string>().HaveMaxLength(10);
        c.Properties<AccionRegla>().HaveConversion<string>().HaveMaxLength(10);
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<FilaMovimiento>(e =>
        {
            e.Property(m => m.Fuente).HasMaxLength(10);
            e.Property(m => m.IdExterno).HasMaxLength(128);
            e.Property(m => m.Comercio).HasMaxLength(200);
            e.Property(m => m.ComercioNormalizado).HasMaxLength(200);
            e.Property(m => m.Moneda).HasMaxLength(3);
            e.Property(m => m.Ultimos4).HasMaxLength(4);
            e.Property(m => m.TipoCompra).HasMaxLength(50);
            e.Property(m => m.EstadoBanco).HasMaxLength(50);
            e.Property(m => m.TextoFechaBanco).HasMaxLength(50);
            e.Property(m => m.MotivoExclusion).HasMaxLength(100);
            e.Property(m => m.Nota).HasMaxLength(1000);
            e.HasIndex(m => new { m.Fuente, m.IdExterno }).IsUnique();
            e.HasIndex(m => m.FechaUtc);
            e.HasOne<FilaCategoria>().WithMany().HasForeignKey(m => m.CategoriaId);
        });
        b.Entity<FilaCategoria>(e =>
        {
            e.Property(c => c.Nombre).HasMaxLength(50);
            e.Property(c => c.Icono).HasMaxLength(50);
            e.HasData(DatosIniciales.Categorias.Select(c =>
                new FilaCategoria { Id = c.Id, Nombre = c.Nombre, Icono = c.Icono, Orden = c.Id, Activa = true }));
        });
        b.Entity<FilaRegla>(e =>
        {
            e.Property(r => r.Patron).HasMaxLength(200);
            e.Property(r => r.MotivoExclusion).HasMaxLength(100);
            e.HasIndex(r => new { r.Patron, r.TipoCoincidencia }).IsUnique();
            e.HasOne<FilaCategoria>().WithMany().HasForeignKey(r => r.CategoriaId);
            e.HasData(DatosIniciales.Reglas.Select((r, i) => new FilaRegla
            {
                Id = i + 1,
                Patron = Comercios.Normalizar(r.Patron),
                TipoCoincidencia = r.TipoCoincidencia,
                Accion = r.Accion,
                CategoriaId = r.CategoriaId,
                MotivoExclusion = r.MotivoExclusion,
                CreadoUtc = DateTimeOffset.UnixEpoch,
            }));
        });
        b.Entity<FilaPresupuesto>(e =>
        {
            // Sin filtro: si no, EF permite dos presupuestos globales (CategoriaId null) en el mismo mes.
            e.HasIndex(p => new { p.CategoriaId, p.VigenteDesde }).IsUnique().HasFilter(null);
            e.HasOne<FilaCategoria>().WithMany().HasForeignKey(p => p.CategoriaId);
        });
        b.Entity<FilaAviso>(e =>
        {
            e.ToTable("AvisosNoLeidos");
            e.Property(a => a.Fuente).HasMaxLength(10);
            e.Property(a => a.IdExterno).HasMaxLength(128);
            e.Property(a => a.Asunto).HasMaxLength(200);
            e.Property(a => a.Motivo).HasMaxLength(20);
            e.HasIndex(a => new { a.Fuente, a.IdExterno }).IsUnique();
        });
    }
}

/// <summary>Solo para `dotnet ef`: no se conecta a nada.</summary>
public class FabricaDeDiseno : IDesignTimeDbContextFactory<ControlaloDb>
{
    public ControlaloDb CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<ControlaloDb>().UseSqlServer("Server=.;Database=controlalo").Options);
}
