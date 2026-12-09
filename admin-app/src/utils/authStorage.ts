/** 攒碳独立 token key；议价实例与原后台隔离，避免同域串票 */
const APP_MODE = import.meta.env.VITE_APP_MODE || 'admin'
const isBargain = APP_MODE === 'bargain'

export const TOKEN_KEY = isBargain ? 'zt_bargain_token' : 'zt_token'
export const USER_KEY = isBargain ? 'zt_bargain_user' : 'zt_user'
export const AUTH_CHANGED_EVENT = isBargain ? 'zt-bargain-auth-changed' : 'zt-auth-changed'
/** 历史 key，仅原后台读兼容 */
export const LEGACY_TOKEN_KEY = 'token'
export const LEGACY_USER_KEY = 'user'

export function getToken(): string | null {
  if (isBargain) {
    return localStorage.getItem(TOKEN_KEY)
  }
  return localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_KEY)
}

export function setAuth(token: string, user: unknown) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT))
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
  if (!isBargain) {
    localStorage.removeItem(LEGACY_TOKEN_KEY)
    localStorage.removeItem(LEGACY_USER_KEY)
  }
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT))
}

export function getUserRaw(): string | null {
  if (isBargain) {
    return localStorage.getItem(USER_KEY)
  }
  return localStorage.getItem(USER_KEY) || localStorage.getItem(LEGACY_USER_KEY)
}
