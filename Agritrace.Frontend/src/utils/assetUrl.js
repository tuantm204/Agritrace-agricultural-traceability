import { API_BASE_URL } from '../config/env'

export const assetUrl = (url) => {
  if (!url) return undefined
  if (/^https?:\/\//.test(url)) return url
  return /^https?:\/\//.test(API_BASE_URL) ? new URL(API_BASE_URL).origin + url : url
}
