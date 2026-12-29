> **Historical reference.** For the 2.2 Supabase branch use [DEPLOYMENT.md](../DEPLOYMENT.md) and [the current README](../README.md). The database, billing and provider setup below describes earlier configurations.

# DriveDoc upgrade and release record

## 2.2 provider setup

Keep MongoDB, private files, session secret and your existing `.env`. Never copy real keys into the client or commit them. For a fresh install, copy `.env.example` to `.env` and choose `DEMO=false` for a personal workspace. Set `ENABLE_AI=true`, `GEMINI_API_KEY` and an available `GEMINI_MODEL` for Smart Spanner. Sign up, enter a non-sensitive observation, check the consent box and submit. A missing key produces a configuration message. Set `ENABLE_WEATHER=true` for current temperatures.

Run `npm.cmd ci`, `npm.cmd run build` and `npm.cmd start` from the extracted source folder with MongoDB running. Open http://localhost:3000/trip. Enter a city in each field. Verify the resolved places, road shape and distance. Check the Fuel and EV charging filters. A route can have no recorded chargers. Clear or edit the route to use manual fuel figures. The dispatch simulator stays separate and requires demo mode and seeded roles.

| Server setting | Expected endpoint |
| --- | --- |
| PHOTON_URL | Photon search endpoint including /api/ |
| OSRM_URL | OSRM base before /route/v1/driving. A configured ORS_API_KEY selects openrouteservice instead. |
| OVERPASS_URL | Overpass interpreter URL accepting a data query parameter |
| WEATHER_URL, WEATHER_API_KEY | Open-Meteo forecast endpoint and optional customer key |

