using System.Globalization;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using AgriTrace.Application.Features.Seasons;
using AgriTrace.Domain.Entities;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriTrace.API.Controllers;

public record CreateSeasonRequest(string? SeasonCode, int ProductId, string Name, string PlotName, string? PlotLocation,
    decimal AreaHectares, string? SeedSource, decimal? ExpectedYieldKg, DateTime StartDate, DateTime? ExpectedHarvestDate, string? Notes);
public record UpdateSeasonRequest(string Name, string PlotName, string? PlotLocation, decimal AreaHectares, string? SeedSource,
    decimal? ExpectedYieldKg, DateTime StartDate, DateTime? ExpectedHarvestDate, string? Notes);
public record ChangeSeasonStatusRequest(string Status, DateTime? ActualHarvestDate, decimal? ActualYieldKg);
public record AiDiaryTextRequest(string Text);

public class AiDiaryVoiceRequest
{
    public IFormFile? Audio { get; set; }
}

public class CreateSeasonLogRequest
{
    public string ActivityType { get; set; } = "";
    public DateTime ActivityDate { get; set; }
    public string Description { get; set; } = "";
    public string? MaterialName { get; set; }
    public decimal? MaterialQuantity { get; set; }
    public string? MaterialUnit { get; set; }
    public int? PreHarvestIntervalDays { get; set; }
    public IFormFile? Image { get; set; }
}

