namespace AgriTrace.Domain.Common;

public sealed class DuplicateCodeException(string code) : Exception($"Duplicate code '{code}'.")
{
    public string Code { get; } = code;
}
