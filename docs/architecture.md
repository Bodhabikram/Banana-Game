# Banana Quest - Service-Based Architecture

This document freezes the service boundaries and contracts before code is moved.
The existing application remains a modular monolith until each service is extracted
and verified behind the gateway.

## 1. Architecture style

Banana Quest will use a **coarse-grained service-based architecture**, not
fine-grained microservices.

- Four deployable units: API Gateway, Auth Service, Game Service, Score Service.
- The Banana API remains an external third-party service.
- Services communicate synchronously over HTTP/JSON for commands and queries.
- Important domain events (`RoundScored`, `GameOver`) are published asynchronously.
- Each service owns its data. A service must not read another service's database.

## 2. Target architecture

```text
Browser
  |
  v
API Gateway :3000
  |-- Auth Service   :4001  -> users, credentials, sessions, token verification
  |-- Game Service   :4002  -> game sessions, puzzles, guesses, hints
  |-- Score Service  :4003  -> scores, best scores, leaderboard
  |
  +-- Event broker (RabbitMQ/Redis) -> RoundScored, GameOver
  |
  +-- Banana API (external HTTPS/JSON service)
```

## 3. Current implementation state

The service-based architecture is implemented and verified end-to-end:

- Gateway runs on port `3000` and serves the frontend.
- Auth Service runs on port `4001` and owns `auth.db`.
- Game Service runs on port `4002` and owns `game.db`.
- Score Service runs on port `4003` and owns `score.db`.
- Event broker runs an MQTT listener on `1883` and a health server on `4004`.
- Gateway routes `/api/auth/*`, `/api/game/*`, and `/api/scores/*` to the
  matching service, rewriting auth and score paths to `/api/v1/*`.
- Gateway checks protected requests against the Auth Service before proxying.
- Game Service and Score Service independently verify the same token.
- Game Service publishes `GameStarted`, `RoundScored`, and `GameOver` events.
- Score Service consumes those events idempotently and serves the leaderboard.
- The legacy monolith was removed after every route had moved into a service.

Start the whole stack with `npm start` from the project root.

## 4. Service responsibilities

### API Gateway (:3000)

Owns:

- Browser-facing HTTP API and static frontend.
- Cookie handling and CSRF/origin checks.
- Authentication enforcement before protected routes.
- Rate limiting, request IDs, structured access logs.
- Routing to Auth, Game, and Score services.
- Error normalisation and timeout handling.

Does not own:

- User credentials or sessions.
- Game state or scores.
- Direct access to the Banana API.

### Auth Service (:4001)

Owns:

- `users` and `sessions` tables in its own database (`auth.db`).
- Password hashing and verification.
- JWT issuance, validation, session revocation.
- Registration, login, logout, logout-all, current user, active sessions.
- Internal token verification for the gateway and other services.

Does not own:

- Scores, leaderboard data, game sessions, or puzzles.

### Game Service (:4002)

Owns:

- `game_sessions`, `puzzles`, and `rounds` in its own database.
- The Banana API adapter, response validation, retries, timeouts, and circuit breaker.
- Scoring rules for a round (points, speed bonus, streak bonus, hint penalty).
- Publishing `GameStarted`, `RoundScored`, and `GameOver` events over MQTT.

Does not own:

- User credentials or sessions.
- The leaderboard projection.
- Score persistence.

### Score Service (:4003)

Owns:

- `scores` and leaderboard projection in its own database.
- Personal bests and leaderboard queries.
- Idempotent event consumption.

Does not own:

- User credentials.
- Puzzle or game-session state.

### Banana API (external)

- Third-party HTTPS/JSON service.
- Called only by the Game Service.
- Its response is treated as untrusted input.

## 5. Data ownership

| Data | Owner | Notes |
| --- | --- | --- |
| `users` | Auth Service | Credentials and public identity |
| `sessions` | Auth Service | JWT `jti`, expiry, revocation |
| `game_sessions` | Game Service | Lives, status, current streak |
| `puzzles` | Game Service | Puzzle image URL, solution, expiry |
| `rounds` | Game Service | Guess, result, scoring breakdown |
| `scores` | Score Service | Updated by `RoundScored`/`GameOver` events |
| leaderboard | Score Service | Projection over `user_scores` |

Cross-service references use `user_id` values from the Auth Service. There are no
foreign keys across service databases.

## 6. Synchronous contracts

