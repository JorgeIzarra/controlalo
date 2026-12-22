using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Controlalo.Api.Datos.Migraciones
{
    /// <inheritdoc />
    public partial class Inicial : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AvisosNoLeidos",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Fuente = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    IdExterno = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: false),
                    FechaUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Asunto = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Motivo = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Resuelto = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AvisosNoLeidos", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Categorias",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Nombre = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Icono = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Orden = table.Column<int>(type: "int", nullable: false),
                    Activa = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Categorias", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Movimientos",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Fuente = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    IdExterno = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: false),
                    FechaUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Comercio = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    ComercioNormalizado = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Monto = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    Moneda = table.Column<string>(type: "nvarchar(3)", maxLength: 3, nullable: false),
                    Ultimos4 = table.Column<string>(type: "nvarchar(4)", maxLength: 4, nullable: true),
                    TipoCompra = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    EstadoBanco = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    TextoFechaBanco = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    Tipo = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    MotivoExclusion = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    CategoriaId = table.Column<int>(type: "int", nullable: true),
                    ClasificacionManual = table.Column<bool>(type: "bit", nullable: false),
                    PorRevisar = table.Column<bool>(type: "bit", nullable: false),
                    Nota = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    CreadoUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    ActualizadoUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Movimientos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Movimientos_Categorias_CategoriaId",
                        column: x => x.CategoriaId,
                        principalTable: "Categorias",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "Presupuestos",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    CategoriaId = table.Column<int>(type: "int", nullable: true),
                    MontoMensual = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: true),
                    VigenteDesde = table.Column<DateOnly>(type: "date", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Presupuestos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Presupuestos_Categorias_CategoriaId",
                        column: x => x.CategoriaId,
                        principalTable: "Categorias",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "Reglas",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Patron = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    TipoCoincidencia = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    Accion = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    CategoriaId = table.Column<int>(type: "int", nullable: true),
                    MotivoExclusion = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    CreadoUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Reglas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Reglas_Categorias_CategoriaId",
                        column: x => x.CategoriaId,
                        principalTable: "Categorias",
                        principalColumn: "Id");
                });

            migrationBuilder.InsertData(
                table: "Categorias",
                columns: new[] { "Id", "Activa", "Icono", "Nombre", "Orden" },
                values: new object[,]
                {
                    { 1, true, "food", "Comida", 1 },
                    { 2, true, "cart", "Supermercado", 2 },
                    { 3, true, "car", "Transporte", 3 },
                    { 4, true, "movie-open", "Entretenimiento", 4 },
                    { 5, true, "shopping", "Compras", 5 },
                    { 6, true, "file-document", "Servicios", 6 },
                    { 7, true, "medical-bag", "Salud", 7 },
                    { 8, true, "school", "Educación", 8 },
                    { 9, true, "dots-horizontal", "Otros", 9 },
                    { 10, true, "help-circle", "Sin categoría", 10 }
                });

            migrationBuilder.InsertData(
                table: "Reglas",
                columns: new[] { "Id", "Accion", "CategoriaId", "CreadoUtc", "MotivoExclusion", "Patron", "TipoCoincidencia" },
                values: new object[,]
                {
                    { 1, "Excluir", null, new DateTimeOffset(new DateTime(1970, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "Compra de saldo", "CC BANCO GENERAL", "Contiene" },
                    { 2, "Excluir", null, new DateTimeOffset(new DateTime(1970, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "Canje de cashback", "CASHBACK", "Contiene" },
                    { 3, "Categoria", 1, new DateTimeOffset(new DateTime(1970, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), null, "UBER EATS", "Contiene" },
                    { 4, "Categoria", 3, new DateTimeOffset(new DateTime(1970, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), null, "UBER RIDES", "Contiene" },
                    { 5, "Categoria", 3, new DateTimeOffset(new DateTime(1970, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), null, "UBER *", "Contiene" },
                    { 6, "Categoria", 1, new DateTimeOffset(new DateTime(1970, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), null, "MCDONALDS", "Contiene" },
                    { 7, "Categoria", 4, new DateTimeOffset(new DateTime(1970, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), null, "CINEPOLIS", "Contiene" }
                });

            migrationBuilder.CreateIndex(
                name: "IX_AvisosNoLeidos_Fuente_IdExterno",
                table: "AvisosNoLeidos",
                columns: new[] { "Fuente", "IdExterno" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Movimientos_CategoriaId",
                table: "Movimientos",
                column: "CategoriaId");

            migrationBuilder.CreateIndex(
                name: "IX_Movimientos_FechaUtc",
                table: "Movimientos",
                column: "FechaUtc");

            migrationBuilder.CreateIndex(
                name: "IX_Movimientos_Fuente_IdExterno",
                table: "Movimientos",
                columns: new[] { "Fuente", "IdExterno" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Presupuestos_CategoriaId_VigenteDesde",
                table: "Presupuestos",
                columns: new[] { "CategoriaId", "VigenteDesde" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Reglas_CategoriaId",
                table: "Reglas",
                column: "CategoriaId");

            migrationBuilder.CreateIndex(
                name: "IX_Reglas_Patron_TipoCoincidencia",
                table: "Reglas",
                columns: new[] { "Patron", "TipoCoincidencia" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AvisosNoLeidos");

            migrationBuilder.DropTable(
                name: "Movimientos");

            migrationBuilder.DropTable(
                name: "Presupuestos");

            migrationBuilder.DropTable(
                name: "Reglas");

            migrationBuilder.DropTable(
                name: "Categorias");
        }
    }
}
