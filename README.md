# DriveDoc 2.1

[Knowledge base](docs/KNOWLEDGE_BASE.md) · [Interactive knowledge graph](docs/knowledge-graph.html) · [Graph JSON](docs/knowledge-graph.json) · [API](docs/API.md) · [Upgrade history](docs/UPGRADE.md)

**Know where you are. Know who’s coming.**

A stopped driver may know the landmark beside them and still be difficult to reach. On a divided highway, a technician on the opposite side can be farther away by road than someone several kilometres behind. DriveDoc helps a driver describe that location and demonstrates how a team can coordinate a response.

[Roadside help](http://localhost:3000/help) works without an account. [Try the breakdown demo](http://localhost:3000/demo) uses shared fictional identities and persisted cases on a sample Chennai–Puducherry trip. **Simulation · No real assistance will be sent.** Use fictional messages and files in the demo.

![DriveDoc’s blue-hour coastal highway](docs/screens/landing.jpg)

## What changed in 2.1

- **My route** opens a GPS and manual-pin planner. A separate **Sample trip** keeps the fictional coastal itinerary. Road directions are optional. Manual fuel estimates work with no key.
- **English, Tamil and Telugu** are available across the app and standalone help. Switching languages keeps typed drafts. Only the language preference is saved in localStorage.
- **The coastal scene** has a single pause, play or replay control and wheels that turn with the distance travelled. The dashboard route badge has been removed.
- **Upgrading an existing installation** requires rebuilding the frontend and restarting the server. Keep the current database, private files and environment settings. No reset or data migration is required for 2.0 to 2.1.

Open [the graph](docs/knowledge-graph.html) in a browser from the local project folder to follow relationships between screens, services, records, providers and tests. The [knowledge base](docs/KNOWLEDGE_BASE.md) contains the runbook and a troubleshooting table.

## Start on Windows

Use Node.js 24.24.0, npm and MongoDB 8.x. The default configuration binds to loopback and uses the separate `drivedoc_demo` database. Start the MongoDB service if it is stopped. In PowerShell from the directory containing this README, run the following.

```powershell
Get-Service MongoDB
npm.cmd ci
npm.cmd run demo
```

Open [localhost:3000](http://localhost:3000/). Use exactly the hostname configured in `ORIGIN` for browser sessions. On later runs `npm.cmd start` serves the built app. Stop it with Ctrl+C. After source changes, run `npm.cmd run build` and restart. On macOS and Linux use `npm` in place of `npm.cmd`.

**Docker option.** With port 3000 free, run `docker compose up --build`. The app and database share a private Compose network. MongoDB and private files have separate named volumes. Use `docker compose down` to stop the demo and retain both volumes. Compose configuration was validated locally. Starting the containers still requires verification on a running Docker daemon.

### Configuration

Local defaults require zero paid keys. Environment variables override the defaults. See [.env.example](.env.example). Preserve any existing local configuration and keep credentials out of version control.

| Setting | Purpose |
| --- | --- |
| PORT, ORIGIN, BIND_HOST | Default to 3000, http://localhost:3000 and 127.0.0.1. Use a single trusted browser origin. |
| DRIVEDOC_URI | Defaults locally to mongodb://127.0.0.1:27017/drivedoc_demo. The legacy MONGODB_URI is ignored. |
| DEMO, DEMO_ROUTING | Demo defaults on locally. Set DEMO_ROUTING to off to show straight-line ranking with unknown road times. |
| PRIVATE_DIR, SESSION_SECRET | Private storage defaults to .data under a database-specific directory. Local runs generate a key there. Production requires an explicit secret. |
| ENABLE_WEATHER, ORS_API_KEY | Set ENABLE_WEATHER=true for sample-city readings. ORS_API_KEY enables driving routes on the server. Keep it out of the Vite client. Manual distance works without a key. |
| ENABLE_AI, GEMINI_API_KEY, GEMINI_MODEL | The optional AI adapter requires an explicit enable flag and API key. Default model is gemini-3.5-flash-lite. Review [model availability](https://ai.google.dev/gemini-api/docs/deprecations) before enabling. |

### Development commands

| Command | Result |
| --- | --- |
| `npm run build` | Compiles server entries with esbuild, builds the Vite web app and creates the independent help bundle. |
| `npm run seed` | Creates missing fictional identities without clearing cases. |
| `npm run demo` | Builds, seeds and starts the local simulation. |
| `npm run lint` and `npm run typecheck` | Checks source conventions and strict TypeScript. |
| `npm test` | Runs eight checks covering rules, providers, file migration, map controls, wheel rotation and MongoDB/Socket.IO integration. |
| `npm run e2e` | Runs eight browser tests after building. Windows uses installed Chrome. Linux CI installs Chromium via Playwright. |
| `node scripts/knowledge.cjs` | Checks graph connectivity, source paths and offline data. Add `--write` after editing the JSON to update the HTML. |
| `npm run inventory` | Counts legacy upload entries without reading private file contents. |
| `node view-messages.js` | Reports counts. The optional --senders flag lists distinct sender names. |

Tests require local MongoDB on 27017. They create randomly named test databases and temporary file roots, then drop only their own generated databases. Keep ports 32481–32484 free. To reset a disposable local demo, stop the server, back up any files and explicitly set `$env:CONFIRM_RESET = 'drivedoc_demo'` before `npm.cmd run reset`. This removes that demo database and reseeds the four accounts. The command refuses registered accounts or a nonlocal URI. Existing private bytes stay on disk. Clear the variable afterward with `Remove-Item Env:CONFIRM_RESET`.

## What to try

- **Roadside help** offers India’s 112 for emergencies and 1033 for National Highways under NHAI. Links open the dialler only. Enter a landmark manually or request a GPS fix, check accuracy, correct the direction and copy or share the card. English, Tamil and Telugu are available. Tamil and Telugu await human review. After the public shell has cached, it can reopen offline. Closing the page clears the card. [Ministry of Home Affairs](https://mha.gov.in/files/annual_reports_documents/AnnualReportEngLish_11102023.pdf#page=152) · [NHAI helpline information](https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2310140&lang=2&reg=48)
- **Plan a trip** at [local /trip](http://localhost:3000/trip). Select Start GPS, open the map to place a pin, or enter latitude and longitude. For example, use `13.0827, 80.2707`. Search for nearby fuel and EV stops on demand. If routing is configured, enter a different destination and request a road route. Otherwise enter distance manually. For 240 km at 15 km/L and ₹100/L, Litre Lens shows 16 L and ₹1,600.
- **Map privacy** matters even with manual input. Visible tiles are requested from OpenStreetMap. Nearby searches send rounded coordinates to Overpass. Explicit directions send the two chosen points via the server to OpenRouteService. No planner position becomes a simulated incident.
- **Sample trip** shows a separate schematic, synthetic stops and a dated forecast. Station availability and access are unverified.
- **My garage** stores vehicles, private personal document copies and renewal checklists. Expiry bands use Asia/Kolkata. Reminders appear in the app. Use a registered driver account to keep your records separate from the shared simulation.
- **Smart Spanner** offers an editable symptom summary and a deterministic issue picker. Hazard keywords direct people to human help. Optional Gemini processing requires consent and sends symptom keywords plus an optional metadata-stripped close-up. Keep faces, identifying details and landmarks out of the photo. Never use the result as driving clearance.
- **Road tools** provides an opt-in passenger speed estimate and an illustrative soot calculation. **About** plays a silent four-second excerpt of the supplied highway footage on demand.

## Ninety-second interview demo

Prepare four separate browser profiles or isolated contexts at `/demo`. Tabs in a single profile share one cookie. Select Driver, Operator, Ravi and Nila respectively. Keep the driver’s browser network controls available.

| Time | Walkthrough |
| --- | --- |
| 0–15 s | Show the landing scene. Open help and describe the manual location card. Keep the telephone links untouched. |
| 15–30 s | In the driver profile, submit the sample flat tyre. Point out the server-issued case ID. Correct the landmark to the blue water tower and confirm the southbound service road. |
| 30–45 s | On the operator desk take the case. Compare Ravi at 1.2 km and 19 minutes across the median with Nila at 3.4 km and 9 minutes by road. Offer to both. |
| 45–60 s | Accept as Nila. Refresh Ravi’s queue to show that the offer closed. Take only the driver profile offline. |
| 60–75 s | Confirm departure as Nila and send a sample chat reply. Reconnect the driver and refresh. Show the persisted event and one copy of the message. |
| 75–90 s | Record arrival and enter a completion outcome. Download the driver’s private summary. Show the ten-minute status link and revoke it. |

## Architecture

```mermaid
flowchart LR
    H[Independent help HTML] --> L[On-device card and Plus Code]
    H --> P[Public shell cache]
    W[React and React Router] --> Q[TanStack Query]
    Q --> A[Express API]
    W <-->|Socket.IO invalidation| A
    A --> M[(MongoDB and sessions)]
    A --> F[Private file storage]
    A --> T[Opt-in weather, directions and Gemini adapters]
    W --> G[Lazy 3D scene or static render]
    W --> R[Trip planner]
    R --> O[Visible map tiles and explicit nearby searches]
    R --> A
```

The [web app](apps/web/main.tsx) and [API](apps/api/start.ts) use one origin and share [Zod contracts](packages/contracts/index.ts). The independent help entry avoids React, login, video and WebGL. The [scene](apps/web/Scene.tsx) uses React Three Fiber, Three.js and GSAP ScrollTrigger. The [case service](apps/api/incidents.ts) stores status and its event in one atomic MongoDB update. This keeps assignment races local to one document. Timeline retention is bounded to 100 entries. Chat uses separate cursor-paginated records. [MongoDB atomic writes](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/) · [Socket.IO delivery semantics](https://socket.io/docs/v4/delivery-guarantees/)

### Lifecycle and roles

Received → Under review → Awaiting responder → Accepted → On the way → Arrived → Resolved. A decline, withdrawal or elapsed offer can return the case to review. Cancellation and no responder available are explicit outcomes. Only confirmed writes advance the displayed status. A driver-scoped request key handles duplicate submissions. Case version, current state, offer membership and expiry guard the winning acceptance.

| Identity | Scope |
| --- | --- |
| Visitor | Help, local card, planner, public tools, registration and a valid shared status link |
| Registered driver | Own garage, documents and optional symptom processing |
| Demo driver | Synthetic case, location correction, cancellation, chat, status sharing and private summary |
| Demo operator | Unclaimed and own cases, review, eligible offers, reassignment, chat and unavailability |
| Demo responder | Minimal targeted offer, then full assigned case, chat and explicit progress |
| Trusted contact | Status, update time and expiry through a revocable token |

[HTTP and Socket.IO contract](docs/API.md) covers payloads, authorization, error responses, concurrency and reconnect behavior. [Upgrade and release notes](docs/UPGRADE.md) map all 16 old URLs, explain credential rotation and file recovery, and include deployment, rollback and verification instructions.

## Screenshots

| DriveDoc 2.0 | DriveDoc 2.1 |
| --- | --- |
| [![Previous landing page](docs/screens/v20-home.jpg)](docs/screens/v20-home.jpg) | [![New landing page](docs/screens/landing.jpg)](docs/screens/landing.jpg) |
| [![Sample-only planner](docs/screens/v20-trip.jpg)](docs/screens/v20-trip.jpg) | [![Chennai street map](docs/screens/trip.jpg)](docs/screens/trip.jpg) |

[Wheel inspection video](docs/screens/wheels.webm) · [Hyderabad map](docs/screens/hyderabad.jpg) · [Telugu mobile planner](docs/screens/te-trip.jpg) · [Daylight](docs/screens/day.jpg) · [Graph preview](docs/screens/graph.jpg)

| Location and routing | Operations |
| --- | --- |
| ![Sample card](docs/screens/scroll1.jpg) | ![Operator console](docs/screens/operator.jpg) |
| ![Two approaches](docs/screens/scroll2.jpg) | ![Daylight operator view](docs/screens/operator-day.jpg) |

[Original home](docs/screens/before-index.jpg) · [Mobile home](docs/screens/width390.jpg) · [Help](docs/screens/help.jpg) · [Driver case](docs/screens/case.jpg) · [Trip planner](docs/screens/trip.jpg)

## Verification and limitations

The 29 December 2026 Windows run passed lint, type checking, the production build, eight Node tests and eight Playwright tests. The browser loaded real street tiles in Chennai and Hyderabad. The tests used simulated road and nearby responses, including failed requests. See the [verification record](docs/KNOWLEDGE_BASE.md#verification-record) for exact scope. The lazy scene has a bundle-size warning. Field performance is unmeasured.

The simulation has one service area, shared demo accounts and fixed sample contacts. The queue shows the latest 100 cases and uses bounded polling alongside sockets. Use one server instance. Real dispatch, checkout, station availability, external reminders and official document verification require separate integrations. Browser GPS depends on permission and device support. First-visit offline help requires an earlier successful cache install. Live directions, Overpass, weather, AI, hosted CI, Docker runtime, full backup restoration and real-device call handling remain unverified. Production downloads await an operational scanning workflow.

## Résumé bullets

- Built a TypeScript roadside coordination demo with Express, React, MongoDB and Socket.IO. Verified single-winner assignment, idempotent request recovery and persisted chat across four isolated browser contexts and a server restart.
- Built an English, Tamil and Telugu help page with local Plus Codes, manual location sharing and offline reopening.

The npm package declares ISC. Review third-party asset permissions and the supplied footage before distribution.