The Auth Service uses `/api/v1/auth/*`. The gateway keeps the frontend's
existing `/api/auth/*`, `/api/game/*`, and `/api/scores/*` paths during migration.
Internal service routes are versioned under `/internal/v1/*`.

### Auth Service public contract

```text
POST /api/v1/auth/register
  body: { username, email, password }
  201: { message }

POST /api/v1/auth/login
  body: { identifier, password }
  200: { user: { id, username } }
  Sets: HttpOnly, SameSite=Strict `token` cookie

POST /api/v1/auth/logout
  200: { message }
  Revokes the current session and clears the cookie

POST /api/v1/auth/logout-all
  200: { message, revoked }
  Requires authentication

GET /api/v1/auth/me
  200: { id, username, email, created_at }

GET /api/v1/auth/sessions
  200: { sessions: [{ jti, created_at, expires_at, ip, user_agent }] }
  Requires authentication

DELETE /api/v1/auth/sessions/:jti
  200: { message }
  Revokes one session owned by the authenticated user

GET /health
  200: { status: "ok", service: "auth-service" }
```

### Auth Service internal contract

```text
GET /internal/v1/auth/verify
  header: X-Internal-Key
  header: Authorization: Bearer <jwt>
  200: { user: { id, username }, session: { jti, expires_at } }
  401: invalid, expired, or revoked token
```

The gateway uses this endpoint until asymmetric JWT verification is introduced.
In production, internal endpoints must only be reachable on the private network.

### Game Service browser contract

The gateway preserves the frontend's existing `/api/game/*` paths during migration.

```text
POST /api/game/new       start a new game and reset the current score
GET  /api/game/state     current session, score, best, lives, status
POST /api/game/resume    resume an active game
GET  /api/game/puzzle    fetch and persist a puzzle
GET  /api/game/hint      request a hint and apply the hint penalty
POST /api/game/guess     submit a guess
```

`POST /api/game/guess` body: `{ "guess": 7 }`.

### Score Service contracts

Public, browser-facing contract (through the gateway):

```text
GET /api/v1/scores
  200: { mine, best, leaderboard: [{ username, total }] }

GET /api/v1/scores/me
  200: { total, best }

GET /api/v1/scores/leaderboard
  200: { leaderboard: [{ username, total }] }
```

Internal contract used by the Game Service:

```text
GET /internal/v1/scores/:userId
GET /internal/v1/scores/:userId/events/:eventId
header: x-internal-key
```

The event lookup returns `{ processed, total, best }`, so the Game Service can
confirm that a published event has been applied before responding to the browser.
The Score Service records each `eventId` in `processed_events`, making event
handling idempotent under at-least-once MQTT delivery.

## 7. Asynchronous contracts

The Game Service publishes domain events to the MQTT event broker. Topics live
under `banana/events/`: `game-started`, `round-scored`, and `game-over`. The
Score Service subscribes to `banana/events/#`. Each event carries a unique
`eventId`, `occurredAt`, `requestId`, and `userId`. The Score Service records
`eventId` in `processed_events` before applying an event, so duplicate deliveries
are ignored.

### `GameStarted`

Published when a player starts a new game; resets the running total.

```json
{
  "eventId": "uuid",
  "eventType": "GameStarted",
  "occurredAt": "2026-01-01T00:00:00.000Z",
  "requestId": "uuid",
  "userId": 42,
  "username": "player"
}
```

### `RoundScored`

Published by the Game Service after a guess is evaluated.

```json
{
  "eventId": "uuid",
  "eventType": "RoundScored",
  "occurredAt": "2026-01-01T00:00:00.000Z",
  "requestId": "uuid",
  "userId": 42,
  "username": "player",
  "roundId": "uuid",
  "points": 17,
  "correct": true,
  "streak": 3
}
```

### `GameOver`

Published by the Game Service when lives reach zero.

```json
{
  "eventId": "uuid",
  "eventType": "GameOver",
  "occurredAt": "2026-01-01T00:00:00.000Z",
  "requestId": "uuid",
  "userId": 42,
  "username": "player",
  "roundId": "uuid",
  "finalScore": 130,
  "best": 130
}
```

Consumers must be idempotent. `eventId` and `roundId` are unique keys.

## 8. End-to-end flows

### Register and login

```text
Browser -> Gateway -> Auth Service
Auth Service -> Auth DB: create user/session
Auth Service -> Gateway: user + Set-Cookie
Gateway -> Browser: authenticated response
```

