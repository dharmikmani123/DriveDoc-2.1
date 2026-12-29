# DriveDoc 2.1 knowledge base

[Project README](../README.md) · [Interactive graph](knowledge-graph.html) · [Graph data](knowledge-graph.json) · [API reference](API.md) · [Migration and rollback](UPGRADE.md)

DriveDoc combines a public roadside location card, a trip planner, a private vehicle garage and a simulated dispatch workflow. **No case sends real assistance.** Use invented information in the shared demo. The help page opens the device dialler or share sheet only when requested.

## Find the right entry point

| I want to… | Start here | Follow the code |
| --- | --- | --- |
| Explain my location without signing in | `/help` | [HTML](../apps/web/static/help.html) → [card builder](../apps/web/help.ts) → [offline cache](../apps/web/static/sw.js) |
| Plan a journey using my own coordinates | `/trip` → My route | [Planner](../apps/web/Planner.tsx) → [LocationPanel](../apps/web/LocationPanel.tsx) → [map logic](../apps/web/location.mjs) → [directions](../apps/api/trip.ts) |
| Practice with fictional stops and road times | `/trip` → Sample trip | [Sample component](../apps/web/Tools.tsx) → [schematic](../apps/web/TripMap.tsx) |
| Manage a personal vehicle or renewal | `/account` → `/garage` | [Forms](../apps/web/Tools.tsx) → [file and vehicle handlers](../apps/api/files.ts) |
| Describe a symptom | `/spanner` | [Picker and AI form](../apps/web/Tools.tsx) → [shared rules](../packages/contracts/index.ts) → [optional adapter](../apps/api/files.ts) |
| Coordinate a simulated breakdown | `/demo`, `/ops`, `/jobs` | [Workspace](../apps/web/Cases.tsx) → [incident rules](../apps/api/incidents.ts) → [database](../apps/api/models.ts) |
| Inspect a limited shared view | `/status#…` | [Shared view](../apps/web/Cases.tsx) → [token check](../apps/api/incidents.ts) |
| Change navigation, animation or languages | `/` | [Shell](../apps/web/main.tsx) · [Scene](../apps/web/Scene.tsx) · [Language preference](../apps/web/language.ts) |
| Find speed, illustrative soot estimates or the film | `/tools`, `/about` | [Other screens](../apps/web/Tools.tsx) |

## Run and upgrade

Use the project root with Node.js 22.14 or newer, npm and local MongoDB. The supported local setup and configuration table are in the [README](../README.md). For a fresh development install, run `npm.cmd ci` and `npm.cmd run demo`. Demo builds, prepares four accounts and starts the application. For an existing seeded installation, rebuild and restart without reseeding.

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
- [server.js](../server.js) loads the compiled API. [start.ts](../apps/api/start.ts) serves approved public assets, browser routes, HTTP endpoints and Socket.IO. `/live` checks the process. `/ready` checks the database and index initialization.
- Version 2.1 adds a route method and changes browser assets. It introduces no database migration. Preserve the existing private directory, session secret and database. Do not run reset as part of an upgrade.
- Keep the old `public` and `.legacy` trees outside the served application. For older uploads, follow [offline inventory and recovery](UPGRADE.md). Back up the database and matching file directory together before a deployment or rollback.

## Location and provider boundaries

| Action | What leaves the page | Failure behavior |
| --- | --- | --- |
| Fill a card on `/help` | No card contents go to the DriveDoc API. Copy or share explicitly sends text to the clipboard or chosen app. | Type a landmark, road and direction if GPS fails. |
| Open the planner map, start GPS or set a pin | The browser requests visible tiles from OpenStreetMap. The viewed area can be inferred from tile IDs. | Tile failure shows a retry control. The numeric pin and manual calculator still work. |
| Find fuel and EV stops | The browser sends a rounded point to Overpass. The radius is 4 km and the result limit is 40. | An empty result, a provider error and throttling have different messages. No availability or road access is guaranteed. |
| Get driving route | The browser sends two exact points to DriveDoc. The server passes them to OpenRouteService with its private key. | Missing key, invalid input, throttling and failed requests leave manual distance available. |
| Check current temperatures | The server requests two fixed city readings from Open-Meteo when enabled. | The dated sample stays labelled. |
| Request an AI observation | With consent, an authenticated request sends text and an optional close-up to the server. It forwards allowlisted symptom words and an optional re-encoded image to Gemini. | The editable symptom picker works independently. The keyword list for provider input currently uses English. |

### Trace a trip

