# DriveDoc 2.2 knowledge base

[Project README](../README.md) · [Interactive graph](knowledge-graph.html) · [Graph data](knowledge-graph.json) · [API reference](API.md) · [Migration and rollback](../DEPLOYMENT.md)

DriveDoc combines a public roadside location card, a trip planner, a private vehicle garage and a simulated dispatch workflow. **No case sends real assistance.** Use invented information in the shared demo. The help page opens the device dialler or share sheet only when requested.

## Find the right entry point

| I want to… | Start here | Follow the code |
| --- | --- | --- |
| Explain my location without signing in | `/help` | [HTML](../apps/web/static/help.html) → [card builder](../apps/web/help.ts) → [offline cache](../apps/web/static/sw.js) |
| Plan a journey between two cities | `/trip` | [Planner](../apps/web/Planner.tsx) → [Map](../apps/web/LocationPanel.tsx) → [Providers](../apps/api/trip.ts) → [Station ranking](../apps/api/corridor.ts) |
| Create a driver account | `/signup` | [Account](../apps/web/Tools.tsx) → [Register](../apps/api/start.ts) |
| Manage a personal vehicle or renewal | `/account` → `/garage` | [Forms](../apps/web/Tools.tsx) → [file and vehicle handlers](../apps/api/files.ts) |
| Describe a symptom | `/spanner` | [Form](../apps/web/Tools.tsx) → [Consent and image](../apps/api/files.ts) → [Gemini](../apps/api/gemini.ts) |
| Coordinate a simulated breakdown | `/demo`, `/ops`, `/jobs` | [Workspace](../apps/web/Cases.tsx) → [incident rules](../apps/api/incidents.ts) → [database](../apps/api/models.ts) |
| Inspect a limited shared view | `/status#…` | [Shared view](../apps/web/Cases.tsx) → [token check](../apps/api/incidents.ts) |
| Change navigation, animation or languages | `/` | [Shell](../apps/web/main.tsx) · [Scene](../apps/web/Scene.tsx) · [Language preference](../apps/web/language.ts) |
| Find GPS speed or the film | `/tools`, `/about` | [Other screens](../apps/web/Tools.tsx) |

## Run and upgrade

Use the project root with Node.js 24.24.0, npm and local PostgreSQL 17. The supported local setup and configuration table are in the [README](../README.md). For a fresh development install, run `npm.cmd ci` and `npm.cmd run demo`. After starting PostgreSQL, demo builds, migrates the schema, prepares four accounts and starts the application. For an existing seeded installation, rebuild and restart without reseeding.

```powershell
npm.cmd run build
npm.cmd start
```

The default origin is `http://localhost:3000`. To run a second local server while that port is occupied, set both values in its PowerShell session before starting.

```powershell
$env:PORT = '3100'
$env:ORIGIN = 'http://localhost:3100'
npm.cmd start
```

Both ports can serve the same `dist` folder and share the same database. Browser cookies for localhost can also cross ports. Use separate browser profiles for different roles. Restart old processes to load changed endpoints and response headers. Always open the exact configured origin.