Local development uses public demonstration services by default. When the default Overpass service fails, one retry can send the same search area or rounded location to overpass-api.de. A custom OVERPASS_URL disables the mirror. Throttling is respected. They may throttle, fail, or have limited geographic coverage. Production disables the default public routing, city and station URLs. Configure approved or self-hosted services and review tile and weather licensing before commercial traffic. Check [tile usage](https://operations.osmfoundation.org/policies/tiles/), [Photon](https://github.com/komoot/photon), [routing](https://routing.openstreetmap.de/), [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API) and [Open-Meteo terms](https://open-meteo.com/en/terms). Keep a single API instance for the session-bound route cache. Avoid recording location-bearing requests in proxy logs.

## 2.1 update · 29 December 2026

Read the [2.1 runbook and verification record](KNOWLEDGE_BASE.md) and [new route contract](API.md#driving-route-contract). Preserve the existing database and private files. Rebuild and restart the server so both the route adapter and map CSP take effect. No 2.0 schema changes or reset are required. The standalone cache is now `dd-help-v21`. The 2.0 record below describes the earlier migration and its original test results.

## 2.0 baseline

Reviewed 28 December 2026 on Windows with MongoDB 8.0.13, Node 24.24.0 and Chrome 159. The local rollback snapshot is under `.legacy/` and is excluded from builds and version control. Treat it and the original `public/` tree as private legacy material. Neither is an Express static directory. Preserve the original database and uploads separately. No original database records or upload contents were used as fixtures.

## URL migration

The 15 retained HTML paths redirect with HTTP 308. Unknown paths and the retired diagnostics return 404. The test column identifies a validation path. Browser coverage is listed below.

| Old URL | Replacement | Behavior | Test | Status |
| --- | --- | --- | --- | --- |
| /index.html | / | React landing, procedural car and static fallback | Four widths and WebGL fallback | Rebuilt |
| /emergency.html | /help | Phone links, local English/Tamil card, cached public shell | Cold load, denial, copy, offline | Rebuilt |
| /thank-you.html | /help | Removes automatic success page | Redirect | Retired confirmation |
| /services.html | /trip | Planning replaces unverified checkout | Redirect and planner | Checkout retired |
| /documents.html | /garage | Owner-scoped personal copies, renewals, vehicles | Isolation and expiry | Rebuilt |
| /chat.html | /demo | In-case chat and files | Four browser contexts | Rebuilt |
| /admin.html | /ops | Operator queue, map, ownership and offers | Review and claim | Rebuilt |
| /login.html | /account | Local password accounts and server sessions | Registration and revocation | Rebuilt |
| /weather.html | /trip | Sample weather and optional current readings | Timeout fixture | Replaced |
| /fuel.html | /trip | Litre Lens, stops, schematic and optional road distance | 240 km example | Rebuilt |
| /trafics.html | /trip | Synthetic EV stops with access and compatibility information | Redirect and CCS2 search | Rebuilt |
| /spanner.html | /spanner | Editable symptom summary and optional Gemini | Risk and outage | Rebuilt |
| /speed.html | /tools | Opt-in passenger GPS estimate | Redirect, device check pending | Limited |
| /soute.html | /tools | Labelled legacy assumptions | Redirect | Preserved estimate |
| /aboutus.html | /about | Silent highway inset | Poster, media inspection | Replaced |
| /test-api.html | 404 | Google Maps key diagnostic removed | HTTP assertion | Retired |

### Interfaces and dependencies

- The 1.0 REST surface was GET/POST `/api/documents`, DELETE `/api/documents/:id`, POST `/api/upload`, GET `/api/rooms`, GET `/api/messages`, GET `/api/stats`, POST `/api/chat`, POST `/api/directions` and GET `/api/traffic/:location`. Version 2 uses private files and the garage, scoped case lists and chat, Smart Spanner and the fixed trip adapter. The time-based traffic simulation and its midnight failure were retired. Missing scripts and background images were removed with the old page templates.
- Old socket inputs were join, message, send_file, typing and admin:reply. Outputs included message, receive_file, user_typing, file_error and admin:reply. The new protocol restricts watch and send by case and uses changed for invalidation. Typing signals and the unimplemented admin message delete action were retired. [Versioned contract](API.md)
- The 1.0 install used Express 4.21.2, Socket.IO 4.8.1, Mongoose 7.8.6, Multer 1.4.5-lts.1, Google GenAI 1.21.0, Axios 1.11.0, CORS 2.8.5, dotenv 17.2.3 and Nodemon 3.1.9. The current manifest and root npm lockfile pin the new direct and resolved tree. A synthetic document was written using Mongoose 7.8.6, then read and checked on 8.24.15 and 9.13.7. Temporary old versions were removed before the final audit. [Express migration](https://expressjs.com/en/guide/migrating-5/) · [Mongoose 8](https://mongoosejs.com/docs/migrating_to_8.html) · [Mongoose 9](https://mongoosejs.com/docs/migrating_to_9.html)
- The initial audit flagged legacy MongoDB and socket dependencies. The refreshed tree installed cleanly with 401 packages added and zero vulnerabilities reported by npm at verification time. The tooling install still reports upstream deprecation warnings for ESLint 9 and node-domexception. Vite reports ignored client-only directives and a large lazy Three.js scene chunk, approximately 302 kB gzip. The help entry excludes those chunks.

## Legacy data and key rotation

Use an offline copy of the old upload directory outside any static tree and a JSON array exported from document metadata. Preserve the original database dump for chat and any unmatched records. Keep export, quarantine and restore directories private. No ownership can be inferred from a filename.

```powershell
npm.cmd run inventory
npm.cmd run inventory -- dry .data/source .data/export.json
npm.cmd run inventory -- copy .data/source .data/export.json .data/quarantine-01
npm.cmd run inventory -- restore .data/quarantine-01 .data/restored-01
```

The default dry run inventories names and counts only. With metadata supplied, the tool counts missing references. Copy uses opaque filenames and verifies hashes. A manifest written last includes the unchanged JSON metadata, original names and an unassigned ownership marker. Restore checks hashes and reconstructs original filenames plus records.json in a fresh directory. Incomplete runs must stay isolated. Use a fresh destination to retry. No automatic live import runs. Review ownership and scans before any release from quarantine.

Owner rotation remains pending. The following are inventory names for legacy values, including retired integrations.

| Provider | Key names |
| --- | --- |
| Google Gemini | GEMINI_API_KEY |
| Google YouTube | YOUTUBE_API_KEY |
| Google Maps | GOOGLE_MAPS_API_KEY |
| TomTom | TOMTOM_API_KEY |
| OpenWeather | OPENWEATHER_API_KEY |
| OpenRouteService | ORS_API_KEY |
| Web3Forms | WEB3FORMS_ACCESS_KEY |
| Legacy application | JWT_SECRET, REFRESH_TOKEN_SECRET |

### Media review

All three source clips were eight seconds. Representative frames were inspected at 12%, 52% and 84%. Only the supplied landscape highway clip was used. No separate redistribution licence was found. Confirm rights before publishing. The user-provided originals were copied into the private rollback snapshot, excluding uploads.

| Original | Dimensions | Decision |
| --- | --- | --- |
| Commercial_Highway_Services_Video_Generation.mp4 | 1280 × 720 | Use seconds 3–7 in the user-triggered About player. Silent VP9 WebM at 768 × 432, 296,617 bytes, with a still poster. |
| video.mp4 | 1280 × 720 | Motorcycle exhaust close-up. Keep as legacy footage. |
| WhatsApp Video 2026-04-04 at 09.22.28.mp4 | 478 × 850 | Portrait highway clip with placeholder branding. Keep as legacy footage. |

The hero uses original mesh geometry and a WebP render from the same scene. The video player mounts on a separate route. The scene uses demand rendering, native scroll, an intersection observer, a pixel ratio cap and instanced road furniture. [React Three Fiber performance](https://r3f.docs.pmnd.rs/advanced/scaling-performance)

## Acceptance evidence

| Check | Result |
| --- | --- |
| Clean npm ci, npm run lint, npm run typecheck, npm run build | Passed. A clean install and build were repeated in a disposable copy. |
| npm test | Four tests passed. Includes synthetic DB and file restoration, real Socket.IO, HTTP access boundaries, failed metadata write cleanup, race and replay, provider timeout, risk keywords and date cutoffs. |
| npm run e2e | Four Playwright tests passed. Includes a lost POST response, retry, separate driver/operator/two responder profiles, one claim, offline catch-up, restart, status-link revocation, document expiry, trip calculation, keyboard navigation and failed WebGL. |
| Visual checks | Chrome at 360, 390, 768 and 1440 px, three shots and intermediate positions, light and dark desk, reduced motion and static fallback. No horizontal overflow measured at the checked widths. |
| docker compose config --quiet | Parsed successfully. The local daemon was unavailable. Container builds and hosted CI remain unverified. |

**Performance sample.** One cold Chrome 159 desktop run per page on Windows with 390 × 844 viewport, reduced motion, 4× CPU slowdown, 150 ms network latency, 1.6 Mbps down and 750 kbps up. Transfer totals include browser-reported navigation and resource transfer sizes. The help page transferred 7,459 B including its icon, below the 100 KiB budget. Its LCP was 544 ms and cumulative layout shift was 0.026. The landing page transferred 276,232 B with LCP 2,280 ms and shift 0.00018. One menu interaction produced event durations of 56 ms. These samples cannot establish field INP or the 75th percentile. Collect consented field measurements targeting LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1. [Web Vitals definitions](https://web.dev/articles/vitals)

Gallery — [before](screens/before-index.jpg) · [landing](screens/landing.jpg) · [first transition](screens/scroll0.55.jpg) · [location](screens/scroll1.jpg) · [second transition](screens/scroll1.5.jpg) · [approaches](screens/scroll2.jpg) · [360](screens/width360.jpg) · [390](screens/width390.jpg) · [768](screens/width768.jpg) · [daylight](screens/operator-day.jpg) · [dark](screens/operator.jpg) · [case](screens/case.jpg) · [planner](screens/trip.jpg) · [before help](screens/before-emergency.jpg) · [help](screens/help.jpg)

## Deployment and rollback

1. Use the pinned Node runtime and run CI in an isolated environment with local MongoDB. Configure a dedicated `drivedoc_live` database, `NODE_ENV=production`, `DEMO=false`, a private random `SESSION_SECRET` of at least 32 bytes, HTTPS `ORIGIN` and persistent `PRIVATE_DIR`. The live configuration disables simulated dispatch. Production quarantine requires a separate scanning and review process before downloads can be enabled.
2. Terminate HTTPS at one trusted proxy, keep the Node port private, set the original Host and X-Forwarded-Proto, and forward WebSocket upgrades at `/socket.io/` with HTTP/1.1, Upgrade and Connection headers. Retain the Origin header. Set body limits slightly above 5 MiB for multipart overhead. Exclude APIs, help-card inputs, cookies, tokens and message bodies from proxy logging. Use one app instance until shared rate limits and a socket adapter are configured.
3. Monitor `/live` and `/ready`. When MongoDB is unavailable the public help entry can still load. Allow graceful SIGTERM. Keep uploads and sessions outside the image. Back up MongoDB and private files as one consistent pair with writes paused. Encrypt both copies. Keep secrets separate.
4. In staging restore a dump and file snapshot under an isolated test name. Check document and chat counts, hash a verified sample, test owner access, deny a second identity, and check session invalidation before switching traffic. The automated quarantine round trip exercises synthetic bytes and metadata. A full operational restore drill is pending.
5. To roll back, stop writes and switch to the previous compatible reviewed build with its matched database and storage snapshot. For this first upgrade keep the earlier snapshot offline for recovery. The legacy public upload server and unauthenticated actions must stay isolated. Preserve new records for reconciliation.

### Release checklist

- [ ] Confirm emergency labels and Tamil translation with local reviewers, test phone links on devices without placing a test emergency call, and review assistive technology behavior against [WCAG 2.2](https://www.w3.org/TR/wcag/).
- [ ] Rotate legacy credentials, review media rights, test backup recovery and configure a real quarantine scanner.
- [ ] Confirm account-specific API quotas, attribution and restrictions. Weather and directions use fixed endpoints. The default itinerary and station list use fixtures. No public map tile or geocoding service is required. [Open-Meteo terms](https://open-meteo.com/en/terms) · [OpenRouteService restrictions](https://openrouteservice.org/restrictions/) · [Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) · [Tile policy](https://operations.osmfoundation.org/policies/tiles/)
- [ ] Verify optional Gemini behavior with approved test inputs, including multilingual hazards and image privacy. Treat keyword triage as a limited fallback. [Generation configuration](https://googleapis.github.io/js-genai/release_docs/interfaces/types.GenerateContentParameters.html)
- [ ] Run Compose and CI with a working container daemon. Measure field performance before claiming targets.
- [ ] Keep live fleet dispatch, payments, external reminders, live station availability and official document integrations disabled pending verified providers, permissions and operating coverage.
