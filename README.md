# DriveDoc 2.2

[Knowledge base](docs/KNOWLEDGE_BASE.md) · [Interactive knowledge graph](docs/knowledge-graph.html) · [Graph JSON](docs/knowledge-graph.json) · [API](docs/API.md) · [Upgrade history](docs/UPGRADE.md)

**Know where you are. Know who’s coming.**

A stopped driver may know the landmark beside them and still be difficult to reach. On a divided highway, a technician on the opposite side can be farther away by road than someone several kilometres behind. DriveDoc helps a driver describe that location and demonstrates how a team can coordinate a response.

[Roadside help](http://localhost:3000/help) works without an account. [Try the breakdown demo](http://localhost:3000/demo) uses shared fictional identities and persisted cases on a sample Chennai–Puducherry trip. **Simulation · No real assistance will be sent.** Use fictional messages and files in the demo.

[Windows setup](#start-on-windows) · [Supabase and Render](DEPLOYMENT.md)

## What changed in 2.2

- **Plan a trip** accepts two cities or coordinates. You can also use GPS or a pin for the start. See the road, filter fuel and charging stops, and calculate fuel cost with your own mileage and price.
- **English, Tamil and Telugu** are available across the app and standalone help. Switching languages keeps typed drafts. Only the language preference is saved in localStorage.
- **Dashboard** motion repeats continuously while visible. Wheels roll with distance. Reduced motion and low-power devices keep the poster.
- **Sign up** at `/signup` for a driver account. **Smart Spanner** sends a consented description and optional photo to Gemini. It reports unavailable services and never invents a result.

Open [the graph](docs/knowledge-graph.html) in a browser from the local project folder to follow relationships between screens, services, records, providers and tests. The [knowledge base](docs/KNOWLEDGE_BASE.md) contains the runbook and a troubleshooting table.

## Start on Windows

Use a clean checkout of the feature branch, Node 24.24.0, npm and PostgreSQL 17. The simplest database setup uses Docker Desktop. Leave existing 2.1 environment files and storage untouched. Run these commands in PowerShell at the project root.

```powershell
docker compose up -d --wait db
npm.cmd ci --include=dev
npm.cmd run demo
```

Open [localhost:3000](http://localhost:3000/). The demo builds the client, migrates the local database, creates missing fictional accounts and starts Express. Stop with Ctrl+C. Use `npm.cmd start` for subsequent starts and `npm.cmd run build` after source changes. To containerize both services, use `docker compose up --build`. Stop with `docker compose down` to retain the dedicated volumes.

### Configuration

[Deployment and rollback](DEPLOYMENT.md) · [Local environment template](.env.example) · [Release notes](CHANGELOG.md)

The default local database is `drivedoc_demo` on loopback port 54322. For a native PostgreSQL install, create that database, set DATABASE_URL and set TEST_DATABASE_URL in the test process to a loopback administrator connection to the maintenance database `postgres`. Never use a remote test database. Keep local settings in an ignored .env in a separate checkout. Local private bytes and the locally generated session key live under .data/pg22. The production database and Storage use separate server credentials.

| Feature | Free hosted preview | Local development |
| --- | --- | --- |
| Registration, garage and renewal tracking | Driver accounts with PostgreSQL sessions | Same using a separate database |
| Vault | Private Supabase Storage with downloads held for review | Local files scoped by database |
| Emergency card, languages, GPS, scene and tools | Available, device permissions apply | Same |
| Planner | Sample trip, visible map tiles, pin, manual fuel and emissions | Optional Photon, OSRM, Overpass and weather adapters with explicit configuration |
| Case coordination, chat and sharing | Demo login disabled | Seeded simulation with Socket.IO |
| Smart Spanner | Local hazard warnings, no cloud model | Optional adapter tested with controlled responses |

### Development commands

| Command | Purpose |
| --- | --- |
| `npm run migrate` | Applies schema v1 to the local development database if needed. |
| `npm run seed` | Creates missing fictional identities without clearing cases. |
| `npm run demo` | Builds, seeds and starts the local simulation. |
| `npm run lint` and `npm run typecheck` | Checks source conventions and strict TypeScript. |
| `npm test` | Checks providers, contracts, migration, map controls, wheel rotation and PostgreSQL/Socket.IO integration. |
| `npm run e2e` | Runs browser tests after building. Uses installed Chrome on Windows or Playwright Chromium on Linux. |
| `node scripts/knowledge.cjs` | Checks graph connectivity, source paths and offline data. Add `--write` after editing the JSON to update the HTML. |
| `npm run inventory` | Counts legacy upload entries without reading private file contents. |
| `node view-messages.js` | Reports counts. The optional --senders flag lists distinct sender names. |

Tests create isolated PostgreSQL databases and temporary file roots and remove only those fixtures. Reserve ports 32481–32485. Build before running the tests. The standard checks are `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`, `npm run e2e` and `npm run graph`. The CI workflow is manual to limit hosted usage.

## What to try

The following tour includes optional local features. See the availability table above before trying provider-dependent steps.

- **Roadside help** offers India’s 112 for emergencies and 1033 for National Highways under NHAI. Links open the dialler only. Enter a landmark manually or request a GPS fix, check accuracy, correct the direction and copy or share the card. English, Tamil and Telugu are available. Tamil and Telugu await human review. After the public shell has cached, it can reopen offline. Closing the page clears the card. [Ministry of Home Affairs](https://mha.gov.in/files/annual_reports_documents/AnnualReportEngLish_11102023.pdf#page=152) · [NHAI helpline information](https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2310140&lang=2&reg=48)
- **Plan a trip** at [local /trip](http://localhost:3000/trip). Enter two cities, then choose Get driving route. The first match is used. Review the resolved names and select another match if needed. Coordinates use latitude first. Road distance automatically feeds Litre Lens.
- **Map privacy**. Visible tiles go to OpenStreetMap. Through DriveDoc, Photon receives city names, the route engine receives both points, Overpass receives a bounding box or simplified route or rounded search point and enabled weather requests use rounded endpoints. See [provider boundaries](docs/KNOWLEDGE_BASE.md#location-and-provider-boundaries).
- **Stations** are sorted in trip order or by distance for a point search. The displayed distance from the road is approximate. Confirm access, opening hours, connectors and availability separately.
- **My garage** stores vehicles, private personal document copies and renewal checklists. Expiry bands use Asia/Kolkata. Reminders appear in the app. Use a registered driver account to keep your records separate from the shared simulation.
- **Smart Spanner** requires a signed-in account, consent and a configured key. It sends your description and optional re-encoded photo to Google Gemini. Avoid personal details. A hazard warning takes priority. Only a professional on site can assess the vehicle.
- **Road tools** provides an opt-in GPS speed estimate. **About** plays the included highway clip.

## Ninety-second interview demo

Set `DEMO=true` in your local `.env`, run `npm.cmd run seed` once and restart before using the optional simulation. Use separate browser profiles for Driver, Operator, Ravi and Nila at `/demo`. A single profile shares one cookie across tabs.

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
    A --> M[(PostgreSQL and sessions)]
    A --> F[Private file storage]
    A --> T[City, station, weather, routing and Gemini adapters]
    W --> G[Lazy 3D scene or static render]
    W --> R[Trip planner]
    R --> O[Visible OpenStreetMap tiles]
    R --> A
```

The [web app](apps/web/main.tsx) and [API](apps/api/start.ts) use one origin and share [Zod contracts](packages/contracts/index.ts). The independent help entry avoids React, login, video and WebGL. The [scene](apps/web/Scene.tsx) uses React Three Fiber, Three.js and GSAP ScrollTrigger. The [case service](apps/api/incidents.ts) stores status and its event in a PostgreSQL transaction with a row lock and version check. Timeline retention is bounded to 100 entries. Chat uses separate cursor-paginated records. [Socket.IO delivery semantics](https://socket.io/docs/v4/delivery-guarantees/)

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

## Trip planner preview

This supplied screenshot shows configured providers. The hosted budget profile keeps those integrations off.

![Bengaluru to Hosur with mapped fuel and EV stops](docs/screens/trip-2.2.png)

[Verification details](docs/KNOWLEDGE_BASE.md#verification-for-22) · Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Station markers show recorded locations. Check access and operating status before departure.

## Historical screenshots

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

Use the commands above for repeatable checks. Browser tests isolate third-party services. Use the [hosted verification procedure](DEPLOYMENT.md#release-checks) after deployment. The screenshots and original Windows test record describe earlier releases.

The simulation has one service area, shared demo accounts and fixed sample contacts. The queue shows the latest 100 cases and uses bounded polling alongside sockets. Use one server instance. Real dispatch, checkout, station availability, external reminders and official document verification require separate integrations. Browser GPS depends on permission and device support. First-visit offline help requires an earlier successful cache install. Live Gemini, hosted CI, Docker runtime, full backup restoration and real-device call handling remain unverified. Production downloads await an operational scanning workflow.

## Résumé bullets

- Built a TypeScript roadside coordination demo with Express, React, PostgreSQL and Socket.IO. Verified single-winner assignment, idempotent request recovery and persisted chat across four isolated browser contexts and a server restart.
- Built an English, Tamil and Telugu help page with local Plus Codes, manual location sharing and offline reopening.

The npm package declares ISC. Review third-party asset permissions and the supplied footage before distribution.
