import { Store } from '@tauri-apps/plugin-store'
import JSEncrypt from 'jsencrypt'
import { normalizeApiBase } from './resourceMenu'

const STORE_FILE = 'resource-menu-credentials.json'
const STORE_KEY = 'development'
const FALLBACK_STORAGE_KEY = 'resource-menu-credentials'
const RSA_PUBLIC_KEY = 'MFwwDQYJKoZIhvcNAQEBBQADSwAwSAJBAKoda9SvdvUDvF8CFSlrnYIQqWe/TVxK0S6IzjWjS4PSIOgDI4zvzlclkOWdzXfDTlK/gHIGsIDFwqUPzjBn0v8CAwEAAQ=='

export interface ResourceCredentials {
  username: string
  password: string
}

export interface ResourceAuthSession {
  token: string
  refreshToken: string
  operateUserId: string
}

interface AuthResponse {
  retCode?: string | number
  retMsg?: string
  data?: {
    token?: string
    refreshToken?: string
    userId?: string | number
    operateUserId?: string | number
  }
}

function messageFromResponse(payload: AuthResponse): string {
  return payload.retMsg || '开发环境登录失败。'
}

function encrypt(value: string): string {
  const rsa = new JSEncrypt()
  rsa.setPublicKey(RSA_PUBLIC_KEY)
  const result = rsa.encrypt(value)
  if (!result) throw new Error('登录加密失败。')
  return result
}

async function postAuth(path: string, body: Record<string, unknown>, fetchImpl: typeof fetch): Promise<AuthResponse> {
  const response = await fetchImpl(`${normalizeApiBase(body.baseUrl as string)}${path}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'poit-cloud-src-client': 'poit-management',
    },
    body: JSON.stringify(body.payload),
  })
  if (!response.ok) throw new Error(`登录接口请求失败（HTTP ${response.status}）。`)
  const payload = await response.json() as AuthResponse
  if (String(payload.retCode ?? '0') !== '0') throw new Error(messageFromResponse(payload))
  return payload
}

export async function loginResourceUser(baseUrl: string, credentials: ResourceCredentials, fetchImpl: typeof fetch = fetch): Promise<ResourceAuthSession> {
  const username = credentials.username.trim()
  if (!username || !credentials.password) throw new Error('请输入开发环境账号和密码。')
  const payload = await postAuth('biz/user/account/login', {
    baseUrl,
    payload: {
      app: 'poit-management',
      appKey: '',
      version: 'string01',
      loginName: encrypt(username),
      pwd: encrypt(credentials.password),
    },
  }, fetchImpl)
  const token = payload.data?.token?.trim() || ''
  const refreshToken = payload.data?.refreshToken?.trim() || ''
  const operateUserId = String(payload.data?.operateUserId ?? payload.data?.userId ?? '').trim()
  if (!token || !refreshToken || !/^\d+$/.test(operateUserId)) throw new Error('登录成功但没有返回完整的令牌、刷新令牌或操作人 ID。')
  return { token, refreshToken, operateUserId }
}

export async function refreshResourceToken(baseUrl: string, session: ResourceAuthSession, fetchImpl: typeof fetch = fetch): Promise<ResourceAuthSession> {
  const payload = await postAuth('biz/user/token/refresh', {
    baseUrl,
    payload: {
      app: 'poit-management',
      appKey: '',
      version: 'string01',
      operateUserId: Number(session.operateUserId),
      token: session.token.trim(),
      refreshToken: session.refreshToken.trim(),
    },
  }, fetchImpl)
  const refreshed = payload.data?.token?.trim() || ''
  const refreshToken = payload.data?.refreshToken?.trim() || ''
  if (!refreshed || !refreshToken) throw new Error('令牌刷新接口没有返回完整令牌。')
  return { token: refreshed, refreshToken, operateUserId: session.operateUserId }
}

export async function loadResourceCredentials(): Promise<ResourceCredentials | null> {
  try {
    const store = await Store.load(STORE_FILE)
    const credentials = await store.get<ResourceCredentials>(STORE_KEY)
    if (credentials?.username && credentials.password) return credentials
  } catch {
    // 浏览器预览或插件不可用时回退到当前应用的 localStorage。
  }
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY)
    if (!raw) return null
    const credentials = JSON.parse(raw) as ResourceCredentials
    return credentials.username && credentials.password ? credentials : null
  } catch {
    return null
  }
}

export async function saveResourceCredentials(credentials: ResourceCredentials): Promise<void> {
  const value = { username: credentials.username.trim(), password: credentials.password }
  try {
    const store = await Store.load(STORE_FILE)
    await store.set(STORE_KEY, value)
    return
  } catch {
    // 浏览器预览或插件不可用时回退到当前应用的 localStorage。
  }
  localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(value))
}

export async function clearResourceCredentials(): Promise<void> {
  try {
    const store = await Store.load(STORE_FILE)
    await store.delete(STORE_KEY)
  } catch {
    // 浏览器预览或插件不可用时继续清理 localStorage。
  }
  try { localStorage.removeItem(FALLBACK_STORAGE_KEY) } catch { /* ignore unavailable storage */ }
}
