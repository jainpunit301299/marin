# PTRM — Personal Trading Risk Manager

PTRM is a personal trading risk management and trading intelligence platform built for Indian options traders.  
**Current Phase:** Phase 1 Foundation (**Paper Trading Only** — live broker connections, live order execution, and AI execution are strictly disabled).

---

## Architecture Overview

- **Monorepo (`npm workspaces`)**:
  - `packages/shared` (`@ptrm/shared`): Shared TypeScript domain contracts, error codes, and Zod validation schemas.
  - `apps/backend` (`@ptrm/backend`): Node.js + Express + TypeScript + MySQL (`mysql2`) + Socket.IO.
  - `apps/frontend` (`@ptrm/frontend`): React + TypeScript + Vite + Tailwind CSS dark trading terminal.
- **Dynamic AI Provider Architecture**: Registry + adapter pattern (`AnthropicClaudeAdapter`, `GoogleGeminiAdapter`) with AES-256-GCM encrypted API keys, normalized error handling, and permanently disabled trade execution.
- **Dynamic Broker Architecture**: Broker-agnostic `IBrokerAdapter` + `BrokerRegistry` (`PaperSimBrokerAdapter`, `AngelOneBrokerAdapter`, `DhanBrokerAdapter`) with explicit capability matrices and Phase 1 live-execution guards.
- **Independent Risk Engine**: Backend `DynamicRiskEngine` reads limits solely from user-configured `trading_risk_profiles` (zero hardcoded capital or risk percentages).

---

## Prerequisites

- **Node.js** `>= 20.0.0` (verified on `v24.16.0`)
- **MySQL** `8.0+` (local installation or Docker via `docker-compose.yml`)

---

## Setup & Installation

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment**:
   ```bash
   cp .env.example .env
   ```
   Update `DB_*`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `ENCRYPTION_KEY` (64 hex chars / 32 bytes):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. **Start MySQL** (if using Docker):
   ```bash
   docker compose up -d mysql
   ```

4. **Run database migrations & development seed**:
   ```bash
   npm run build:shared
   npm run db:migrate
   npm run db:seed
   ```
   Dev seed creates an optional local trader account (`trader@ptrm.local` / `PtrmDev@2026`) and an unconfigured `PAPER` risk profile.

5. **Run in development**:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:4000/api/v1/health`

---

## Verification Commands

- **Typecheck all workspaces**:
  ```bash
  npm run typecheck
  ```
- **Build all workspaces**:
  ```bash
  npm run build
  ```
- **Run unit & integration tests**:
  ```bash
  npm test
  ```
