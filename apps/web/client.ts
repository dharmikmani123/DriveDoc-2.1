import { locale } from './language'
import type { Actor } from '../../packages/contracts'
export type Session = { actor?: Actor; csrf: string; demo: boolean }
export let csrf = ''
export async function api<T = unknown>(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  key?: string,
  signal?: AbortSignal,
): Promise<T> {
  const form = body instanceof FormData
  const headers: Record<string, string> = { 'X-CSRF': csrf }
  if (!form && body !== undefined) headers['Content-Type'] = 'application/json'
  if (key) headers['Idempotency-Key'] = key
  const timeout = AbortSignal.timeout(path === '/trip/stops' ? 26000 : 21000)
  const r = await fetch('/api/v1' + path, {
    method,
    headers,
    body: form ? body : JSON.stringify(body),
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const result = await r.json().catch(() => ({ error: 'Server unavailable' }))
  if (!r.ok) throw Object.assign(Error(result.error || 'Connection error'), { status: r.status })
  if (path === '/session') csrf = result.csrf
  return result
}
export const format = (n: number) =>
  new Date(n).toLocaleString(locale(), {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }) + ' IST'
export const simulation = 'Simulation · No real assistance will be sent'
export const errorText = (e: unknown) =>
  e instanceof TypeError || e instanceof DOMException
    ? 'Check your connection'
    : e instanceof Error
      ? e.message
      : 'Check your connection'
