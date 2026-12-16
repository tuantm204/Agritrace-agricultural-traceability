using System.Net.Http.Headers;
using System.Text.Json;
using AgriTrace.API.Common;
using AgriTrace.API.Models;
using AgriTrace.Application.Features.Batches;
using AgriTrace.Application.Features.Events;
using AgriTrace.Application.Features.Quality;
using AgriTrace.Application.Features.PublicTrace;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QRCoder;

namespace AgriTrace.API.Controllers;

public record CreateBatchRequest(int ProductId, decimal Quantity, int? SeasonId = null, string? QualityGrade = null, DateTime? ExpiryDate = null);
public record SplitBatchRequest(IReadOnlyList<SplitChildInput> ChildBatches);
public record MergeBatchRequest(IReadOnlyList<MergeSourceInput> Sources);
public record TransferBatchRequest(int TargetOrganizationId, string? Location = null, string? Note = null);
public record AcceptTransferRequest(string? Location = null, string? Note = null);
public record RejectTransferRequest(string Reason);
public record CreateBatchEventRequest(string EventType, int? OrganizationId, string? Location, string? EventData, DateTime? EventTime);
public record CreateInspectionRequest(string Result, string? Notes);
public record RequestReinspectionRequest(string Note);
public record CancelBatchRequest(string Reason);
public record CreateCertificateRequest(int? InspectionId, string CertificateType, string FileUrl, string CertificateNumber, DateTime EffectiveFrom, DateTime ExpiresAt);
public record UpdateCertificateRequest(DateTime EffectiveFrom, DateTime ExpiresAt);
public record UploadBatchImageRequest(IFormFile File, string? Caption, int DisplayOrder = 0, int? EventId = null);
public record UploadCertificateFileRequest(IFormFile File);
public record AiQcAnalyzeRequest(IFormFile Image);

