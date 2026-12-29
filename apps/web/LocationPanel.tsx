import { api } from './client'
import { useEffect, useRef } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './location.css'
import { mountLocation, type Lang, type Fix, type Stop } from './location.mjs'

// Lazy-load in the existing trip planner. Do not import in the offline help entry.
export default function LocationPanel({
  lang,
  onChange,
  line,
  stops,
  focus,
  sourceEdit,
}: {
  lang: Lang
  onChange: (p: Fix | null) => void
  sourceEdit: number
  stops: Stop[]
  focus: Stop | null
  line: GeoJSON.LineString | null
}) {
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<ReturnType<typeof mountLocation> | null>(null)
  const report = useRef(onChange)
  useEffect(() => {
    report.current = onChange
  }, [onChange])
  useEffect(() => {
    if (!root.current) return
    const mounted = mountLocation(root.current, L, {
      nearby: async (point, signal) =>
        (await api<{ stops: Stop[] }>('/trip/stops', { point }, 'POST', undefined, signal)).stops,
      onChange: (p) => report.current?.(p),
    })
    panel.current = mounted
    return () => {
      mounted.dispose()
      panel.current = null
    }
  }, [])
  useEffect(() => {
    panel.current?.language(lang)
  }, [lang])
  useEffect(() => {
    panel.current?.route(line)
  }, [line])
  useEffect(() => {
    if (sourceEdit) panel.current?.clearPoint()
  }, [sourceEdit])
  useEffect(() => {
    panel.current?.stations(stops)
  }, [stops, line, lang])
  useEffect(() => {
    if (focus) panel.current?.focus(focus)
  }, [focus])
  return <div ref={root} />
}
