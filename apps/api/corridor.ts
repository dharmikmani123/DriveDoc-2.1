export type XY = [number, number]
// Local planar projection in kilometres. This is a proximity estimate, never a road detour.
function project(p: XY, a: XY, b: XY) {
  const scale = 111.32 * Math.cos((a[1] * Math.PI) / 180)
  const dx = (b[0] - a[0]) * scale,
    dy = (b[1] - a[1]) * 111.32
  const x = (p[0] - a[0]) * scale,
    y = (p[1] - a[1]) * 111.32
  const t = Math.min(1, Math.max(0, (dx * x + dy * y) / (dx * dx + dy * dy || 1)))
  return { offset: Math.hypot(x - dx * t, y - dy * t), t, length: Math.hypot(dx, dy) }
}
// Keep prominent bends and bound the outbound query independently of GPS resolution.
export function corridor(points: XY[]) {
  const keep = new Set([0, points.length - 1])
  function segment(i: number, j: number) {
    let worst = 0.08,
      k = i
    for (let n = i + 1; n < j; n++) {
      const gap = project(points[n], points[i], points[j]).offset
      if (gap > worst) {
        worst = gap
        k = n
      }
    }
    return { i, j, k, worst }
  }
  const parts = [segment(0, points.length - 1)]
  while (keep.size < 140 && parts.length) {
    const { i, j, k } = parts.sort((a, b) => a.worst - b.worst).pop()!
    if (k === i) continue
    keep.add(k)
    parts.push(segment(i, k), segment(k, j))
  }
  return [...keep].sort((a, b) => a - b).map((i) => points[i])
}
type Raw = {
  type: string
  id: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags?: Record<string, string>
}
export function rankStops(rows: Raw[], path: XY[], km: number) {
  const seen = new Set<string>()
  return rows
    .slice(0, 600)
    .flatMap((row) => {
      const { lat, lon } = row.center || row
      const kind = row.tags?.amenity
      if (
        typeof lat !== 'number' ||
        typeof lon !== 'number' ||
        !Number.isFinite(lat + lon) ||
        Math.abs(lat) > 90 ||
        Math.abs(lon) > 180 ||
        !['fuel', 'charging_station'].includes(kind || '')
      )
        return []
      const id = row.type + '/' + row.id
      if (seen.has(id)) return []
      seen.add(id)
      let offset = Infinity,
        along = 0,
        length = 0
      for (let i = 0; i < Math.max(path.length - 1, 1); i++) {
        const s = project([lon, lat], path[i], path[i + 1] || path[i])
        if (s.offset < offset) {
          offset = s.offset
          along = length + s.t * s.length
        }
        length += s.length
      }
      if (offset > (path.length === 1 ? 4 : 1.6)) return []
      const name = String(row.tags?.name || row.tags?.brand || row.tags?.operator || '').slice(
        0,
        100,
      )
      return [
        {
          id,
          lat,
          lon,
          name,
          kind: kind === 'fuel' ? 'fuel' : 'ev',
          offset,
          at: length ? (km * along) / length : 0,
        },
      ]
    })
    .sort((a, b) => a.at - b.at || a.offset - b.offset)
}
