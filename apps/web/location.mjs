import { translate } from './strings.mjs'

export const valid = (lat, lng) =>
  Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180
export function parsePoint(input) {
  const parts = input.trim().split(/\s*,\s*/)
  if (parts.length !== 2 || !parts.every((x) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x)))
    return null
  const [lat, lng] = parts.map(Number)
  return valid(lat, lng) ? { lat, lng } : null
}
export function mountLocation(root, L, { lang = 'en', nearby, onChange = () => {} } = {}) {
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
   <div class="dd-right"><div class="dd-frame"><div class="dd-canvas"></div>
    <button type="button" id="dpick" data-t="pick" hidden></button>
    <div class="dd-picker" hidden>
      <span class="dd-target" aria-hidden="true"></span>
      <div class="dd-pickbar">
        <span data-t="pickHint"></span>
        <output id="dpreview"></output>
        <button type="button" id="dconfirm" class="dd-main" data-t="confirmSource"></button>
        <button type="button" id="dcancel" data-t="cancelPin"></button>
      </div>
    </div>
    <div class="dd-start"><span aria-hidden="true">⌖</span><b data-t="mapLabel"></b></div></div>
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
    follow = true,
    picking = false,
    centering = false
  let routeLayer,
    roadPois,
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
    if (follow && !picking) {
      centering = true
      try {
        map.setView(xy, Math.max(15, map.getZoom()), { animate: false })
      } finally {
        centering = false
      }
    }
  }
  // Map navigation is read-only. Only the confirmation button commits a source.
  function preview() {
    if (!picking) return
    const { lat, lng } = map.getCenter().wrap()
    q('#dpreview').textContent = lat.toFixed(5) + ', ' + lng.toFixed(5)
  }
  function pick(active) {
    picking = active
    q('#dpick').hidden = !map || picking
    q('.dd-picker').hidden = !picking
    if (picking) {
      follow = false
      preview()
      q('.dd-canvas').focus({ preventScroll: true })
    }
  }
  function cancelPin() {
    pick(false)
    q('#dpick').focus({ preventScroll: true })
  }
  function escapePin(e) {
    if (picking && e.key === 'Escape') cancelPin()
  }
  function fallback() {
    q('.dd-tile').hidden = false
  }
  function open(bounds) {
    if (map) {
      if (routeLayer) {
        map.fitBounds(routeLayer.getBounds(), { padding: [32, 32], maxZoom: 16, animate: false })
        return
      }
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
      scrollWheelZoom: true,
      doubleClickZoom: true,
      touchZoom: true,
      zoomAnimation: false,
      fadeAnimation: false,
    })
    if (bounds) map.fitBounds(bounds, { padding: [32, 32], maxZoom: 16, animate: false })
    else map.setView(point ? [point.lat, point.lng] : [21, 79], point ? 15 : 4)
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
    map.on('zoomstart', () => {
      if (!centering) follow = false
    })
    map.on('moveend', preview)
    map.on('click', (e) => {
      if (picking) map.panTo(e.latlng, { animate: false })
    })
    pick(false)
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
    pick(false)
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
    pick(false)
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
    if (
      !point ||
      request ||
      now() < cooldown ||
      (point.time != null && now() - point.time >= 30000)
    )
      return
    resetSearch()
    const a = point.lat.toFixed(3),
      b = point.lng.toFixed(3)
    origin = a + ', ' + b
    message = 'busy'
    cooldown = now() + 10000
    const ctl = (request = new AbortController()),
      timer = setTimeout(() => ctl.abort(), 25000)
    render()
    try {
      const list = await nearby([+b, +a], ctl.signal)
      if (dead || request !== ctl) return
      results = list.map((p) => ({
        xy: [p.lat, p.lon],
        name: p.name,
        kind: p.kind === 'fuel' ? 'fuel' : 'charge',
      }))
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
    } catch (e) {
      if (request === ctl) {
        message = e?.status === 429 ? 'limited' : 'failed'
        if (e?.status === 429) cooldown = now() + 60000
      }
    } finally {
      clearTimeout(timer)
      if (request === ctl) {
        request = null
        render()
      }
    }
  }
  q('#dpick').onclick = () => pick(true)
  q('#dcancel').onclick = cancelPin
  q('#dconfirm').onclick = () => {
    if (!picking) return
    const { lat, lng } = map.getCenter().wrap()
    if (!valid(lat, lng)) return
    select({ lat, lng })
    q('#dpick').focus({ preventScroll: true })
  }
  document.addEventListener('keydown', escapePin)
  q('#dgps').onclick = gps
  q('#dmap').onclick = () => open()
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
    clearPoint() {
      pick(false)
      stop()
      resetSearch()
      error = bad = false
      dot?.remove()
      ring?.remove()
      dot = ring = point = null
      q('input').value = ''
      render()
    },
    focus(stop) {
      if (!map) return
      follow = false
      map.setView([stop.lat, stop.lon], 16, { animate: false })
    },
    stations(list) {
      roadPois?.remove()
      if (!map || !list.length) return
      roadPois = L.layerGroup().addTo(map)
      for (const p of list) {
        const el = document.createElement('span')
        el.textContent = [t(p.kind === 'fuel' ? 'fuel' : 'charge'), p.name]
          .filter(Boolean)
          .join(' · ')
        L.circleMarker([p.lat, p.lon], {
          radius: 6,
          color: '#fff',
          weight: 2,
          fillOpacity: 1,
          fillColor: p.kind === 'fuel' ? '#c4530a' : '#215cda',
          bubblingMouseEvents: false,
        })
          .bindTooltip(el)
          .addTo(roadPois)
      }
    },
    route(geometry) {
      pick(false)
      routeLayer?.remove()
      routeLayer = null
      if (!geometry) return
      stop()
      resetSearch()
      render()
      if (!map) open(geometry.coordinates.map(([lng, lat]) => [lat, lng]))
      follow = false
      routeLayer = L.geoJSON(geometry, {
        style: { color: '#006459', weight: 6, opacity: 0.9 },
      }).addTo(map)
      routeLayer.eachLayer((layer) => (layer.options.bubblingMouseEvents = false))
      for (const [i, index] of [0, geometry.coordinates.length - 1].entries()) {
        const [lng, lat] = geometry.coordinates[index]
        L.circleMarker([lat, lng], {
          radius: 10,
          weight: 3,
          color: '#fff',
          fillOpacity: 1,
          fillColor: '#102e39',
          bubblingMouseEvents: false,
        })
          .bindTooltip(i ? 'B' : 'A', { permanent: true, direction: 'top' })
          .addTo(routeLayer)
      }
      map.fitBounds(routeLayer.getBounds(), { padding: [32, 32], maxZoom: 16, animate: false })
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
      document.removeEventListener('keydown', escapePin)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', stop)
      map?.remove()
      root.replaceChildren()
      root.classList.remove('dd-loc')
    },
  }
}
