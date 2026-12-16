using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgriTrace.Infrastructure.Sqlserver.Migrations
{
    public partial class AddInspectionsAndCertificates : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>("EffectiveFrom", "Certificates", type: "datetime", nullable: false, defaultValue: new DateTime(2026, 12, 9));
            migrationBuilder.AddColumn<DateTime>("ExpiresAt", "Certificates", type: "datetime", nullable: false, defaultValue: new DateTime(2027, 12, 9));
            migrationBuilder.AddColumn<string>("CertificateNumber", "Certificates", type: "nvarchar(100)", maxLength: 100, nullable: false, defaultValue: "LEGACY");
            migrationBuilder.AddColumn<string>("Status", "Certificates", type: "nvarchar(20)", maxLength: 20, nullable: false, defaultValue: "ACTIVE");
            migrationBuilder.AddColumn<DateTime>("RevokedAt", "Certificates", type: "datetime", nullable: true);
            migrationBuilder.Sql("UPDATE Certificates SET CertificateNumber = CONCAT('LEGACY-', Id) WHERE CertificateNumber = 'LEGACY';");
            migrationBuilder.CreateIndex("IX_Certificates_CertificateNumber", "Certificates", "CertificateNumber", unique: true);
            migrationBuilder.CreateIndex("IX_Certificates_BatchId", "Certificates", "BatchId");
            migrationBuilder.CreateIndex("IX_Inspections_BatchId", "Inspections", "BatchId");
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex("IX_Certificates_CertificateNumber", "Certificates");
            migrationBuilder.DropIndex("IX_Certificates_BatchId", "Certificates");
            migrationBuilder.DropIndex("IX_Inspections_BatchId", "Inspections");
            migrationBuilder.DropColumn("EffectiveFrom", "Certificates");
            migrationBuilder.DropColumn("ExpiresAt", "Certificates");
            migrationBuilder.DropColumn("CertificateNumber", "Certificates");
            migrationBuilder.DropColumn("Status", "Certificates");
            migrationBuilder.DropColumn("RevokedAt", "Certificates");
        }
    }
}
