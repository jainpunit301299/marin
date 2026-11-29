# PTRM — Personal Trading Risk Manager

PTRM is a personal trading risk management and trading intelligence terminal for Indian options traders (**Paper Trading Only** — live broker execution and AI order execution are strictly disabled at the backend boundary).

Frontend and backend are cleanly separated into two completely independent TypeScript codebases served under a single production domain (`https://marine.vyapar1.com`):

- **Frontend (`frontend/`)**: `https://marine.vyapar1.com/` (React 19, TypeScript, Vite, Tailwind CSS)
- **Backend (`backend/`)**: `https://marine.vyapar1.com/api` (Node.js, Express, TypeScript, MySQL `mysql2`, Socket.IO)

---

## Project Structure

```text
.
├── frontend/                  # Standalone React + Vite SPA
│   ├── public/                # Static public assets
│   ├── src/
│   │   ├── config/api.ts      # Centralized API & Socket path config (/api)
│   │   ├── lib/api.ts         # HTTP client using API_CONFIG.baseUrl
│   │   ├── lib/socket.ts      # Socket.IO client using /api/socket.io
│   │   ├── shared/            # Frontend domain types & client Zod schemas
│   │   ├── components/        # Layout shell, UI primitives, Plan Builder
│   │   ├── pages/             # All terminal views
│   │   └── tests/             # Frontend Vitest suite
│   ├── .env.example
│   ├── .env.production
│   ├── package.json
│   └── vite.config.ts
│
├── backend/                   # Standalone Node.js + Express + MySQL API
│   ├── src/
│   │   ├── config/            # Env validation & config (HOST=127.0.0.1)
│   │   ├── db/                # MySQL pool, migrations, seed, E2E verifier
│   │   ├── middleware/        # Auth JWT cookies, Zod validation, rate limits, error JSON
│   │   ├── modules/           # Domain controllers, routes, services, repos, engines
│   │   ├── realtime/          # Authenticated Socket.IO server (/api/socket.io)
│   │   ├── shared/            # Domain contracts & backend Zod schemas
│   │   ├── utils/             # AES-256-GCM crypto, logger, IST time utilities
│   │   ├── app.ts             # Mounts routes at /api and /api/v1
│   │   └── index.ts           # Binds HTTP server to HOST:PORT (private loopback)
│   ├── .env.example
│   └── package.json
│
├── deploy/
│   ├── nginx/marine.vyapar1.com.conf
│   └── pm2/ecosystem.config.cjs
└── docker-compose.yml         # Optional local MySQL 8.0 container
```

---

## Independent Backend Setup (`backend/`)

```bash
cd backend
npm install
cp .env.example .env   # Fill DB credentials, JWT secrets, and 64-hex ENCRYPTION_KEY
npm run typecheck
npm run test
npm run build
npm run db:migrate:prod
npm run start
```

Backend binds privately to `HOST=127.0.0.1` and `PORT` (configurable, e.g. `4000` or `3000`). Health check is available at `/api/health` (and `/api/v1/health`).

---

## Independent Frontend Setup (`frontend/`)

```bash
cd frontend
npm install
cp .env.example .env   # Uses VITE_API_BASE_URL=/api
npm run typecheck
npm run test
npm run build          # Produces standalone static bundle in frontend/dist/
npm run dev            # Local Vite dev server on http://localhost:5173 proxying /api
```

---

## Production Routing (`marine.vyapar1.com`)

See [deploy/nginx/marine.vyapar1.com.conf](deploy/nginx/marine.vyapar1.com.conf) and [deploy/pm2/ecosystem.config.cjs](deploy/pm2/ecosystem.config.cjs):

- `https://marine.vyapar1.com/api/*` (and `/api/socket.io`) reverse-proxies to `http://127.0.0.1:4000` with `proxy_intercept_errors off` so backend JSON errors are preserved.
- `https://marine.vyapar1.com/*` serves static assets from `frontend/dist` with `try_files $uri $uri/ /index.html;` so SPA refreshes on `/trading-plans`, `/analytics`, `/journal`, etc. work seamlessly.
