using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgriTrace.Infrastructure.Sqlserver.Migrations
{
    /// <inheritdoc />
    public partial class AddBatchSeasonId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "SeasonId",
                table: "Batches",
                type: "int",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Batches_SeasonId",
                table: "Batches",
                column: "SeasonId");

            migrationBuilder.AddForeignKey(
                name: "FK_Batches_CropSeasons_SeasonId",
                table: "Batches",
                column: "SeasonId",
                principalTable: "CropSeasons",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Batches_CropSeasons_SeasonId",
                table: "Batches");

            migrationBuilder.DropIndex(
                name: "IX_Batches_SeasonId",
                table: "Batches");

            migrationBuilder.DropColumn(
                name: "SeasonId",
                table: "Batches");
        }
    }
}
