# DriveDoc 2.1 API

All application routes below use the same origin and the prefix `/api/v1`. JSON is the default. Private resources send `Cache-Control: no-store`. A normal browser first reads `GET /session`, retains the HttpOnly session cookie, and sends the returned `csrf` as `X-CSRF` on mutations. The Origin must equal the configured origin. Re-read the session after login or registration, which rotates it.

## Identity and personal data

| Method and path | Contract |
| --- | --- |
| GET /session | Returns `{csrf, demo, actor?}`. Actor fields are username, demo and role. |
| POST /auth/register or /auth/login | `{username,password}`. Registration creates a driver. Use 4–32 lowercase letters, numbers, hyphens or underscores and 12–64 password characters within 72 UTF-8 bytes. |
| POST /auth/demo | Local simulation only. Pass one seeded username from driver, desk, ravi or nila. Each is a shared fictional identity. |
| POST /auth/logout | Ends the session. |
| GET /garage | Driver's vehicles and personal document metadata. |
| POST /vehicles | Driver sends `{name,fuel}` with Petrol, Diesel or Electric. |
| POST /files | Multipart field `file` plus either `expiry` (YYYY-MM-DD) for the driver's vault or `caseId` for an authorized case participant. Returns a record with an opaque `_id`. Single PDF, JPEG or PNG up to 5 MiB. |
| GET /files/:id | Authorized download. Vault documents are owner-only. Case file reads require current case access. Production files await review in quarantine. |
| PATCH /files/:id | Document owner sends `{done:boolean}` to track renewal. |
| DELETE /files/:id | Owner only. Case attachment removal also requires current case access. |
| POST /spanner | Authenticated. Send `text`, `consent=yes` and optional multipart `image` (JPEG or PNG). Returns `{risk:true}`, an observation with uncertainty, question and summary, or an unavailable error. |
| GET /trip/providers | Returns `{forecast:boolean,route:boolean}` configuration flags. They do not guarantee provider availability. |
| GET /trip/forecast or /trip/route | Optional public current temperatures or driving geometry for two fixed endpoints. Results include city, time, zone and °C, or kilometres and Leaflet latitude/longitude pairs. |
| POST /trip/route | Public session with CSRF. Accepts two chosen points and returns road distance, a GeoJSON LineString and receipt time. |

## Driving route contract

Read `GET /api/v1/session` first. Send the cookie and token with the POST. No driver login is needed. With the API prefix, the request path is `/api/v1/trip/route`.

```json
{"coordinates":[[80.2707,13.0827],[80.21,12.55]]}
```

The body accepts exactly two numeric pairs in **longitude, latitude** order, with longitude between −180 and 180 and latitude between −90 and 90. The browser input uses the opposite order. Only the server reads `ORS_API_KEY`. The adapter requests driving geometry at `https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson` with a six-second deadline.

| Success field | Interpretation |
| --- | --- |
| `km` | Positive provider distance in kilometres, used for fuel calculations |
| `geometry` | GeoJSON LineString containing 2–100,000 points. Render using Leaflet geoJSON and fit the bounds. |
| `received` | Server receipt time in Unix milliseconds |

Invalid input returns 400. Missing or invalid origin or CSRF returns 403. The forecast and route endpoints share a limit of ten requests per minute per client IP. Local or provider throttling returns 429. An absent key, bad response or provider failure returns 503. A missing key does not block manual estimates. The fixed-pair GET route retains its original `{km,line}` response with Leaflet latitude first.

The browser fetches street tiles and submits optional nearby searches directly. These requests use no DriveDoc API key. See [location and provider boundaries](KNOWLEDGE_BASE.md#location-and-provider-boundaries).

## Case endpoints

Only seeded sessions access the incident system. All event times are server epoch milliseconds. The location sample is fixed in the shared contract. The case flow does not use real positions from help or the trip planner.

| Method and path | Contract |
| --- | --- |
| POST /cases | Driver sends `Idempotency-Key` UUID and `{consent:true,captured,summary?}`. Captured is Unix milliseconds within the previous 15 minutes with 30 seconds of forward clock tolerance. Retry the exact body and key after losing a response. |
| GET /cases | Up to 100 most recently updated cases within scope. Only minimal offer details appear for unassigned eligible responders. |
| GET /cases/:id | Returns the full authorized case with status, location, assignment, version and history. |
| GET /cases/:id/timeline?after=0 | Entries after the supplied offset in the retained 100-event window. Refresh the case snapshot after a gap. |
| POST /cases/:id/events | Send `{action,version,targets?,reason?}`. Version is the last confirmed integer. Returns the new version. Refresh on conflict. |
| GET /cases/:id/chat?after=0 | Next 40 messages, strictly ascending by sequence. Continue with the last received `seq`. |
| POST /cases/:id/chat | Send `{mid,text,attachment?}` with a UUID for mid and a case upload ID for attachment. Returns the saved message, including filename if applicable. Retry the same payload and ID. |
| GET /cases/:id/summary | Case driver downloads JSON with timeline. |
| POST /cases/:id/share | Case driver sends `{revoke:false}` for a new ten-minute link or `{revoke:true}` to invalidate it. Only a digest is persisted. |
| POST /status | Public session plus CSRF and `{token}` from the URL fragment. Only status, updated time and expiry are returned. |

### Actions

| Actor | Actions and constraints |
| --- | --- |
| Case driver | `correct` confirms the fictional blue water tower and southbound direction before assignment. An outstanding offer is withdrawn. `cancel` needs a reason and is available until arrival. |
| Operator | `review` claims an incoming case. The owner can `offer` to one or both eligible usernames in targets after location confirmation. `expire` closes an elapsed five-minute offer. `reassign` withdraws an offer or assignment before arrival. `unavailable` closes review or an offer. The last two require a reason. |
| Offered responder | `decline` needs a reason. Last decline returns to review. `accept` checks the deadline, capability, area, availability and offered identity. The versioned MongoDB write commits the assignment and event together. |
| Assigned responder | `depart`, then `arrive`, then `resolve` with the completion outcome in reason. |

Cancellation and acceptance use the same conditional update. One write wins a race. A caller with a stale version must refresh before taking another action. A timer alone cannot produce success.

### Socket.IO

Use the default namespace over WebSocket with the session cookie, trusted Origin and `auth: {csrf}`. The server reloads session state per action. `watch` takes `{caseId,cursor}`, checks access and acknowledges with `{ok,messages}`. `send` takes `{caseId,message}` using the HTTP chat payload and acknowledges with `{ok,mid}`. Invalid actions receive `{ok:false}`. A committed update emits `changed` with the case ID to authorized subscribers. The browser reconciles through HTTP using the last sequence. Case polling runs every five seconds and visible chat polling every eight seconds. The client caps reconnection attempts at six.

### Errors and health

JSON errors use `{error}`. Common statuses include 400 for malformed input, 401 for missing identity, 403 for scope or origin, 404 for missing routes and expired links, 409 for conflicting writes, 413 for upload limits, 429 for rate limits and 503 for unavailable dependencies. The rate limiter may return plain text. The server sends an X-Request-ID and logs method, status and ID. Use `/live` for the process and `/ready` for database and index readiness.