[ApiController]
[Authorize]
[Route("api/batches")]
public class BatchesController(ISender sender, IWebHostEnvironment environment, IHttpClientFactory httpClientFactory) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] int? productId, [FromQuery] int? organizationId, [FromQuery] string? batchCode,
        [FromQuery] DateTime? fromDate, [FromQuery] DateTime? toDate, [FromQuery] int page = 1, [FromQuery] int pageSize = 20,
        [FromQuery] bool excludeEmpty = false) =>
        Ok(await sender.Send(new ListBatchesQuery(productId, organizationId, batchCode, fromDate, toDate, page, pageSize, excludeEmpty)));

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Get(int id) => Ok(await sender.Send(new GetBatchQuery(id)));

    [HttpPost]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER")]
    public async Task<IActionResult> Create([FromBody] CreateBatchRequest r)
    {
        var dto = await sender.Send(new CreateBatchCommand(r.ProductId, r.Quantity, r.SeasonId, r.QualityGrade, r.ExpiryDate));
        return CreatedAtAction(nameof(Get), new { id = dto.BatchId }, dto);
    }

    [HttpPost("{batchId:int}/split")]
    [Authorize(Roles = "ADMIN,ORGADMIN,OPERATOR")]
    public async Task<IActionResult> Split(int batchId, [FromBody] SplitBatchRequest r) =>
        Ok(await sender.Send(new SplitBatchCommand(batchId, r.ChildBatches)));

    [HttpPost("merge")]
    [Authorize(Roles = "ADMIN,ORGADMIN,OPERATOR")]
    public async Task<IActionResult> Merge([FromBody] MergeBatchRequest r) =>
        Ok(await sender.Send(new MergeBatchCommand(r.Sources)));

    [HttpGet("incoming-transfers")]
    [Authorize(Roles = "ADMIN,ORGADMIN,OPERATOR")]
    public async Task<IActionResult> IncomingTransfers([FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new ListIncomingTransfersQuery(page, pageSize)));

    [HttpGet("rejected-transfers")]
    [Authorize(Roles = "ADMIN,ORGADMIN,OPERATOR")]
    public async Task<IActionResult> RejectedTransfers([FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new ListRejectedTransfersQuery(page, pageSize)));

    [HttpGet("{batchId:int}/transfer-targets")]
    [Authorize(Roles = "ADMIN,ORGADMIN,OPERATOR")]
    public async Task<IActionResult> TransferTargets(int batchId) =>
        Ok(await sender.Send(new ListTransferTargetsQuery(batchId)));

    [HttpPost("{batchId:int}/transfer")]
    [Authorize(Roles = "ADMIN,ORGADMIN,OPERATOR")]
    public async Task<IActionResult> Transfer(int batchId, [FromBody] TransferBatchRequest r) =>
        Ok(await sender.Send(new TransferBatchCommand(batchId, r.TargetOrganizationId, r.Location, r.Note)));

    [HttpPost("{batchId:int}/transfer/accept")]
    [Authorize(Roles = "ADMIN,ORGADMIN,OPERATOR")]
    public async Task<IActionResult> AcceptTransfer(int batchId, [FromBody] AcceptTransferRequest? r) =>
        Ok(await sender.Send(new AcceptTransferCommand(batchId, r?.Location, r?.Note)));

    [HttpPost("{batchId:int}/transfer/reject")]
    [Authorize(Roles = "ADMIN,ORGADMIN,OPERATOR")]
    public async Task<IActionResult> RejectTransfer(int batchId, [FromBody] RejectTransferRequest r) =>
        Ok(await sender.Send(new RejectTransferCommand(batchId, r.Reason)));

    [HttpGet("{batchId:int}/events")]
    public async Task<IActionResult> Events(int batchId, [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new ListBatchEventsQuery(batchId, page, pageSize)));

    [HttpPost("{batchId:int}/events")]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER,OPERATOR,INSPECTOR")]
    public async Task<IActionResult> AddEvent(int batchId, [FromBody] CreateBatchEventRequest r)
    {
        var created = await sender.Send(new CreateBatchEventCommand(batchId, r.EventType, r.OrganizationId, r.Location, r.EventData, r.EventTime));
        return new ObjectResult(created) { StatusCode = StatusCodes.Status201Created };
    }

    [HttpGet("{batchId:int}/events/verify-integrity")]
    [Authorize(Roles = "ADMIN,INSPECTOR")]
    public async Task<IActionResult> VerifyEventIntegrity(int batchId) =>
        Ok(await sender.Send(new VerifyBatchEventIntegrityQuery(batchId)));

    [HttpGet("{batchId:int}/inspections")]
    [Authorize(Roles = "ADMIN,ORGADMIN,INSPECTOR")]
    public async Task<IActionResult> Inspections(int batchId) => Ok(await sender.Send(new ListInspectionsQuery(batchId)));

    [HttpPost("{batchId:int}/inspections")]
    [Authorize(Roles = "INSPECTOR")]
    public async Task<IActionResult> AddInspection(int batchId, [FromBody] CreateInspectionRequest r)
    {
        var created = await sender.Send(new CreateInspectionCommand(batchId, r.Result, r.Notes));
        return new ObjectResult(created) { StatusCode = StatusCodes.Status201Created };
    }

    [HttpPost("{batchId:int}/inspections/request-reinspection")]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER,OPERATOR")]
    public async Task<IActionResult> RequestReinspection(int batchId, [FromBody] RequestReinspectionRequest r)
    {
        var created = await sender.Send(new RequestReinspectionCommand(batchId, r.Note));
        return new ObjectResult(created) { StatusCode = StatusCodes.Status201Created };
    }

    [HttpPost("{batchId:int}/cancel")]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER,OPERATOR")]
    public async Task<IActionResult> Cancel(int batchId, [FromBody] CancelBatchRequest r) =>
        Ok(await sender.Send(new CancelBatchCommand(batchId, r.Reason)));

    [HttpGet("/api/inspections/{inspectionId:int}")]
    [Authorize(Roles = "ADMIN,INSPECTOR,ORGADMIN")]
    public async Task<IActionResult> GetInspection(int inspectionId) => Ok(await sender.Send(new GetInspectionQuery(inspectionId)));

    [HttpGet("/api/inspections")]
    [Authorize(Roles = "ADMIN,INSPECTOR,ORGADMIN")]
    public async Task<IActionResult> SearchInspections([FromQuery] int? batchId, [FromQuery] string? result, [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate, [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new SearchInspectionsQuery(batchId, result, fromDate, toDate, page, pageSize)));

    [HttpGet("/api/inspections/pending")]
    [Authorize(Roles = "ADMIN,INSPECTOR,ORGADMIN")]
    public async Task<IActionResult> ListPendingInspection([FromQuery] string? batchCode, [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new ListPendingInspectionBatchesQuery(batchCode, page, pageSize)));

    [HttpPost("/api/inspections/ai-qc")]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER,OPERATOR,INSPECTOR")]
    [RequestSizeLimit(10_500_000)]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> AnalyzeWithAiQc([FromForm] AiQcAnalyzeRequest request)
    {
        var file = request.Image;
        if (file is null || file.Length == 0 || file.Length > 10 * 1024 * 1024)
            return BadRequest("Ảnh kiểm định phải có dung lượng tối đa 10 MB.");
        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (extension is not (".jpg" or ".jpeg" or ".png" or ".webp"))
            return BadRequest("Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.");

        using var content = new MultipartFormDataContent();
        await using var stream = file.OpenReadStream();
        using var fileContent = new StreamContent(stream);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(
            string.IsNullOrWhiteSpace(file.ContentType) ? "image/jpeg" : file.ContentType);
        content.Add(fileContent, "image", file.FileName);
        content.Add(new StringContent("true"), "return_image");

        var client = httpClientFactory.CreateClient("AiService");
        HttpResponseMessage response;
        try
        {
            response = await client.PostAsync("ai/qc", content, HttpContext.RequestAborted);
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable,
                "Không thể kết nối đến dịch vụ AI QC (http://localhost:8000). Vui lòng kiểm tra AI Service đã được khởi chạy chưa.");
        }
        catch (TaskCanceledException) when (!HttpContext.RequestAborted.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status504GatewayTimeout,
                "Dịch vụ AI QC phản hồi quá thời gian quy định. Vui lòng thử lại.");
        }

        var body = await response.Content.ReadAsStringAsync(HttpContext.RequestAborted);
        if (!response.IsSuccessStatusCode)
        {
            string? detail = null;
            try
            {
                using var errDoc = JsonDocument.Parse(body);
                if (errDoc.RootElement.TryGetProperty("detail", out var d)) detail = d.GetString();
            }
            catch { }
            return StatusCode((int)response.StatusCode, detail ?? "Dịch vụ AI QC xử lý ảnh thất bại.");
        }

        using var doc = JsonDocument.Parse(body);
        var root = doc.RootElement;
        var totalFruits = root.TryGetProperty("tong_so_qua", out var p1) ? p1.GetInt32() : 0;
        var goodFruits = root.TryGetProperty("so_qua_dat_chuan", out var p2) ? p2.GetInt32() : 0;
        var defectFruits = root.TryGetProperty("so_qua_loi", out var p3) ? p3.GetInt32() : 0;
        var passRate = root.TryGetProperty("ty_le_dat_chuan_phan_tram", out var p4) ? p4.GetDouble() : 0d;
        var conclusion = root.TryGetProperty("ket_luan_qc", out var p5) ? p5.GetString() ?? "" : "";
        var notes = root.TryGetProperty("ghi_chu_qc", out var p6) ? p6.GetString() ?? "" : "";
        var source = root.TryGetProperty("nguon_phan_tich", out var p7) ? p7.GetString() ?? "yolo" : "yolo";
        var defects = root.TryGetProperty("danh_sach_loi_phat_hien", out var p8) && p8.ValueKind == JsonValueKind.Array
            ? p8.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => !string.IsNullOrEmpty(x)).ToList()
            : new List<string>();
        var defectCounts = root.TryGetProperty("thong_ke_loi", out var p9) && p9.ValueKind == JsonValueKind.Object
            ? p9.EnumerateObject().ToDictionary(x => x.Name, x => x.Value.GetInt32())
            : new Dictionary<string, int>();
        var fruitCounts = root.TryGetProperty("thong_ke_loai_qua", out var p10) && p10.ValueKind == JsonValueKind.Object
            ? p10.EnumerateObject().ToDictionary(x => x.Name, x => x.Value.GetInt32())
            : new Dictionary<string, int>();
        var annotatedBase64 = root.TryGetProperty("anh_kiem_dinh_base64", out var p11) ? p11.GetString() : null;

        string? annotatedImageUrl = null;
        if (!string.IsNullOrWhiteSpace(annotatedBase64))
        {
            try
            {
                var bytes = Convert.FromBase64String(annotatedBase64);
                var relativeDirectory = Path.Combine("uploads", "qc");
                var directory = Path.Combine(environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot"), relativeDirectory);
                Directory.CreateDirectory(directory);
                var fileName = $"qc_{Guid.NewGuid():N}.jpg";
                await System.IO.File.WriteAllBytesAsync(Path.Combine(directory, fileName), bytes, HttpContext.RequestAborted);
                annotatedImageUrl = $"/{relativeDirectory.Replace(Path.DirectorySeparatorChar, '/')}/{fileName}";
            }
            catch { }
        }

        var suggestedResult = conclusion.StartsWith("ĐẠT", StringComparison.OrdinalIgnoreCase) ? "PASS" : "FAIL";
        return Ok(new
        {
            totalFruits,
            goodFruits,
            defectFruits,
            passRate,
            defects,
            defectCounts,
            fruitCounts,
            conclusion,
            suggestedResult,
            notes,
            source,
            annotatedImageBase64 = annotatedBase64,
            annotatedImageUrl,
        });
    }

    [HttpGet("/api/certificates")]
    [Authorize(Roles = "ADMIN,INSPECTOR,ORGADMIN")]
    public async Task<IActionResult> SearchCertificates([FromQuery] int? batchId, [FromQuery] string? status,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new SearchCertificatesQuery(batchId, status, page, pageSize)));

    [HttpGet("{batchId:int}/certificates")]
    [Authorize(Roles = "ADMIN,ORGADMIN,INSPECTOR")]
    public async Task<IActionResult> Certificates(int batchId) => Ok(await sender.Send(new ListCertificatesQuery(batchId)));

    [HttpPost("{batchId:int}/certificates")]
    [Authorize(Roles = "INSPECTOR")]
    public async Task<IActionResult> AddCertificate(int batchId, [FromBody] CreateCertificateRequest r)
    {
        var created = await sender.Send(new CreateCertificateCommand(batchId, r.InspectionId, r.CertificateType,
            r.FileUrl, r.CertificateNumber, r.EffectiveFrom, r.ExpiresAt));
        return new ObjectResult(created) { StatusCode = StatusCodes.Status201Created };
    }

    [HttpPatch("/api/certificates/{certificateId:int}/revoke")]
    [Authorize(Roles = "ADMIN,ORGADMIN,INSPECTOR")]
    public async Task<IActionResult> RevokeCertificate(int certificateId) => Ok(await sender.Send(new RevokeCertificateCommand(certificateId)));

    [HttpPatch("/api/certificates/{certificateId:int}")]
    [Authorize(Roles = "ADMIN,ORGADMIN,INSPECTOR")]
    public async Task<IActionResult> UpdateCertificate(int certificateId, [FromBody] UpdateCertificateRequest r) =>
        Ok(await sender.Send(new UpdateCertificateCommand(certificateId, r.EffectiveFrom, r.ExpiresAt)));

    [HttpPost("/api/certificates/files")]
    [Authorize(Roles = "INSPECTOR")]
    [RequestSizeLimit(10_500_000)]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadCertificateFile([FromForm] UploadCertificateFileRequest request)
    {
        var file = request.File;
        if (file is null || file.Length == 0 || file.Length > 10 * 1024 * 1024) return BadRequest("Tệp chứng nhận phải có dung lượng tối đa 10 MB.");
        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        var mime = file.ContentType.ToLowerInvariant();
        var allowed = extension switch
        {
            ".pdf" => mime == "application/pdf",
            ".jpg" or ".jpeg" => mime == "image/jpeg",
            ".png" => mime == "image/png",
            _ => false,
        };
        if (!allowed) return BadRequest("Chỉ chấp nhận tệp PDF, JPG hoặc PNG.");
        var header = new byte[8];
        await using (var probe = file.OpenReadStream()) _ = await probe.ReadAtLeastAsync(header, header.Length, false, HttpContext.RequestAborted);
        var signatureOk = extension switch
        {
            ".pdf" => header[0] == 0x25 && header[1] == 0x50 && header[2] == 0x44 && header[3] == 0x46,
            ".png" => header[0] == 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47,
            _ => header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF,
        };
        if (!signatureOk) return BadRequest("Nội dung tệp không khớp định dạng.");
        var relativeDirectory = Path.Combine("uploads", "certificates");
        var directory = Path.Combine(environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot"), relativeDirectory);
        Directory.CreateDirectory(directory);
        var fileName = $"{Guid.NewGuid():N}{extension}";
        var path = Path.Combine(directory, fileName);
        await using (var stream = System.IO.File.Create(path)) await file.CopyToAsync(stream, HttpContext.RequestAborted);
        return Ok(new { fileUrl = $"/{relativeDirectory.Replace(Path.DirectorySeparatorChar, '/')}/{fileName}" });
    }

    [HttpGet("{batchId:int}/qr-code")]
    [SkipStatusCodePages]
    public async Task<IActionResult> DownloadQr(int batchId)
    {
        var batch = await sender.Send(new GetBatchQuery(batchId));
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(batch.QrCode ?? $"https://agritrace.vn/trace/{batchId}", QRCodeGenerator.ECCLevel.Q);
        var png = new PngByteQRCode(data).GetGraphic(10);
        return new FileContentResult(png, "image/png") { FileDownloadName = $"batch-{batchId}.png" };
    }

    [HttpPost("{batchId:int}/images")]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER,OPERATOR")]
    [RequestSizeLimit(5_500_000)]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadImage(int batchId, [FromForm] UploadBatchImageRequest request)
    {
        var file = request.File;
        if (file is null || file.Length == 0 || file.Length > 5 * 1024 * 1024) return BadRequest("Ảnh phải có dung lượng tối đa 5 MB.");
        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        var mime = file.ContentType.ToLowerInvariant();
        if ((extension != ".jpg" && extension != ".jpeg" && extension != ".png") ||
            (mime != "image/jpeg" && mime != "image/png")) return BadRequest("Chỉ chấp nhận ảnh JPG hoặc PNG.");
        var relativeDirectory = Path.Combine("uploads", "batches");
        var directory = Path.Combine(environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot"), relativeDirectory);
        Directory.CreateDirectory(directory);
        var fileName = $"{Guid.NewGuid():N}{extension}";
        var path = Path.Combine(directory, fileName);
        try
        {
            await using (var stream = System.IO.File.Create(path)) await file.CopyToAsync(stream, HttpContext.RequestAborted);
            var imageUrl = $"/{relativeDirectory.Replace(Path.DirectorySeparatorChar, '/')}/{fileName}";
            var dto = await sender.Send(new AddBatchImageCommand(batchId, imageUrl, request.Caption, request.DisplayOrder, request.EventId));
            return Ok(dto);
        }
        catch
        {
            if (System.IO.File.Exists(path)) System.IO.File.Delete(path);
            throw;
        }
    }
}

[ApiController]
[AllowAnonymous]
[Route("api/public/trace")]
public class PublicTraceController(ISender sender) : ControllerBase
{
    [HttpGet("{batchId:int}")]
    public async Task<IActionResult> Trace(int batchId) => Ok(await sender.Send(new GetPublicTraceQuery(batchId)));

    [HttpGet("{batchId:int}/lineage")]
    public async Task<IActionResult> Lineage(int batchId) => Ok(await sender.Send(new GetBatchLineageQuery(batchId)));
}
