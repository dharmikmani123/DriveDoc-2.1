import { translate } from './strings.mjs'

export const valid = (lat, lng) =>
  Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180
export function parsePoint(input) {
  const parts = input.trim().split(/\s*,\s*/)
  if (parts.length !== 2 || !parts.every((x) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x))) return null
  const [lat, lng] = parts.map(Number)
  return valid(lat, lng) ? { lat, lng } : null
}
export function mountLocation(root, L, { lang = 'en', onChange = () => {} } = {}) {
  root.classList.add('dd-loc')
  root.innerHTML = `
   <div class="dd-pane">
    <h2 data-t="title"></h2><p data-t="intro"></p>
    <div class="dd-buttons"><button type="button" id="dgps" class="dd-main"></button><button type="button" id="dmap"></button></div>
    <div class="dd-read" role="status"><strong id="dstate"></strong><output id="dpoint"></output><div id="dtime"></div></div>
    <details><summary data-t="manual"></summary><form><label><span data-t="coordinates"></span><input placeholder="12.9700, 80.2400" required maxlength="60" autocomplete="off"></label><button data-t="pin"></button><div role="alert" id="dbad"></div></form></details>
    <button type="button" id="dstops" data-t="search" disabled></button>
    <p class="dd-note" data-t="consent"></p>
   </div>
   <div class="dd-right"><div class="dd-frame"><div class="dd-canvas"></div><div class="dd-start"><span aria-hidden="true">⌖</span><b data-t="mapLabel"></b></div></div>
   <div class="dd-tile" hidden><span role="alert" data-t="offline"></span> <button type="button" data-t="retry"></button></div>
   <div class="dd-results" role="status"></div><ol></ol></div>`
  const q = (x) => root.querySelector(x),
    t = (k) => translate(lang, k)
  let map,
    tiles,
    dot,
    ring,
    markers,
    point,
    watch = null,
    generation = 0,
    dead = false,
    follow = true
  let routeLayer,
    searchTime = 0
  let error = false,
    bad = false,
    request,
    results = [],
    message = '',
    origin,
    cooldown = 0,
    partial = false
  const now = () => Date.now()
  function render() {
    root.lang = lang
    root.querySelectorAll('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t)))
    q('.dd-canvas').setAttribute('aria-label', t('mapLabel'))
    q('#dgps').textContent = t(watch === null ? 'follow' : 'stop')
    q('#dmap').textContent = t(map ? 'center' : 'map')
    q('#dbad').textContent = bad ? t('bad') : ''
    const stale = point?.time != null && now() - point.time >= 30000
    q('#dstate').textContent = t(
      error
        ? 'error'
        : watch !== null && !point?.time
          ? 'wait'
          : !point
            ? 'idle'
            : point.time == null
              ? 'selected'
              : stale
                ? 'stale'
                : watch === null
                  ? 'last'
                  : 'fresh',
    )
    q('#dpoint').textContent = point ? point.lat.toFixed(5) + ', ' + point.lng.toFixed(5) : ''
    q('#dtime').textContent =
      point?.time != null
        ? '±' +
          Math.ceil(point.accuracy) +
          ' m · ' +
          new Date(point.time).toLocaleTimeString(lang + '-IN')
        : ''
    q('#dstops').disabled = !point || !!request || now() < cooldown || stale
    q('.dd-results').textContent = message
      ? t(message) +
        (origin ? ' · ' + origin : '') +
        (searchTime
          ? ' · OpenStreetMap / Overpass · ' + new Date(searchTime).toLocaleTimeString(lang + '-IN')
          : '')
      : ''
    for (const [selector, key] of [
      ['.leaflet-control-zoom-in', 'zoomIn'],
      ['.leaflet-control-zoom-out', 'zoomOut'],
    ]) {
      const el = q(selector)
      if (el) {
        el.title = t(key)
        el.setAttribute('aria-label', t(key))
      }
    }
  }
  function draw() {
    if (!map || !point) return
    const xy = [point.lat, point.lng]
    if (!dot)
      dot = L.circleMarker(xy, {
        radius: 8,
        weight: 3,
        color: '#fff',
        fillColor: '#05695c',
        fillOpacity: 1,
      }).addTo(map)
    dot.setLatLng(xy)
    if (ring) ring.remove()
    if (point.accuracy)
      ring = L.circle(xy, {
        radius: point.accuracy,
        color: '#047867',
        weight: 1,
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(map)
    dot.bringToFront()
    if (follow) map.setView(xy, Math.max(15, map.getZoom()), { animate: false })
  }
  function fallback() {
    q('.dd-tile').hidden = false
  }
  function open() {
    if (map) {
      follow = true
      draw()
      return
    }
    if (!L) {
      fallback()
      return
    }
    q('.dd-start').hidden = true
    map = L.map(q('.dd-canvas'), {
      scrollWheelZoom: false,
      zoomAnimation: false,
      fadeAnimation: false,
    }).setView(point ? [point.lat, point.lng] : [21, 79], point ? 15 : 4)
    tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    })
    tiles.on('loading', () => {
      partial = false
    })
    tiles.on('tileerror', () => {
      partial = true
      fallback()
    })
    tiles.on('load', () => {
      if (!partial) q('.dd-tile').hidden = true
    })
    tiles.addTo(map)
    markers = L.layerGroup().addTo(map)
    map.on('dragstart', () => {
      follow = false
    })
    map.on('click', (e) => {
      const { lat, lng } = e.latlng.wrap()
      select({ lat, lng })
    })
    draw()
    render()
  }
  const size = new ResizeObserver(() => map?.invalidateSize({ pan: false }))
  size.observe(q('.dd-canvas'))
  function stop() {
    generation++
    if (watch !== null) navigator.geolocation?.clearWatch(watch)
    watch = null
    render()
  }
  function resetSearch() {
    searchTime = 0
    request?.abort()
    request = null
    results = []
    message = ''
    origin = ''
    q('ol').replaceChildren()
    markers?.clearLayers()
  }
  function select(p) {
    stop()
    resetSearch()
    error = bad = false
    point = p
    follow = true
    if (!map) open()
    else draw()
    render()
    onChange({ ...point })
  }
  function gps() {
    if (watch !== null) {
      stop()
      return
    }
    if (!isSecureContext || !navigator.geolocation) {
      error = true
      render()
      return
    }
    follow = true
    error = bad = false
    point = null
    onChange(null)
    dot?.remove()
    dot = null
    ring?.remove()
    ring = null
    resetSearch()
    const id = ++generation
    const fail = () => {
      if (id === generation && !dead) {
        error = true
        stop()
      }
    }
    try {
      watch = navigator.geolocation.watchPosition(
        ({ coords, timestamp }) => {
          if (dead || id !== generation) return
          const { latitude: lat, longitude: lng, accuracy } = coords
          if (
            !valid(lat, lng) ||
            !Number.isFinite(accuracy) ||
            accuracy < 0 ||
            !Number.isFinite(timestamp)
          )
            return fail()
          if (point?.time > timestamp) return
          point = { lat, lng, accuracy, time: timestamp }
          if (!map) open()
          else draw()
          render()
          onChange({ ...point })
        },
        fail,
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
      )
    } catch {
      fail()
    }
    render()
  }
  function showResults() {
    q('ol').replaceChildren()
    markers?.clearLayers()
    for (const p of results) {
      const label = [t(p.kind), p.name].filter(Boolean).join(' · ')
      const li = document.createElement('li'),
        b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      b.onclick = () => {
        follow = false
        map?.setView(p.xy, 16, { animate: false })
      }
      li.append(b)
      q('ol').append(li)
      if (map) {
        const el = document.createElement('span')
        el.textContent = label
        L.circleMarker(p.xy, {
          radius: 7,
          weight: 2,
          fillOpacity: 1,
          color: '#fff',
          fillColor: p.kind === 'fuel' ? '#be5410' : '#305fc0',
        })
          .bindTooltip(el)
          .addTo(markers)
      }
    }
  }
  async function search() {
    if (!point || request || now() < cooldown || (point.time != null && now() - point.time >= 30000))
      return
    resetSearch()
    const a = point.lat.toFixed(3),
      b = point.lng.toFixed(3)
    origin = a + ', ' + b
    message = 'busy'
    cooldown = now() + 10000
    const ctl = (request = new AbortController()),
      timer = setTimeout(() => ctl.abort(), 15000)
    render()
    try {
      const data =
        '[out:json][timeout:10];nwr["amenity"~"^(fuel|charging_station)$"](around:4000,' +
        a +
        ',' +
        b +
        ');out center 40;'
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        body: new URLSearchParams({ data }),
        signal: ctl.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (res.status === 429) {
        if (request === ctl) {
          message = 'limited'
          cooldown = now() + 60000
        }
        return
      }
      if (!res.ok) throw Error('provider')
      const payload = await res.json()
      if (dead || request !== ctl) return
      if (!Array.isArray(payload.elements) || payload.remark) throw Error('data')
      results = payload.elements
        .flatMap((e) => {
          const { lat, lon } = e.center || e
          if (!valid(lat, lon) || !['fuel', 'charging_station'].includes(e.tags?.amenity)) return []
          return [
            {
              xy: [lat, lon],
              name: String(e.tags.name || '').slice(0, 100),
              kind: e.tags.amenity === 'fuel' ? 'fuel' : 'charge',
            },
          ]
        })
        .slice(0, 40)
      searchTime = now()
      message = results.length ? 'result' : 'empty'
      showResults()
      if (map && results.length) {
        follow = false
        map.fitBounds([[+a, +b], ...results.map((p) => p.xy)], {
          padding: [28, 28],
          maxZoom: 15,
          animate: false,
        })
      }
    } catch {
      if (request === ctl) message = 'failed'
    } finally {
      clearTimeout(timer)
      if (request === ctl) {
        request = null
        render()
      }
    }
  }
  q('#dgps').onclick = gps
  q('#dmap').onclick = open
  q('.dd-tile button').onclick = () => {
    if (tiles) tiles.redraw()
    else open()
  }
  q('form').onsubmit = (e) => {
    e.preventDefault()
    const p = parsePoint(q('input').value)
    if (p) select(p)
    else {
      bad = true
      render()
    }
  }
  q('#dstops').onclick = search
  const hide = () => {
    if (document.hidden) stop()
  }
  document.addEventListener('visibilitychange', hide)
  window.addEventListener('pagehide', stop)
  let staleBefore = false
  const tick = setInterval(() => {
    const stale = point?.time != null && now() - point.time >= 30000
    if (stale !== staleBefore || (cooldown && now() >= cooldown)) {
      staleBefore = stale
      if (now() >= cooldown) cooldown = 0
      render()
    }
  }, 1000)
  render()
  return {
    route(geometry) {
      routeLayer?.remove()
      routeLayer = null
      if (!geometry) return
      if (!map) open()
      follow = false
      routeLayer = L.geoJSON(geometry, { style: { color: '#006459', weight: 6, opacity: 0.9 } }).addTo(
        map,
      )
      map.fitBounds(routeLayer.getBounds(), { padding: [24, 24], maxZoom: 16, animate: false })
    },
    language(next) {
      lang = next
      render()
      showResults()
    },
    dispose() {
      dead = true
      stop()
      request?.abort()
      clearInterval(tick)
      size.disconnect()
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', stop)
      map?.remove()
      root.replaceChildren()
      root.classList.remove('dd-loc')
    },
  }
}