[ApiController]
[Authorize]
[Route("api/seasons")]
public class CropSeasonsController(ISender sender, IWebHostEnvironment environment, IHttpClientFactory httpClientFactory) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] int? organizationId, [FromQuery] int? productId, [FromQuery] string? status,
        [FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new ListSeasonsQuery(organizationId, productId, status, search, page, pageSize)));

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Get(int id) => Ok(await sender.Send(new GetSeasonQuery(id)));

    [HttpGet("{id:int}/allocation")]
    public async Task<IActionResult> Allocation(int id) =>
        Ok(await sender.Send(new AgriTrace.Application.Features.Batches.GetSeasonAllocationQuery(id)));

    [HttpPost]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER")]
    public async Task<IActionResult> Create([FromBody] CreateSeasonRequest r)
    {
        var details = new CropSeasonDetails(r.Name, r.PlotName, r.PlotLocation, r.AreaHectares, r.SeedSource, r.ExpectedYieldKg,
            r.StartDate, r.ExpectedHarvestDate, r.Notes);
        var dto = await sender.Send(new CreateSeasonCommand(r.SeasonCode, r.ProductId, details));
        return CreatedAtAction(nameof(Get), new { id = dto.SeasonId }, dto);
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER")]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateSeasonRequest r)
    {
        var details = new CropSeasonDetails(r.Name, r.PlotName, r.PlotLocation, r.AreaHectares, r.SeedSource, r.ExpectedYieldKg,
            r.StartDate, r.ExpectedHarvestDate, r.Notes);
        return Ok(await sender.Send(new UpdateSeasonCommand(id, details)));
    }

    [HttpPatch("{id:int}/status")]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER")]
    public async Task<IActionResult> ChangeStatus(int id, [FromBody] ChangeSeasonStatusRequest r) =>
        Ok(await sender.Send(new ChangeSeasonStatusCommand(id, r.Status, r.ActualHarvestDate, r.ActualYieldKg)));

    [HttpGet("{id:int}/logs")]
    public async Task<IActionResult> Logs(int id, [FromQuery] string? activityType) =>
        Ok(await sender.Send(new ListSeasonLogsQuery(id, activityType)));

    [HttpPost("{id:int}/logs")]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<IActionResult> AddLog(int id, [FromForm] CreateSeasonLogRequest r)
    {
        string? path = null;
        string? imageUrl = null;
        if (r.Image is { Length: > 0 } file)
        {
            if (file.Length > 5 * 1024 * 1024) return BadRequest("Ảnh phải có dung lượng tối đa 5 MB.");
            var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
            var mime = file.ContentType.ToLowerInvariant();
            if ((extension != ".jpg" && extension != ".jpeg" && extension != ".png") ||
                (mime != "image/jpeg" && mime != "image/png")) return BadRequest("Chỉ chấp nhận ảnh JPG hoặc PNG.");
            var relativeDirectory = Path.Combine("uploads", "seasons");
            var directory = Path.Combine(environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot"), relativeDirectory);
            Directory.CreateDirectory(directory);
            var fileName = $"{Guid.NewGuid():N}{extension}";
            path = Path.Combine(directory, fileName);
            await using (var stream = System.IO.File.Create(path)) await file.CopyToAsync(stream, HttpContext.RequestAborted);
            imageUrl = $"/{relativeDirectory.Replace(Path.DirectorySeparatorChar, '/')}/{fileName}";
        }

        try
        {
            var dto = await sender.Send(new CreateSeasonLogCommand(id, r.ActivityType, r.ActivityDate, r.Description,
                r.MaterialName, r.MaterialQuantity, r.MaterialUnit, r.PreHarvestIntervalDays, imageUrl));
            return new ObjectResult(dto) { StatusCode = StatusCodes.Status201Created };
        }
        catch
        {
            if (path is not null && System.IO.File.Exists(path)) System.IO.File.Delete(path);
            throw;
        }
    }

    [HttpPost("ai-diary/text")]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER")]
    public async Task<IActionResult> AnalyzeDiaryText([FromBody] AiDiaryTextRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Text))
            return BadRequest("Vui lòng nhập nội dung nhật ký cần phân tích.");

        var client = httpClientFactory.CreateClient("AiService");
        using var payload = new StringContent(
            JsonSerializer.Serialize(new { text = r.Text.Trim() }),
            Encoding.UTF8,
            "application/json");

        HttpResponseMessage response;
        try
        {
            response = await client.PostAsync("ai/diary/text", payload, HttpContext.RequestAborted);
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable,
                "Không thể kết nối đến dịch vụ AI (http://localhost:8000). Vui lòng kiểm tra AI Service đã được khởi chạy chưa.");
        }
        catch (TaskCanceledException) when (!HttpContext.RequestAborted.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status504GatewayTimeout,
                "Dịch vụ AI phản hồi quá thời gian quy định. Vui lòng thử lại.");
        }

        var body = await response.Content.ReadAsStringAsync(HttpContext.RequestAborted);
        if (!response.IsSuccessStatusCode)
            return StatusCode((int)response.StatusCode, ExtractAiError(body, "Dịch vụ AI phân tích nhật ký thất bại."));

        return Ok(ParseDiaryResponse(body, r.Text.Trim()));
    }

    [HttpPost("ai-diary/voice")]
    [Authorize(Roles = "ADMIN,ORGADMIN,FARMER")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(15_500_000)]
    public async Task<IActionResult> AnalyzeDiaryVoice([FromForm] AiDiaryVoiceRequest r)
    {
        var file = r.Audio;
        if (file is null || file.Length == 0 || file.Length > 15 * 1024 * 1024)
            return BadRequest("Tệp ghi âm phải có dung lượng tối đa 15 MB.");

        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (extension is not (".webm" or ".ogg" or ".wav" or ".mp3" or ".m4a" or ".mp4"))
            return BadRequest("Chỉ chấp nhận tệp âm thanh WEBM, OGG, WAV, MP3 hoặc M4A.");

        using var content = new MultipartFormDataContent();
        await using var stream = file.OpenReadStream();
        using var fileContent = new StreamContent(stream);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(
            string.IsNullOrWhiteSpace(file.ContentType) ? "audio/webm" : file.ContentType.Split(';')[0].Trim());
        content.Add(fileContent, "audio", string.IsNullOrWhiteSpace(file.FileName) ? $"diary{extension}" : file.FileName);

        var client = httpClientFactory.CreateClient("AiService");
        HttpResponseMessage response;
        try
        {
            response = await client.PostAsync("ai/diary/voice", content, HttpContext.RequestAborted);
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable,
                "Không thể kết nối đến dịch vụ AI (http://localhost:8000). Vui lòng kiểm tra AI Service đã được khởi chạy chưa.");
        }
        catch (TaskCanceledException) when (!HttpContext.RequestAborted.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status504GatewayTimeout,
                "Dịch vụ AI xử lý giọng nói quá thời gian quy định. Vui lòng thử lại.");
        }

        var body = await response.Content.ReadAsStringAsync(HttpContext.RequestAborted);
        if (!response.IsSuccessStatusCode)
            return StatusCode((int)response.StatusCode, ExtractAiError(body, "Dịch vụ AI xử lý giọng nói thất bại."));

        return Ok(ParseDiaryResponse(body, null));
    }

    private static string ExtractAiError(string body, string fallback)
    {
        try
        {
            using var errDoc = JsonDocument.Parse(body);
            if (errDoc.RootElement.TryGetProperty("detail", out var d) && d.ValueKind == JsonValueKind.String)
                return d.GetString() ?? fallback;
        }
        catch { }
        return fallback;
    }

    private static object ParseDiaryResponse(string body, string? rawInput)
    {
        using var doc = JsonDocument.Parse(body);
        var root = doc.RootElement;
        static string? GetStr(JsonElement el, string prop) =>
            el.TryGetProperty(prop, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : null;

        var action = GetStr(root, "hanh_dong") ?? "Khác";
        var materialName = GetStr(root, "loai_vat_tu");
        var dosage = GetStr(root, "lieu_luong");
        var location = GetStr(root, "vi_tri");
        var timeText = GetStr(root, "thoi_gian");
        var summary = GetStr(root, "tom_tat") ?? "";
        var transcript = GetStr(root, "transcript");
        var normalizedText = GetStr(root, "van_ban_da_chuan_hoa");
        var source = GetStr(root, "nguon_phan_tich") ?? "rule";

        var activityType = MapActivityType(action, normalizedText ?? transcript ?? rawInput ?? summary);
        var (materialQuantity, materialUnit) = ParseDosage(dosage);

        return new
        {
            action,
            activityType,
            materialName,
            dosage,
            materialQuantity,
            materialUnit,
            location,
            timeText,
            summary,
            transcript,
            normalizedText,
            source,
        };
    }

    private static string MapActivityType(string action, string? text)
    {
        var mapped = action.Trim().ToLowerInvariant() switch
        {
            "làm đất" => "LAND_PREP",
            "gieo trồng" => "SOWING",
            "phun thuốc" => "PEST_CONTROL",
            "bón phân" => "FERTILIZING",
            "tưới nước" => "WATERING",
            "thu hoạch" => "HARVESTING",
            "làm cỏ" => "WEEDING",
            _ => "OTHER",
        };
        if (mapped != "OTHER" || string.IsNullOrWhiteSpace(text)) return mapped;

        var lower = text.ToLowerInvariant();
        if (lower.Contains("làm đất") || lower.Contains("cày") || lower.Contains("xới đất") || lower.Contains("lên luống"))
            return "LAND_PREP";
        if (lower.Contains("gieo") || lower.Contains("xuống giống") || lower.Contains("trồng cây") || lower.Contains("trồng mới"))
            return "SOWING";
        return "OTHER";
    }

    private static (decimal? Quantity, string? Unit) ParseDosage(string? dosage)
    {
        if (string.IsNullOrWhiteSpace(dosage)) return (null, null);
        var m = Regex.Match(dosage.Trim(), @"^(\d+(?:[.,]\d+)?)\s*(.*)$");
        if (!m.Success) return (null, dosage.Trim());

        var numStr = m.Groups[1].Value.Replace(',', '.');
        var unit = m.Groups[2].Value.Trim();
        var qty = decimal.TryParse(numStr, NumberStyles.Number, CultureInfo.InvariantCulture, out var parsed)
            ? parsed
            : (decimal?)null;
        return (qty, string.IsNullOrWhiteSpace(unit) ? null : unit);
    }
}