1. The planner starts with location off. Enter `13.0827, 80.2707` for a Chennai example or `17.385, 78.4867` for Hyderabad. Input and Leaflet points use **latitude, longitude**. GeoJSON and the POST body use **longitude, latitude**.
2. GPS readings include a timestamp and reported accuracy. At 30 seconds a reading becomes stale. Refresh it or set a manual pin. Hiding the page stops the watch. Leaving the planner also disconnects the observer, clears the timer and aborts requests.
3. Nearby search rounds the point to three decimal places. The result caption retains the submitted point and retrieval time even when GPS moves. The normal cooldown is 10 seconds and HTTP 429 extends it to 60 seconds. A GPS update alone never starts a search.
4. The driving route uses the submitted point as a snapshot. A successful response supplies a GeoJSON LineString and kilometres from the provider. Leaflet fits its bounds. Editing the destination or changing the manual start clears the route. The previous manual distance is retained. No straight-line ETA is inferred.
5. Litre Lens calculates litres as kilometres divided by km/L, then multiplies by the price per litre. With 240 km, 15 km/L and ₹100/L the result is 16 L and ₹1,600. Tolls are excluded.
6. The Sample trip switch opens a separate fictional itinerary. Switching views unmounts the planner. Save any figures you need first. The demonstration setting `DEMO_ROUTING` only affects simulated road times.

The 2.0 planner drew a schematic in a 320 px container with no street layer. The new location panel lazy-loads Leaflet CSS, uses a responsive map and observes size changes. The server allows the tile host for images and Overpass for connections. The help cache contains neither. Review the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/) and [routing endpoint migration](https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912) before deploying at scale.

## Identity and data ownership

[Configuration](../apps/api/config.ts) scopes storage to the database name. Local development defaults to `drivedoc_demo`. The deployment guard requires `drivedoc_live` and an HTTPS origin in production. Use a private session secret and keep provider credentials out of client builds.

| Record | Owner and lifespan | Invariant |
| --- | --- | --- |
| User and session | Registered driver or seeded demo identity. Session lifetime is eight hours. | Read `GET /api/v1/session` for CSRF. Login rotates the session. Send the current token and matching origin on mutations. |
| Vehicle and garage document | Signed-in driver | MongoDB stores metadata. Private bytes live under the database-specific private directory. An owner can mark renewal or delete the copy. |
| Incident | Demo driver, owning operator and authorized responders | One conditional write changes status, version and timeline. Only the latest 100 events are retained. |
| CaseMessage | Authorized case participants | Each case has unique message IDs and sequence numbers. A retry reuses the same message ID and content. |
| Case attachment | Scope follows current case access | Downloads require authorization. Production uploads await review. A public URL cannot be used to retrieve the file. |
| Shared status | Anyone holding a valid token | The database stores a digest. The public response contains status, update time and expiry. Revoke or wait ten minutes. |

Garage uploads accept a single matching PDF, JPEG or PNG up to 5 MiB. Expiry uses the calendar date in India. Reminders are visible in the app. There is no external notification or certificate verification service.

## Run the simulation

Use separate contexts for `driver`, `desk`, `ravi` and `nila`. Registration creates a personal driver account. The seeded driver is the one that can open a simulated case.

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

The [scene](../apps/web/Scene.tsx) samples distance along the same curved lane as the car. The [wheel component](../apps/web/RollingWheel.tsx) steers the front hubs around Y. Each axle rotates around local X by `−distance / radius` radians. Radius is 0.36 scene units. Reversing along the path reverses rotation. Camera-only movement contributes no distance. Reduced motion and unavailable WebGL use a static poster. The scene renders on demand. On resume the effect must explicitly request a new frame or the car can remain paused. A Chrome frame comparison confirmed that motion stopped and resumed, and replay restarted the full scene. [Two-sided wheel inspection](screens/wheels.webm) shows the isolated production wheel component moving one revolution, pausing and reversing.

## Troubleshooting

| Symptom | First checks |
| --- | --- |
| Web page works but API returns 503 | Compare `/live` and `/ready`. Check MongoDB, the URI database name and index initialization. |
| A mutation returns 403 | Check hostname and port against ORIGIN, then reload the session. Confirm the current role and case membership. |
| Planner has no streets | Open the map or set a pin. Inspect the tile request, its hostname and the response CSP. Restart the server after a rebuild. Sample trip deliberately uses a schematic. |
| No driving route button | Inspect `GET /api/v1/trip/providers`. Configure ORS_API_KEY on the server, restart and check again. Manual distance requires no key. |
| No nearby stations | Verify the displayed search point, GPS freshness and provider status. Wait for the cooldown and search explicitly again. |
| Operator cannot assign | Take the case, confirm the location as the driver and check eligibility and the current version. |
| A document stays in review | Inspect the quarantine process and matching file store. Production release needs an operational scanning and review process. |
| Offline help shows an earlier translation | Reopen online on the same origin and wait for the service worker update. Confirm the active cache version. |

## Verification record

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