### Start game and fetch puzzle

```text
Browser -> Gateway -> Game Service
Game Service -> Auth Service: verify token (or trusts gateway)
Game Service -> Banana API: fetch puzzle
Game Service -> Game DB: store puzzle and round ID
Game Service -> Browser: puzzle image only (never the solution)
```

### Submit guess and update score

```text
Browser -> Gateway -> Game Service
Game Service -> Game DB: validate puzzle, calculate points, remove puzzle
Game Service -> Event broker: publish RoundScored (QoS 1)
Score Service <- Event broker: consume RoundScored
Score Service -> Score DB: idempotent score update
Game Service -> Score Service: poll event status until processed
Game Service -> Browser: result and lives
Gateway -> Browser: updated leaderboard on the next /api/scores call
```

### Logout

```text
Browser -> Gateway -> Auth Service
Auth Service -> Auth DB: revoke session by jti
Auth Service -> Browser: clear cookie
```

## 9. Security model

- Passwords hashed with bcrypt; plaintext is never stored or logged.
- JWT contains `sub`, `id` (temporary migration compatibility), `username`, `jti`, `iss`, `aud`, `exp`.
- Sessions are stored server-side and can be revoked individually or all at once.
- Cookies are `HttpOnly`, `SameSite=Strict`, and `Secure` in production.
- State-changing routes at the gateway require an `Origin` or `Referer` header
  that matches the gateway host; cross-origin requests receive `403`.
- Auth endpoints are rate limited by IP and identifier.
- Gateway validates identity before forwarding protected requests.
- Internal service endpoints require an internal API key or private network access.
- All third-party responses are validated before use.
- Errors returned to clients are generic; detailed errors are logged server-side.

## 10. Resilience and observability

- Every service exposes `GET /health`.
- Request IDs are propagated through the gateway and internal calls.
- Logs are structured and include service name, request ID, route, status, duration.
- Internal HTTP calls use timeouts.
- Banana API calls use timeout, retry with backoff, and a circuit breaker.
- Event consumers are idempotent; duplicate `eventId` values are ignored.
- Failed events are retried with backoff, then stored in the `failed_events`
  dead-letter table with the topic, payload, attempt count, and last error.
- `GET /health` on the Score Service reports the dead-letter count under
  `eventConsumer.failedEvents`.
- `GET /health` on the Game Service reports the Banana API circuit state under
  `bananaApi`.

## 11. Version control strategy

- `main` is always deployable.
- Work happens on short-lived feature branches, for example
  `feature/auth-service`, `feature/gateway`, `feature/game-service`.
- Commits are small and describe one change.
- Service contracts are versioned and reviewed before implementation.
- Releases are tagged, for example `v1.0` and `v2.0-service-architecture`.
- Pull-request-style review notes are kept in section 16 of this file when a
  real PR is not available.

## 12. Key design decisions

| Decision | Choice | Alternative considered |
| --- | --- | --- |
| Granularity | 3 domain services + gateway + event broker | Single monolith; many microservices |
| Sync communication | HTTP/JSON | gRPC, GraphQL |
| Async communication | Event broker | In-process event emitter, HTTP callbacks |
| Identity | JWT + server-side sessions | Stateless JWT only, server sessions only |
| Data | Database per service | Shared database |
| Live updates | SSE | WebSockets, polling |
| Deployment | Docker Compose | Manual processes, Kubernetes |

These trade-offs must be critically discussed in the video.

## 13. Migration plan (strangler pattern)

Steps 1-7 below are complete. Automated tests, retries, dead-letter handling,
and same-origin checks were added during hardening. Remaining work is
containerisation and deployment automation.

1. Freeze contracts and scaffold the Auth Service.
2. Implement and test the Auth Service independently.
3. Add the gateway and route `/api/v1/auth/*` to the Auth Service.
4. Extract the Game Service and move puzzle/state handling.
5. Extract the Score Service and introduce `RoundScored`/`GameOver` events.
6. Add resilience, tests, observability, and deployment scripts.
7. Remove the legacy monolith once every route is migrated.

## 14. Running the stack

All services share configuration from the project root `.env`:

- `JWT_SECRET` is required and shared by the Auth, Game, Gateway, and Score
  services.
- `INTERNAL_API_KEY` protects internal endpoints. The launcher generates a
  temporary key if one is not configured.
- `BANANA_API_URL` points at the external Banana API.

Start the broker, all services, and the gateway from the project root:

