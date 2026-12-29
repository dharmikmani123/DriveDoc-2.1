export const languageNames = { en: 'English', ta: 'தமிழ்', te: 'తెలుగు' }
export type Lang = keyof typeof languageNames
export function readLanguage(): Lang {
  try {
    const choice = localStorage.getItem('dd-language')
    if (choice === 'ta' || choice === 'te') return choice
  } catch {
    /* Storage may be unavailable in private browsing. */
  }
  return 'en'
}
export function activate(lang: Lang) {
  document.documentElement.lang = lang
  try {
    localStorage.setItem('dd-language', lang)
  } catch {
    /* The active language still works in memory. */
  }
}
export const locale = () => (document.documentElement.lang || 'en') + '-IN'
