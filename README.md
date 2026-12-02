# Farm Management

Application to manage livestock farms: farms, animals, and the running record
of everything that happens to each animal over time — weight, health,
reproduction, movements, and notes. Web-first and responsive, built to be
usable on a phone in the field.

## Repository layout

Backend and frontend live in this single repository, separated by top-level
folders, and are deployed independently. The backend API is the contract
(OpenAPI); clients are thin.

| Folder  | Contents                                                           |
| ------- | ------------------------------------------------------------------ |
| `docs/` | Project plan, visual design spec, design tokens, and HTML mockups  |
| `api/`  | Backend — NestJS + Prisma + PostgreSQL                             |
| `web/`  | Frontend — React + Vite + Tailwind + shadcn/ui (Spanish-first SPA) |

See `docs/project-plan.md` for goals, architecture, data model, and roadmap.

## Quick start

After the one-time setup below (`.env` files), `make dev` starts the
database, applies pending migrations and runs the API and web together;
run `make` to list the other shortcuts.

## Database changes

The schema lives in `api/prisma/migrations`, one folder per change, applied
in order and recorded in the `_prisma_migrations` table. Migrations are
plain SQL written by hand (the schema uses CHECK constraints and expression
indexes that Prisma's schema file can't express, so don't use
`prisma migrate dev`):

1. Create `api/prisma/migrations/<YYYYMMDDHHMMSS>_<name>/migration.sql`.
2. `make migrate` applies it locally.
3. `cd api && pnpm prisma db pull && pnpm prisma generate` updates the
   Prisma schema and client to match.

Production gets it on the next deploy.

## Quick start (API)

```bash
cd api
cp .env.example .env    # fill in local credentials
docker compose up -d    # PostgreSQL 17
pnpm install
pnpm db:migrate         # create or update the schema (prisma/migrations)
pnpm seed               # seed the organization and owner user (SEED_* vars)
pnpm start:dev          # → http://localhost:3000/api/v1/health
```

Swagger UI at `http://localhost:3000/api/docs`.

## Quick start (web)

With the API running:

```bash
cd web
pnpm install
pnpm dev                # → http://localhost:5173 (proxies /api to :3001)
```

Log in with the seeded owner user. The MVP covers the herd dashboard, animals
with per-animal records (weights, health events, notes), farms, breeds, and
CSV herd import — see `web/README.md` for details.