```powershell
npm start
```

The launcher (`backend/scripts/dev.js`) starts processes in dependency order,
waits for each health check, prefixes their logs, and shuts them all down
together. Open `http://localhost:3000`.

Individual services can be started with `npm run start:broker`,
`npm run start:auth`, `npm run start:game`, `npm run start:score`, and
`npm run start:gateway`, for example while debugging one service.

The project includes a single `.env` at the root containing all required
configuration values ( `JWT_SECRET`, `INTERNAL_API_KEY`, etc.). No separate
`.env.example` files are maintained per service.

## 15. Verification

Automated regression tests run with `npm test` (`node --test`). They cover game
scoring rules, Banana response validation and circuit status, same-origin
enforcement, score idempotency and dead-letter persistence, and JWT session
issue/revoke behaviour.

The service stack passed an end-to-end smoke test through the gateway:

- register and login through the gateway;
- initial game state `none`;
- start a game (publishes `GameStarted` and resets the running score);
- fetch a real Banana puzzle and request a hint;
- submit a correct guess and receive points, with the score projection and
  leaderboard updated through `RoundScored`;
- submit wrong guesses, lose lives, and reach game over through `GameOver`;
- read scores and leaderboard from the Score Service;
- relaunch the stack and confirm per-service databases persist.

## 16. Review notes

This is an individual submission, so review notes are recorded here instead of
in a pull request. Each entry is a design concern raised during extraction and
how it was resolved.

| Change | Concern raised | Resolution |
| --- | --- | --- |
| Service extraction | The monolith and the services both owned `users` | Auth Service became the only owner; the legacy monolith was removed |
| Score updates | A synchronous write could lose an event | MQTT QoS 1, `processed_events` idempotency, and publish-and-confirm |
| Gateway auth | Verification looked duplicated in every service | Gateway checks first; services still verify because they can be called directly |
| JWT claims | Legacy score middleware needed an `id` claim | Removed with the monolith; JWT uses `sub`, `jti`, `iss`, and `aud` |
| Event delivery | At-least-once MQTT can deliver events twice | `eventId` is a unique key in `processed_events` |
| Local startup | Services needed the same secrets | `backend/scripts/dev.js` injects one `INTERNAL_API_KEY`; configs fall back to root `.env` |
| Browser auth | A cookie could be attached to a cross-site form POST | Gateway rejects unsafe methods unless `Origin`/`Referer` matches the host; cookies are `SameSite=Strict` |
| Poison events | Infinite retries could block the consumer | Three attempts with backoff, then persistence in `failed_events` and exposure in `/health` |
| Test evidence | Rules, idempotency, and security had no automated proof | `npm test` runs 18 `node:test` cases covering those paths |

## 17. AI assistance

Generative AI was used to help write parts of the code, as permitted by the
assignment brief. Assisted files include `backend/gateway/src/services/proxy.js`,
`backend/gateway/src/middleware/requireSameOrigin.js`,
`backend/services/game-service/src/services/eventPublisher.js`,
`backend/services/game-service/src/services/bananaService.js`,
`backend/services/score-service/src/services/eventConsumer.js`,
`backend/services/score-service/src/models/scoreModel.js`,
`backend/scripts/dev.js`, and the `backend/test/` suite. All assisted code was
reviewed and tested locally before being committed.

## 18. Theme evidence map

| Theme | Evidence in this repository | Critical discussion point |
| --- | --- | --- |
| Version control | `feature/service-architecture` branch, small commits, fast-forward merge, `v1.0` and `v2.0-service-architecture` tags, review notes in section 16 | Small commits and review notes keep a service split reviewable; without them a large extraction hides ownership mistakes |
| Event-driven programming | MQTT QoS 1 events, `processed_events` idempotency, retry with backoff, `failed_events` dead-letter table, health counters | Async decouples game play from score projection, but at-least-once delivery requires idempotency and poison-message handling |
| Interoperability | HTTP/JSON service contracts, MQTT topic contract, Banana API adapter with validation, timeout, retry, circuit breaker and health status | A third-party service can fail or return bad data, so the adapter isolates the rest of the system behind validation and a circuit breaker |
| Virtual identity | bcrypt hashes, JWT with server-side session records, `HttpOnly`/`SameSite=Strict` cookies, same-origin checks, rate limiting, internal API key, session revocation | Stateless JWT alone cannot revoke sessions; server-side session state plus short-lived tokens balances scalability and control |
