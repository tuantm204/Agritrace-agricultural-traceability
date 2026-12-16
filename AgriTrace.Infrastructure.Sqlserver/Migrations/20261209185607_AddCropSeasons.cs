using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgriTrace.Infrastructure.Sqlserver.Migrations
{
    /// <inheritdoc />
    public partial class AddCropSeasons : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CropSeasons",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    SeasonCode = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    OrganizationId = table.Column<int>(type: "int", nullable: false),
                    ProductId = table.Column<int>(type: "int", nullable: false),
                    PlotName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    PlotLocation = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    AreaHectares = table.Column<decimal>(type: "decimal(12,2)", nullable: false),
                    SeedSource = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    ExpectedYieldKg = table.Column<decimal>(type: "decimal(18,2)", nullable: true),
                    StartDate = table.Column<DateTime>(type: "date", nullable: false),
                    ExpectedHarvestDate = table.Column<DateTime>(type: "date", nullable: true),
                    ActualHarvestDate = table.Column<DateTime>(type: "date", nullable: true),
                    ActualYieldKg = table.Column<decimal>(type: "decimal(18,2)", nullable: true),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Notes = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    CreatedBy = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CropSeasons", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CropSeasons_Organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "Organizations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CropSeasons_Products_ProductId",
                        column: x => x.ProductId,
                        principalTable: "Products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CropSeasons_Users_CreatedBy",
                        column: x => x.CreatedBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SeasonLogs",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    SeasonId = table.Column<int>(type: "int", nullable: false),
                    ActivityType = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    ActivityDate = table.Column<DateTime>(type: "date", nullable: false),
                    Description = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    MaterialName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    MaterialQuantity = table.Column<decimal>(type: "decimal(18,3)", nullable: true),
                    MaterialUnit = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    PreHarvestIntervalDays = table.Column<int>(type: "int", nullable: true),
                    ImageUrl = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    CreatedBy = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SeasonLogs", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SeasonLogs_CropSeasons_SeasonId",
                        column: x => x.SeasonId,
                        principalTable: "CropSeasons",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SeasonLogs_Users_CreatedBy",
                        column: x => x.CreatedBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CropSeasons_CreatedBy",
                table: "CropSeasons",
                column: "CreatedBy");

            migrationBuilder.CreateIndex(
                name: "IX_CropSeasons_OrganizationId_Status",
                table: "CropSeasons",
                columns: new[] { "OrganizationId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_CropSeasons_ProductId",
                table: "CropSeasons",
                column: "ProductId");

            migrationBuilder.CreateIndex(
                name: "IX_CropSeasons_SeasonCode",
                table: "CropSeasons",
                column: "SeasonCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SeasonLogs_CreatedBy",
                table: "SeasonLogs",
                column: "CreatedBy");

            migrationBuilder.CreateIndex(
                name: "IX_SeasonLogs_SeasonId_ActivityDate",
                table: "SeasonLogs",
                columns: new[] { "SeasonId", "ActivityDate" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SeasonLogs");

            migrationBuilder.DropTable(
                name: "CropSeasons");
        }
    }
}
