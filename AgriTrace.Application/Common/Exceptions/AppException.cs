namespace AgriTrace.Application.Common.Exceptions;

// Lỗi nghiệp vụ có mã HTTP và mã lỗi theo API_Specification §18. GlobalExceptionHandler ánh xạ sang response.
public class AppException : Exception
{
    public int StatusCode { get; }
    public string Code { get; }

    public AppException(int statusCode, string code, string message) : base(message)
    {
        StatusCode = statusCode;
        Code = code;
    }

    public static AppException Forbidden(string message = "Không đủ quyền thực hiện.") => new(403, "FORBIDDEN", message);
    public static AppException Conflict(string code, string message) => new(409, code, message);
}