- [Compilation](../scripts/compile.cjs) writes the server to `.server`. [Vite](../vite.config.ts) writes the main application to `dist`. The [help build](../scripts/help.cjs) bundles the standalone page separately.
- [server.js](../server.js) loads the compiled API. [start.ts](../apps/api/start.ts) serves approved public assets, browser routes, HTTP endpoints and Socket.IO. `/live` checks the process. `/ready` checks the runtime role, schema version and private bucket.
- Use a separate database and bucket for 2.2. Preserve all original 2.1 data in place. Follow the [SQL Editor instructions](../DEPLOYMENT.md#database-and-bucket).
- Keep the old `public` and `.legacy` trees outside the served application. For older uploads, follow [offline inventory and recovery](UPGRADE.md). Back up the database and matching file directory together before a deployment or rollback.

## Location and provider boundaries

The hosted preview disables external search, routing, forecasts, stations and Gemini. Visible map tiles are fetched by the browser. The table describes data flow when the optional local adapters are enabled.

| Action | What leaves the page | Failure behavior |
| --- | --- | --- |
| Fill a card on `/help` | No card contents go to the DriveDoc API. Copy or share explicitly sends text to the clipboard or chosen app. | Type a landmark, road and direction if GPS fails. |
| Open the planner map, start GPS or set a pin | The browser requests visible tiles from OpenStreetMap. The viewed area can be inferred from tile IDs. | Tile failure shows a retry control. The numeric pin and manual calculator still work. |
| Find fuel and EV stops | The server submits a rounded location (4 km radius) or a bounding box or simplified route (1.6 km corridor) to Overpass. | Empty, throttled and failed searches are distinct. Mapped stations have no availability guarantee. |
| Get driving route | City names go to Photon on submit. Selected coordinates go to OSRM or openrouteservice via DriveDoc. | A failed route leaves manual fuel inputs available. |
| Check temperatures | When enabled, the server sends the two selected endpoints rounded to two decimals to Open-Meteo. | The route remains usable. |
| Request an AI observation | With sign-in and consent, the server sends the entire description and optional re-encoded image to Gemini. | Errors leave the draft intact. Hazard flags show human help. |

### Trace a trip

1. The planner starts with location off. Enter `13.0827, 80.2707` for a Chennai example or `17.385, 78.4867` for Hyderabad. Input and Leaflet points use **latitude, longitude**. GeoJSON and the POST body use **longitude, latitude**.
2. GPS readings include a timestamp and reported accuracy. At 30 seconds a reading becomes stale. Refresh it or set a manual pin. Hiding the page stops the watch. Leaving the planner also disconnects the observer, clears the timer and aborts requests.
3. Nearby search rounds the point to three decimal places. The result caption retains the submitted point and retrieval time even when GPS moves. The normal cooldown is 10 seconds and HTTP 429 extends it to 60 seconds. A GPS update alone never starts a search.
4. The driving route uses the submitted point as a snapshot. A successful response supplies a GeoJSON LineString and kilometres from the provider. Leaflet fits its bounds. Editing the destination or changing the manual start clears the route. The previous manual distance is retained. No straight-line ETA is inferred.
5. Litre Lens calculates litres as kilometres divided by km/L, then multiplies by the price per litre. With 240 km, 15 km/L and ₹100/L the result is 16 L and ₹1,600. Tolls are excluded.
6. Station search uses a session-bound ID. The process retains only a simplified route for up to ten minutes. Stops are ordered by estimated position. Cross-road distances do not measure a driving detour. No route reaches the simulation.

The browser requests visible tiles from OpenStreetMap. All other trip calls use the same-origin API. See [provider setup](UPGRADE.md#22-provider-setup).

## Identity and data ownership

[Configuration](../apps/api/config.ts) scopes storage to the database name. Local development defaults to `drivedoc_demo`. The deployment guard checks the project reference, restricted PostgreSQL role, schema, HTTPS origin, private bucket, TLS and demo flag. Use a private session secret and keep provider credentials out of client builds.

| Record | Owner and lifespan | Invariant |
| --- | --- | --- |
| User and session | Registered driver or seeded demo identity. Session lifetime is eight hours. | Read `GET /api/v1/session` for CSRF. Login rotates the session. Send the current token and matching origin on mutations. |
| Vehicle and garage document | Signed-in driver | PostgreSQL stores metadata. Supabase stores production bytes under random keys. A persistent cleanup queue retries failed removals. Local files use a database-specific private directory. An owner can mark renewal or delete the copy. |
| Incident | Demo driver, owning operator and authorized responders | One conditional write changes status, version and timeline. Only the latest 100 events are retained. |
| CaseMessage | Authorized case participants | Each case has unique message IDs and sequence numbers. A retry reuses the same message ID and content. |
| Case attachment | Scope follows current case access | Downloads require authorization. Production uploads await review. A public URL cannot be used to retrieve the file. |
| Shared status | Anyone holding a valid token | The database stores a digest. The public response contains status, update time and expiry. Revoke or wait ten minutes. |

Garage uploads accept a single matching PDF, JPEG or PNG up to 5 MiB. Expiry uses the calendar date in India. Reminders are visible in the app. There is no external notification or certificate verification service.

## Run the simulation

Set `DEMO=true`, seed the local demo and restart before trying this workflow. Use separate contexts for `driver`, `desk`, `ravi` and `nila`. Registration creates a personal driver account. The seeded driver is the one that can open a simulated case.

```mermaid
stateDiagram-v2
    [*] --> received: submit
    received --> review: review
    review --> offered: offer
    offered --> review: expire or last decline
    offered --> accepted: accept
    accepted --> travel: depart
    travel --> arrived: arrive
    arrived --> resolved: resolve
    review --> unavailable: unavailable
    offered --> unavailable: unavailable
    received --> cancelled: cancel
    review --> cancelled: cancel
    offered --> cancelled: cancel
    accepted --> cancelled: cancel
    travel --> cancelled: cancel
```

The diagram shows the main path and closure options. The driver confirms the fictional landmark and carriageway before the operator can offer the case. The location must be under 15 minutes old. The desk can withdraw or reassign before arrival. A correction during an offer withdraws it. See the [complete action rules](API.md#actions).

- **Lost submission response** — The tab keeps the request key and exact body for a retry. The server checks the payload and deduplicates the same key for that driver.
- **Two responders accept** — Only one versioned write wins. Refresh after HTTP 409. A five-minute offer can expire without an acceptance.
- **Chat disconnects** — Socket.IO signals changes. HTTP fetches ordered pages after the last confirmed sequence. The workspace polls cases every five seconds and open chat every eight seconds.
- **Private export versus sharing** — The case driver can download the full JSON summary. Use a revocable status link for a limited view. Keep tokens and personal data out of screenshots and logs.

## Languages, offline help and motion

English, Tamil and Telugu use `en`, `ta` and `te`. The selector changes the document language and uses Indian formatting. Only the language choice goes to localStorage. The case retry body and optional symptom handoff use sessionStorage separately. The planner stores neither GPS traces nor routes in localStorage.

Update [main copy](../apps/web/translations.ts), [map strings](../apps/web/strings.mjs) and [independent help](../apps/web/help.ts) in their respective entries. Preserve enum values, IDs, user text and filenames. Browser-native controls, external responses and place names can use other languages. Tamil and Telugu copy still needs human review, especially on the help page.

The service worker uses `dd-help-v21` for `/help`, `/help.css`, `/help.js` and `/mark.svg`. Visit online and wait for installation before testing offline reload. The form is intentionally empty after reload. With JavaScript disabled the dialler links remain visible.

The [scene](../apps/web/Scene.tsx) advances at 3.6 units per second with elapsed frame time capped for stability. The roadway repeats every 120 units. The [wheel component](../apps/web/RollingWheel.tsx) rotates about local X using accumulated arc length divided by wheel radius. Scrolling moves the camera. Motion suspends outside the visible scene.

## Troubleshooting

| Symptom | First checks |
| --- | --- |
| Web page works but API returns 503 | Compare `/live` and `/ready`. Check schema v1, login permissions, pooler, TLS and private bucket. |
| A mutation returns 403 | Check hostname and port against ORIGIN, then reload the session. Confirm the current role and case membership. |
| Planner has no streets | Inspect tile request errors, network access and image CSP. The route geometry, fuel estimate and list remain independent. |
| Driving route disabled | Check `GET /api/v1/trip/providers` and the server configuration. Production uses manual and sample mode. Development can use explicit OSRM_URL and PHOTON_URL endpoints. |
| No nearby stations | Verify the displayed search point, GPS freshness and provider status. Wait for the cooldown and search explicitly again. |
| Operator cannot assign | Take the case, confirm the location as the driver and check eligibility and the current version. |
| A document stays in review | Inspect the quarantine process and matching file store. Production release needs an operational scanning and review process. |
| Offline help shows an earlier translation | Reopen online on the same origin and wait for the service worker update. Confirm the active cache version. |

## Verification for 2.2

The 2.2 branch is based on 2.1 commit `7c07049`. Windows checks use disposable PostgreSQL 17 databases and Chrome. The Node tests exercise authentication rotation, persisted sessions, isolated files, simulated assignment and chat, provider fallbacks and an HTTP double for private Storage. Playwright covers manual trip input, provider failures, GPS, offline help, signup, handoff and continuous motion.

The preview migration creates eight tables in a private schema. The server owns authorization. Incident state is a bounded JSONB timeline with indexed derived fields. Message sequence and client IDs prevent duplicate delivery. The server queues object cleanup before upload and during metadata deletion. Production files remain quarantined pending a separate review workflow. Never use real driver information in the preview.

A successful local suite cannot establish hosted readiness. See [release checks](../DEPLOYMENT.md#release-checks) and [the hosted verification script](../scripts/verify-preview.cjs).

## Historical verification record for 2.1

The local Windows run on 29 December 2026 used disposable databases and temporary private files for integration tests. [Fixtures](../tests/fixture.ts) disable live optional providers. Keep ports 32481 through 32484 free while testing.

| Check | Result and scope |
| --- | --- |
| `npm.cmd run lint` and `npm.cmd run typecheck` | Passed |
| `npm.cmd run build` | Passed. Vite reports dependency annotation warnings and a large lazy scene chunk of about 1.07 MB before compression. |
| `npm.cmd test` | 8 passed. Covers contracts, routing conversion and failure, migration, private files, case and chat rules, map state and wheel maths. |
| `npm.cmd run e2e` | 8 passed in Chrome. Includes 3D pause and resume, offline help, competing claims, restart recovery, private documents, GPS denial, manual fallback, stale and moving fixes, throttling, geometry and language changes. |
| Browser layout | Checked document width at 360, 390, 768 and 1440 px in all three languages on public screens and selected signed-in states. Reviewed light and dark screenshots. |
| Live street tiles | [Hyderabad](screens/hyderabad.jpg) loaded 16 tiles and [Chennai](screens/trip.jpg) loaded 12 during the check. Inputs were public city coordinates. |
| Offline knowledge graph | Checked search, group filters, connection navigation, mobile width and source paths. |

No automated test was skipped. Live ORS routing, live nearby inventory, external weather and AI responses, physical-device GPS, real phone calls, hosted deployment, full restore and a formal accessibility audit remain unverified. The simulation assumes a single server instance. Plan additional work before operating a real dispatch service.

## Maintain the graph

Open [knowledge-graph.html](knowledge-graph.html) directly in a browser. Start with [Trip planner](knowledge-graph.html#trip), [Incident lifecycle](knowledge-graph.html#cases), [Database](knowledge-graph.html#db) or [Test fixtures](knowledge-graph.html#verify). Select a neighbor to explore the next relationship. Search matches labels, descriptions and filenames.

The [JSON](knowledge-graph.json) contains 38 nodes and 75 directed relationships. Each node has a stable ID, label, group, source paths and explanation. Edges read as subject, relationship and object. The graph is a curated architecture reference. Edit the JSON when behavior or file paths change, then run the following from the root.

```powershell
node scripts/knowledge.cjs --write
node scripts/knowledge.cjs
```

The [validator](../scripts/knowledge.cjs) checks version alignment, unique IDs, endpoints, connectivity, source paths and the HTML data copy. It does not infer dependencies automatically.
