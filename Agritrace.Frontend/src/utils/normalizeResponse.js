// Chuẩn hóa body trả về từ BE.
// BE hiện tại: { statusCode, isSuccess, errorMessages, result }
// Spec v2.0:   { success, data, message, errors }
export function normalizeResponse(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { isSuccess: true, data: body, errors: [], statusCode: undefined, message: undefined }
  }

  const hasEnvelope = 'isSuccess' in body || 'success' in body
  if (!hasEnvelope) {
    return { isSuccess: true, data: body, errors: [], statusCode: undefined, message: undefined }
  }

  const rawErrors = body.errorMessages ?? body.errors ?? []
  const errors = Array.isArray(rawErrors)
    ? rawErrors
    : rawErrors && typeof rawErrors === 'object'
      ? Object.values(rawErrors).flat()
      : [String(rawErrors)]

  return {
    isSuccess: body.isSuccess ?? body.success ?? true,
    data: body.result ?? body.data ?? null,
    errors,
    statusCode: body.statusCode,
    message: body.message,
  }
}
