import type { Lang } from './language'
import { copy } from './translations'
export const lang = () => document.documentElement.lang as Lang
export function t(key: string) {
  const code = lang()
  return code === 'en' ? key : (copy[key]?.[code === 'ta' ? 0 : 1] ?? key)
}
