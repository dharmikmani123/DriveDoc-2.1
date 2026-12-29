import { useEffect, useRef } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './location.css'
import { mountLocation, type Lang, type Fix } from './location.mjs'

// Lazy-load in the existing trip planner. Do not import in the offline help entry.
export default function LocationPanel({
  lang,
  onChange,
  line,
}: {
  lang: Lang
  onChange: (p: Fix | null) => void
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
    const mounted = mountLocation(root.current, L, { onChange: (p) => report.current?.(p) })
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
  return <div ref={root} />
}
