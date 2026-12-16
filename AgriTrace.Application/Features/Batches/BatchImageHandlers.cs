using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Contracts;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Batches;

public record AddBatchImageCommand(int BatchId, string ImageUrl, string? Caption, int DisplayOrder, int? EventId) : IRequest<BatchImageUploadedDto>;

public class AddBatchImageHandler(IBatchRepository batches, ICurrentUser current)
    : IRequestHandler<AddBatchImageCommand, BatchImageUploadedDto>
{
    public async Task<BatchImageUploadedDto> Handle(AddBatchImageCommand r, CancellationToken ct)
    {
        var batch = await batches.GetByIdAsync(r.BatchId, ct) ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        if (current.Role != Domain.Common.Roles.Admin &&
            (current.Role is not (Domain.Common.Roles.OrgAdmin or Domain.Common.Roles.Farmer or Domain.Common.Roles.Operator) ||
             current.OrganizationId != batch.CurrentOrganizationId))
            throw AppException.Forbidden();
        if (r.EventId.HasValue) throw new ArgumentException("Liên kết ảnh với sự kiện khả dụng từ giai đoạn 3.");
        var image = await batches.AddImageAsync(r.BatchId, r.ImageUrl, r.Caption, r.DisplayOrder, null, ct);
        return new BatchImageUploadedDto(image.Id, image.BatchId, image.ImageUrl, image.Caption, image.DisplayOrder, image.EventId, image.CreatedAt);
    }
}
