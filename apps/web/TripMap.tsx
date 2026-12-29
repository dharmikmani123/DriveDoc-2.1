import { t, lang } from './i18n'
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { stations } from './Tools'
export default function TripMap({
  stops,
  line,
  caseCount,
}: {
  stops?: typeof stations
  line?: [number, number][]
  caseCount?: number
}) {
  const language = lang()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const map = L.map(ref.current!, { scrollWheelZoom: false, attributionControl: false })
    const polyline = L.polyline(
      line || [
        [13.08, 80.27],
        [12.61, 80.2],
        [12.55, 80.21],
        [12.16, 79.95],
        [11.94, 79.81],
      ],
      { color: '#007666' },
    ).addTo(map)
    map.fitBounds(polyline.getBounds(), { padding: [22, 22] })
    if (caseCount)
      L.circleMarker([12.55, 80.21], { color: '#663b13', fillColor: '#ffb547', fillOpacity: 1 })
        .addTo(map)
        .bindTooltip('KM 56 · ' + caseCount + ' ' + t('cases'), { permanent: true })
    for (const s of stops || [])
      L.circleMarker(s.point as [number, number], {
        color: '#412a08',
        fillColor: '#ffb547',
        fillOpacity: 1,
      })
        .addTo(map)
        .bindTooltip(s.name, { permanent: true })
    return () => {
      map.remove()
    }
  }, [stops, line, caseCount, language])
  return <div aria-label={t('Schematic sample route')} ref={ref} style={{ height: 320 }} />
}
