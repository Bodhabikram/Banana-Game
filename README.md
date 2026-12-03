# Banana Quest

Service-based puzzle game for the CIS046-3 Software For Enterprise assignment.

## Structure

```text
.
├── backend/
│   ├── gateway/          HTTP entry point, auth check, static frontend host
│   ├── services/
│   │   ├── auth-service/ JWT sessions, users, internal verification
│   │   ├── game-service/ puzzles, lives, Banana API adapter, MQTT publisher
│   │   ├── score-service/ idempotent event consumer, scores, leaderboard
│   │   └── event-broker/ MQTT broker
│   ├── scripts/dev.js    starts and health-checks the whole stack
│   └── test/             node:test regression suite
├── frontend/             browser UI served by the gateway
├── docs/architecture.md  design, contracts, review notes, theme evidence
├── .env                  local secrets (gitignored)
├── .env.example          shared configuration template
└── package.json          root scripts and dependencies
```

## Run

```powershell
copy .env.example .env
# edit JWT_SECRET and INTERNAL_API_KEY
npm install
npm start
```

Open `http://localhost:3000`.

## Test

```powershell
npm test
```

## Services

| Service | Port | Responsibility |
| --- | --- | --- |
| Gateway | 3000 | Public HTTP API and frontend |
| Auth | 4001 | Registration, login, sessions |
| Game | 4002 | Game state, puzzles, scoring rules |
| Score | 4003 | Score projection and leaderboard |
| Broker | 4004 / 1883 | MQTT events and health endpoint |

See `docs/architecture.md` for the event contracts, security model, alternatives, and video evidence map.
