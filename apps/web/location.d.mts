import type * as Leaflet from 'leaflet'
export type Lang = 'en' | 'ta' | 'te'
export type Fix = { lat: number; lng: number; accuracy?: number; time?: number }
export function parsePoint(input: string): Fix | null
export function valid(lat: number, lng: number): boolean
export type Stop = {
  id: string
  lat: number
  lon: number
  name: string
  kind: 'fuel' | 'ev'
  at: number
  offset: number
}
export function mountLocation(
  root: HTMLElement,
  L: typeof Leaflet,
  options?: {
    lang?: Lang
    nearby?: (point: number[], signal: AbortSignal) => Promise<Stop[]>
    onChange?: (p: Fix | null) => void
  },
): {
  clearPoint(): void
  stations(stops: Stop[]): void
  focus(stop: Stop): void
  route(line: GeoJSON.LineString | null): void
  language(lang: Lang): void
  dispose(): void
}
