# TrackingSaldo_App

Project-based financial management system: projects → project-specific income/expense catalogs → transactions → real-time reports and Excel export.

**Stack:** Next.js (App Router, TypeScript, Tailwind, Recharts) · Express (TypeScript, Zod, Prisma) · MySQL (DBngin locally, MySQL-compatible cloud in production).

## Phase 1 status (completed)

Verified local environment:

| Item | Value |
| --- | --- |
| Node.js | v24.11.1 |
| npm | 10.9.2 |
| DBngin MySQL | 8.4.2, running (not modified) |
| Host / port | `127.0.0.1:3306` |
| Login used | `root` (empty password, per project owner's choice) |
| Application database | `tracking_saldo` (new; `codeflix` and `erp_system` untouched) |
| Frontend scaffold | Next.js 16.4.6, Tailwind v4, React 19 |
| Backend | Express 5, Prisma 6.19.3, Zod 4 |

Initial migration: `backend/prisma/migrations/20261128121421_init`.

### Verified database integrity

`node -r dotenv/config scripts/verify-db.mjs` (from `backend/`) confirmed, inside a rolled-back transaction:

- Prisma connects to `tracking_saldo`.
- `Decimal(18,2)` round-trips exactly (`1234567.89`).
- Transaction with a catalog from another project is **rejected** by the composite FK.
- `INCOME` transaction with an `EXPENSE` catalog (and vice versa) is **rejected** by the composite FK.
- Projects and catalogs with transaction history **cannot be deleted** (`ON DELETE RESTRICT`).

Mechanism: `Transaction(projectId, catalogId, type)` → `Catalog(projectId, id, type)` composite foreign key, backed by `Catalog(projectId, id, type)` unique index. Both business rules are enforced by MySQL itself, not only in the API.

## Folder structure

```
frontend/src/app/...          pages (dashboard, transactions, projects, catalogs, reports, settings, login)
frontend/src/components/...   layout, feature components, ui, charts
frontend/src/services/        typed API clients
frontend/src/hooks/           React Query hooks
frontend/src/lib/             API client, money/date helpers
backend/prisma/               schema.prisma + migrations
backend/src/config/           env, cors, prisma client
backend/src/{controllers,services,routes,middlewares,validators,utils,types}/
backend/scripts/verify-db.mjs constraint verification utility
tests/                        integration tests (Phase 9)
```

## Local setup

```powershell
cd D:\Project\TrackingSaldo_APP
npm install --prefix backend
npm install --prefix frontend

Copy-Item backend\.env.example backend\.env          # then set DATABASE_URL/secrets
Copy-Item frontend\.env.example frontend\.env.local

cd backend
npx prisma generate
npx prisma migrate dev --name init   # already applied; use migrate status to check
npm run dev

# second terminal
cd frontend
npm run dev
```

Useful commands:

```powershell
npm run prisma:studio   # backend/ — inspect data
npm run db:verify       # backend/ — re-run constraint checks
npx prisma migrate status
```

## Environment variables

`backend/.env` (gitignored) uses `DATABASE_URL="mysql://root@127.0.0.1:3306/tracking_saldo"` for local development. `backend/.env.example` and `frontend/.env.example` contain placeholders only. Production must use a non-localhost MySQL-compatible cloud URL with TLS, separate secrets, and a production CORS origin. Never put database credentials in frontend code.

## Financial rules

- `amount DECIMAL(18,2)`; money is transported as decimal strings and summed with Prisma/SQL aggregates or `decimal.js` — never JavaScript floats as source of truth.
- No stored balance columns; every summary is recalculated from transactions.
- Date-only values are `DATE` / `YYYY-MM-DD` strings, displayed as `dd MMM yyyy` in `Asia/Jakarta`; currency format is `Rp 1.000.000` (`id-ID`).

## Phase 2 status (completed)

Backend endpoints under `/api/projects`: `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `PATCH /:id/status`, `DELETE /:id`. Validation is handled with Zod; controllers, services, routes and error handling are separate. Responses use `{ success, data, meta? }`. Project totals are aggregated with Prisma `groupBy` over `Decimal` amounts — no stored balance.

Frontend: shared pink design system, collapsible sidebar/mobile drawer, consistent topbar, `/projects` (search, status filter, sort, pagination, archive/reactivate, delete confirmation), `/projects/new`, `/projects/[id]`, `/projects/[id]/edit` with React Hook Form + Zod, React Query, toasts, skeletons, empty/error states.

Verification: `npm run typecheck` (backend), `npm run build` (frontend), `scripts/smoke-projects.ps1` (all endpoints, expected 201/200/409/400/404), and runtime checks of `/projects` and `/projects/new` both returned HTTP 200. Smoke-test data was deleted; the database is left empty.

## Phase 3 status (completed)

Backend endpoints under `/api/projects/:projectId/catalogs`: `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `PATCH /:id/status`, `DELETE /:id`. Catalog `type` is immutable after creation (transactions reference it through the composite FK). Code is unique per project; name is unique per project and type (case-insensitive via MySQL collation). Archived projects are read-only; catalogs with transaction history cannot be deleted (use `INACTIVE` instead). Each catalog reports transaction count and total amount recalculated with Prisma `groupBy` on `Decimal`.

Frontend: `/projects/[id]/catalogs` with type/status filters, search, sorting, pagination, pink modal form (React Hook Form + Zod), status/delete confirmations, mobile cards, read-only banner for archived projects. Entry points added to the project detail page and project list; topbar shows dynamic sub-page titles.

Verification: backend `typecheck`, frontend `build`, `npm run smoke:catalogs` (21 request scenarios including duplicate rejection, cross-project 404, decimal total `125000.50`, history delete protection, archived read-only), and runtime HTTP 200 for `/projects/[id]/catalogs` with real data. All test data was removed.

## Phase 4 status (completed)

Backend endpoints under `/api/transactions`: `GET /` (project/catalog/type/date-range/search filters, sorting, pagination), `POST /`, `GET /:id`, `PUT /:id`, `DELETE /:id`, `GET /:id/attachment`. The list `meta` carries income/expense/balance totals computed over the **full filtered set** with Prisma `groupBy` on `Decimal`, not just the current page. Amounts are validated decimal strings (max 2 fraction digits, > 0); project/catalog/type consistency is checked in the service and enforced by the composite FK. Archived projects and inactive catalogs reject new/updated transactions; archived projects also reject transaction deletion.

Attachments are behind `ALLOW_ATTACHMENTS` (default `false`). When enabled: 5 MB limit, JPG/PNG/WEBP/PDF only, stored under `backend/uploads/`, downloaded through a path-validated endpoint, and removed with the transaction. Frontend reads `NEXT_PUBLIC_ALLOW_ATTACHMENTS` to show or disable the upload field.

Frontend: `/transactions` with summary cards, project → type → catalog cascading filters, date range, search, sorting, pagination, pink modal form (React Hook Form + Zod), delete confirmation, and mobile cards. `?projectId=` from the project detail page preselects the project; Next 16 `useSearchParams` usage is wrapped in `Suspense`.

Verification: backend `typecheck` and `build`, frontend `build`, `npm run smoke:transactions` (30 request scenarios including decimal totals `175000.50`, rejected cross-project/wrong-type/invalid amounts, inactive catalog 409, archived read-only), and runtime HTTP checks. All test data was removed.

## Phase 5 status (completed)

Backend report module under `/api/reports`: `GET /summary`, `GET /monthly`, `GET /by-catalog`, `GET /by-project`. All endpoints share project/catalog/type/date-range/search validation and the same `where` builder used by the transaction list. Every amount is returned as a decimal string computed with Prisma `groupBy`; balances are never stored. Monthly buckets include zero-transaction months between the first and last data point (or between explicit `from`/`to` bounds). Reports intentionally include archived projects so historical data stays visible.

The shared transaction filter builder was extracted to `backend/src/utils/transaction-filter.ts`, so list and report filters cannot drift apart.

Frontend: `/reports` with project/type/date filters, summary cards, monthly table, catalog breakdown, and cross-project breakdown. Values are displayed with two decimal places via `decimal.js`. Invalid date ranges disable queries and show a warning. Charts and Excel export remain planned for Phases 6 and 7.

Verification: backend `typecheck`/`build`, `npm run smoke:reports` (18 requests including zero-month buckets, archived-project inclusion, decimal totals `225000.50`, and invalid range/type rejection), frontend `build`, and runtime HTTP check of `/reports`. All test data was removed.

## Phase 6 status (completed)

Dashboard at `/dashboard` (and `/` now redirects there) shows real data from the Phase 4/5 endpoints; no backend or schema changes were needed. Period selector (`year`, last 6 months, all data) and optional project filter are translated into the existing `ReportFilters`.

Recharts components live in `frontend/src/components/charts/`: monthly income/expense area chart, income-vs-expense donut, and top-5 catalogs bar chart. Decimal strings are converted to numbers only at the rendering boundary; tooltips use `decimal.js` formatting. Recent transactions come from `/api/transactions?limit=5`. Loading skeletons, empty states, error retry, responsive grids, and pink tooltips follow the shared design system.

Verification: frontend `build`, runtime `/dashboard` → 200, root path contains the Next 16 `NEXT_REDIRECT;replace;/dashboard;307` payload, and API checks confirmed decimal totals `15000.25`/`4000.00`, 2 monthly buckets, and the 5-item recent list query. Test data was removed.

## Phase 7 status (completed)

`GET /api/reports/export` streams an `.xlsx` workbook using the same validated `ReportFilters` as the report API. Sheets: `Ringkasan` (filter metadata + totals), `Bulanan`, `Per Katalog`, `Per Proyek`, and `Transaksi` (filtered row-level detail, signed amounts so `SUM` yields the balance). Transaction rows are capped at 50,000. Decimal strings remain the source of truth; numeric Excel cells are produced only at write time with `#,##0.00` formatting.

Frontend `/reports` has an **Export Excel** button that downloads the blob with the server-provided filename, shows loading/success/error toasts, and is disabled for an invalid date range.

Verification: backend `typecheck`/`build`, `npm run smoke:export` (downloads the workbook, reads it back with ExcelJS, checks all five sheets, totals `150000.50`/`20000.00`/`130000.50`, zero-month bucket, signed transaction total, and 400 on invalid range), frontend `build`, and runtime export response 200 with the XLSX content type. Test data was removed.

## Phase 8 status (completed)

Single-admin authentication is enforced at the API layer. `POST /api/auth/login` verifies bcrypt, creates a 32-byte random token, stores its HMAC-SHA-256 hash in `Session` with `SESSION_TTL_HOURS` expiry, and sends an `httpOnly` cookie (`secure` in production, `SameSite` from `COOKIE_SAME_SITE`). `POST /api/auth/logout` deletes the session; `GET /api/auth/me` returns only `{ id, email }`. All project, catalog, transaction, and report/export endpoints now use `requireAuth`; health and auth endpoints stay public. Failed credentials and invalid sessions both return a generic 401, and login is rate-limited by `LOGIN_RATE_LIMIT_MAX`. Every `/api` response carries `Cache-Control: no-store`.

Bootstrap the only admin from the CLI (never from a public endpoint and never committed):

```bash
cd backend
npm run admin:create -- --email=admin@example.com --password='your-long-password'
```

Older protected smoke scripts accept an optional `SMOKE_COOKIE` (the raw `Cookie` header from a login response), so they can run against the hardened API without disabling auth.

The frontend has a pink `/login` form (React Hook Form + Zod), an `AuthProvider` that checks `/auth/me` on mount and redirects unauthenticated users, a 401 handler that invalidates the session, and a real admin email + logout button in the topbar. The login route renders without the app shell.

Verification: backend `typecheck`/`build`, `npm run smoke:auth` (public health 200; protected endpoints 401 without cookie; wrong password 401 with no email disclosure; login sets HttpOnly/SameSite cookie; `me`, projects, and reports 200 with cookie; logout invalidates the session; login rate limit returns 429), frontend `build`, and runtime `/login` → 200. Temporary admin and sessions were deleted (verified 0 rows). No schema or migration changes.

## Phase 9 status (completed)

Backend tests use Vitest (`npm test`): unit tests cover `buildTransactionWhere` and the Zod report/login schemas; a Supertest integration suite covers public health, protected 401s, generic auth failures, secure cookie login, full CRUD + decimal totals, invalid filters, XLSX export, and logout invalidation. Tests run against a separate `tracking_saldo_test` database (`npm run db:test` prepares it), leaving development data untouched. 14 tests pass.

Production preparation is documented in `DEPLOYMENT.md`: Vercel frontend, Render API, managed MySQL-compatible DB with TLS, migration and admin bootstrap steps, required environment variables, `COOKIE_SAME_SITE=none` + `secure` cookies, and `trust proxy` for accurate rate limiting. A local production-like run confirmed `HttpOnly; Secure; SameSite=None`, `Cache-Control: no-store`, and a clean dev DB afterwards. The browser calls same-origin `/api/*`; a Next.js rewrite proxies those requests to `API_UPSTREAM_URL`, so local access via `localhost`, `127.0.0.1`, or a LAN IP all work without CORS issues.

Verification: backend `npm test` (14 passed), `typecheck`, `build`; frontend `build`; runtime `/login`, `/dashboard`, `/reports`, `/projects`, `/transactions` → 200; API health → 200. No credentials are stored in the repository.

## Roadmap

1. ✅ Project initialization, database, schema, migration, verified constraints
2. ✅ Project management API + UI (CRUD, search, status filter, sort, pagination, archive, per-project financial summary)
3. ✅ Project-specific catalog management (CRUD, type/status filter, search, sort, pagination, per-catalog totals, archive read-only, history protection)
4. ✅ Transactions with dynamic catalog filtering, pagination, attachments (feature-flagged)
5. ✅ Decimal-safe financial aggregation and report filters
6. ✅ Dashboard with real data and Recharts
7. ✅ Reports and filtered Excel export
8. ✅ Single-admin authentication and API hardening
9. ✅ Tests and deployment (frontend Vercel, backend Render, managed MySQL-compatible DB)

## Known items to resolve before production

- `npm audit` reports advisories in Prisma 6 CLI dependencies and ExcelJS/uuid that require major upgrades (Prisma 7 / ExcelJS 3). Address deliberately in Phase 9 with compatibility testing rather than forcing a breaking change now.
- Attachments use local storage in development only. Production upload requires object storage; otherwise `ALLOW_ATTACHMENTS=false` and the feature is documented as unavailable.
- TiDB Cloud Starter's current free-tier quotas, TLS requirements and MySQL compatibility (FKs, indexes, enums, DECIMAL, composite FKs) must be verified before deployment. PostgreSQL/Neon are explicitly out of scope.
