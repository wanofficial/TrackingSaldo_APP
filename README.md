# TrackingSaldo_App

Project-based financial management system: saldo (main fund) → projects (catalog) → income/expense transactions (optional project-specific catalogs) → real-time reports and Excel/PDF export. Every project transaction automatically updates its parent saldo.

**Stack:** Next.js (App Router, TypeScript, Tailwind, Recharts) hosts both the UI and same-origin `/api/*` Route Handler; that handler adapts the existing Express routes/controllers and Prisma services. PostgreSQL is used for deployment. The previous local MySQL database and migrations are retained under `backend/legacy/mysql` for optional data transfer.

## Phase 1 status (historical)

The original implementation used MySQL locally. Its schema and migration files are archived; the active Prisma schema now targets PostgreSQL. The local MySQL database was not changed during this switch.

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

The active PostgreSQL migration is in `backend/prisma/migrations`. Original MySQL migrations remain in `backend/legacy/mysql/migrations`.

### Verified database integrity

`node -r dotenv/config scripts/verify-db.mjs` (from `backend/`) confirmed, inside a rolled-back transaction:

- Prisma connects to `tracking_saldo`.
- `Decimal(18,2)` round-trips exactly (`1234567.89`).
- Transaction with a catalog from another project is **rejected** by the composite FK.
- `INCOME` transaction with an `EXPENSE` catalog (and vice versa) is **rejected** by the composite FK.
- Projects and catalogs with transaction history **cannot be deleted** (`ON DELETE RESTRICT`).

The composite foreign key `Transaction(projectId, catalogId, type)` → `Catalog(projectId, id, type)` is preserved in PostgreSQL. Rows with `catalogId = NULL` remain valid. Production database verification is pending until a PostgreSQL target is connected.

## Folder structure

```
frontend/src/app/...          pages and API catch-all Route Handler
frontend/src/components/...   layout, feature components, ui, charts
frontend/src/services/        typed API clients
frontend/src/hooks/           React Query hooks
frontend/src/lib/             API client, money/date helpers
backend/src/                  Express routes/controllers/services used by the Next API adapter
backend/prisma/               schema.prisma + migrations
backend/legacy/mysql/         archived MySQL schema/migrations + export client config
backend/src/config/           env, cors, prisma client
backend/src/{controllers,services,routes,middlewares,validators,utils,types}/
backend/scripts/verify-db.mjs constraint verification utility
backend/tests/                 unit + integration tests (Phase 9)
```

## Local setup

```powershell
cd D:\Project\TrackingSaldo_APP
npm install --prefix backend
npm install --prefix frontend

Copy-Item backend\.env.example backend\.env          # used by standalone backend tests/scripts
Copy-Item frontend\.env.example frontend\.env.local  # set DATABASE_URL and JWT_SECRET here

cd frontend
npm run build
npm run dev
```

The Next.js API Route Handler hosts `/api/*`; a separate Express server is not needed for the app. Backend-only tests and database scripts can still be run from `backend/`.

Useful commands:

```powershell
npm run prisma:studio   # backend/ — inspect data
npm run db:verify       # backend/ — re-run constraint checks
npx prisma migrate status
```

## Environment variables

`frontend/.env.local` is gitignored and supplies `DATABASE_URL` and `JWT_SECRET` to the Next.js API route. The Vercel project must use `frontend/` as its Root Directory and set the same values in Vercel project settings. The one-time migration script separately requires `MYSQL_SOURCE_URL` and `POSTGRES_TARGET_URL` in local `backend/.env`. Never put database credentials in Git or chat.

## Financial rules

- `amount DECIMAL(18,2)`; money is transported as decimal strings and summed with Prisma/SQL aggregates or `decimal.js` — never JavaScript floats as source of truth.
- `Saldo.balance` is the one stored balance. It is adjusted atomically (advisory lock + the same database transaction as the write) whenever a transaction is created, edited, or deleted (`INCOME` adds, `EXPENSE` subtracts) and when funds are topped up or withdrawn. Project and report summaries are still recalculated from transactions.
- Expenses (or any edit that lowers a fund) are rejected when they would exceed the parent saldo's available funds. Legacy negative funds may keep their deficit but cannot be made worse. Deleting a transaction is never blocked by this rule.
- Date-only values are `DATE` / `YYYY-MM-DD` strings, displayed as `dd MMM yyyy` in `Asia/Jakarta`; currency format is `Rp 1.000.000` (`id-ID`).

## Phase 2 status (completed)

Backend endpoints under `/api/projects`: `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `PATCH /:id/status`, `DELETE /:id`. Validation is handled with Zod; controllers, services, routes and error handling are separate. Responses use `{ success, data, meta? }`. Project totals are aggregated with Prisma `groupBy` over `Decimal` amounts — no stored balance.

Frontend: shared pink design system, collapsible sidebar/mobile drawer, consistent topbar, `/projects` (search, status filter, sort, pagination, archive/reactivate, delete confirmation), `/projects/new`, `/projects/[id]`, `/projects/[id]/edit` with React Hook Form + Zod, React Query, toasts, skeletons, empty/error states.

Verification: `npm run typecheck` (backend), `npm run build` (frontend), `scripts/smoke-projects.ps1` (all endpoints, expected 201/200/409/400/404), and runtime checks of `/projects` and `/projects/new` both returned HTTP 200. Smoke-test data was deleted; the database is left empty.

## Phase 3 status (completed)

Backend endpoints under `/api/projects/:projectId/catalogs`: `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `PATCH /:id/status`, `DELETE /:id`. Catalog `type` is immutable after creation (transactions reference it through the composite FK). Code is unique per project; name is unique per project and type (case-insensitive). Archived projects are read-only; catalogs with transaction history cannot be deleted (use `INACTIVE` instead). Each catalog reports transaction count and total amount recalculated with Prisma `groupBy` on `Decimal`.

Frontend: `/projects/[id]/catalogs` with type/status filters, search, sorting, pagination, pink modal form (React Hook Form + Zod), status/delete confirmations, mobile cards, read-only banner for archived projects. Entry points added to the project detail page and project list; topbar shows dynamic sub-page titles.

Default catalogs (44 `EXPENSE`, 10 `INCOME`) can be seeded into `PR001` and `PR002` with `npm run catalogs:seed` from `backend/`. The script is idempotent (`skipDuplicates`) and accepts `--projects=PR001,PR002` to target other existing projects. It never modifies catalogs that already exist.

Verification: backend `typecheck`, frontend `build`, `npm run smoke:catalogs` (21 request scenarios including duplicate rejection, cross-project 404, decimal total `125000.50`, history delete protection, archived read-only), and runtime HTTP 200 for `/projects/[id]/catalogs` with real data. All test data was removed.

## Phase 4 status (completed)

Backend endpoints under `/api/transactions`: `GET /` (project/catalog/type/date-range/search filters, sorting, pagination), `POST /`, `POST /transfer`, `GET /:id`, `PUT /:id`, `DELETE /:id`, `GET /:id/attachment`. `POST /transfer` moves funds between two different projects atomically: it writes an `EXPENSE` on the source project ("Transfer ke …") and an `INCOME` on the destination project ("Transfer dari …"), checking the source parent saldo's available funds. The list `meta` carries income/expense/balance totals computed over the **full filtered set** with Prisma `groupBy` on `Decimal`, not just the current page. Amounts are validated decimal strings (max 2 fraction digits, > 0). **The catalog is optional** (`catalogId` may be omitted, `null`, or an empty multipart field); when supplied, project/catalog/type consistency is checked in the service and enforced by the composite FK. Archived projects and inactive catalogs reject new/updated transactions; archived projects also reject transaction deletion. Catalog-less transactions still count toward summaries and appear as “Tanpa katalog” rows in the by-catalog report.

Attachments are enabled by default (`ALLOW_ATTACHMENTS=true`; set `false` to disable upload handling). Up to 10 files per transaction, 5 MB each, JPG/PNG/WEBP/PDF only. When `BLOB_READ_WRITE_TOKEN` is configured, files are stored in private Vercel Blob storage; otherwise a local fallback stores them under `UPLOAD_DIR` (default `backend/uploads`, or `frontend/uploads` when hosted by the frontend; both are gitignored). The transaction form accepts multiple files in one pick or across picks. The transaction table lists each attachment with preview (`?preview=1`, inline) and download (attachment disposition) actions through authenticated `/api/transactions/:id/attachments/:attachmentId` (and legacy `:id/attachment`), and files are replaced or removed with the transaction. The frontend always exposes the picker and does not need `NEXT_PUBLIC_ALLOW_ATTACHMENTS`.

Frontend: `/transactions` with summary cards, saldo → project → type → catalog cascading selects, date range, search, sorting, pagination, pink modal form (React Hook Form + Zod), delete confirmation, and mobile cards. “Tambah Transaksi” records either a regular transaction (Saldo selector filters the project list) or a “Transfer Antar Saldo” (source saldo/project → destination saldo/project) with a live preview of both generated descriptions. `?projectId=` from the project detail page preselects the project; Next 16 `useSearchParams` usage is wrapped in `Suspense`.

Verification: backend `typecheck` and `build`, frontend `build`, `npm run smoke:transactions` (30 request scenarios including decimal totals `175000.50`, rejected cross-project/wrong-type/invalid amounts, inactive catalog 409, archived read-only), and runtime HTTP checks. All test data was removed.

## Phase 5 status (completed)

Backend report module under `/api/reports`: `GET /summary`, `GET /monthly`, `GET /by-catalog`, `GET /by-project`, `GET /fund-flow`. All endpoints share saldo/project/catalog/type/date-range/search validation and the same `where` builder used by the transaction list. `saldoId` filters transactions through `project.saldoId` (saldo is the main fund), including Excel/PDF exports. Every amount is returned as a decimal string; summary reports are computed with Prisma `groupBy` from transactions. Monthly buckets include zero-transaction months between the first and last data point (or between explicit `from`/`to` bounds). Reports intentionally include archived projects so historical data stays visible.

`GET /fund-flow` (the **Alur Dana** view) accepts only saldo, project and date-range filters so transfer pairs are never split by type/catalog/search. It separates external income/expense from internal transfers: transfers created through `POST /api/transactions/transfer` share a `transferGroupId` (migration `20261226000000_add_transfer_group`) linking the source `EXPENSE` and destination `INCOME` rows. The report pairs a group only when exactly one expense and one income of the same amount exist on different projects; incomplete or legacy unlinked rows are treated as ordinary external flow so totals still reconcile with the ledger. The response contains `summary` (`externalIncome`, `externalExpense`, `transferIn`, `transferOut`, `transferCount`, distinct `transferTotal`, `netFlow`), `transfers` (date, amount, optional note, `from`/`to` project + parent saldo, `sameSaldo`), and `saldos` (per-fund flow rows). When a project filter hides one transfer leg, the counterpart is loaded for direction display but only in-scope legs affect totals. Transfers recorded before this migration have no group id and therefore count as ordinary income/expense.

The shared transaction filter builder was extracted to `backend/src/utils/transaction-filter.ts`, so list and report filters cannot drift apart.

Frontend: `/reports` with saldo/project/type/date filters, summary cards, the **Alur Dana** panel at the top, monthly table, catalog breakdown, and cross-project breakdown. The **Breakdown per Katalog** table shows 10 deterministic rows per page via client-side pagination; the saldo/project dropdowns stay consistent (choosing a saldo clears the project, choosing a project selects its saldo) and reset the catalog page. Excel/PDF export always uses the full catalog list for active filters, ignoring UI page/pageSize parameters. The Alur Dana panel shows four flow metrics (external money in/out, internal transfers, net flow), transfer direction cards (`Dari` → `Ke` with project, parent saldo, date, note, and same/cross-saldo badge), and an `Arus per Saldo` table. It follows only the project and date filters and states that the type filter is ignored so both transfer legs stay visible; when type is "Semua jenis", Arus Bersih equals the Saldo summary card. Dana Awal and fund adjustments (`/api/saldos/:id/funds`) are not transactions, so they change the stored saldo balance but are excluded from transaction-based reports; the panel explains this. Editing or deleting one transfer leg is still allowed and falls back to external flow, and the transaction edit/delete dialogs warn about breaking the pair. Values are displayed with two decimal places via `decimal.js`. Invalid date ranges disable queries and show a warning. Charts and Excel export remain planned for Phases 6 and 7.

Verification: backend `typecheck`/`build`, `npm run smoke:reports` (18 requests including zero-month buckets, archived-project inclusion, decimal totals `225000.50`, and invalid range/type rejection), frontend `build`, and runtime HTTP check of `/reports`. All test data was removed.

## Phase 6 status (completed)

Dashboard at `/dashboard` (and `/` now redirects there) shows real data from the Phase 4/5 endpoints; no backend or schema changes were needed. Period selector (`year`, last 6 months, all data) and optional project filter are translated into the existing `ReportFilters`.

Recharts components live in `frontend/src/components/charts/`: monthly income/expense area chart, income-vs-expense donut, and top-5 catalogs bar chart. Decimal strings are converted to numbers only at the rendering boundary; tooltips use `decimal.js` formatting. Recent transactions come from `/api/transactions?limit=5`. Loading skeletons, empty states, error retry, responsive grids, and pink tooltips follow the shared design system.

Verification: frontend `build`, runtime `/dashboard` → 200, root path contains the Next 16 `NEXT_REDIRECT;replace;/dashboard;307` payload, and API checks confirmed decimal totals `15000.25`/`4000.00`, 2 monthly buckets, and the 5-item recent list query. Test data was removed.

## Phase 7 status (completed)

`GET /api/reports/export` streams an `.xlsx` workbook and `GET /api/reports/export/pdf` streams a PDF, both using the same validated `ReportFilters` and the same report logic as the API. The Excel workbook has five sheets: `Ringkasan` (filter metadata + totals), `Bulanan`, `Per Katalog`, `Per Proyek`, and `Transaksi` (filtered row-level detail, signed amounts so `SUM` yields the balance, plus a total row). The PDF mirrors the same sections with repeated table headers on page breaks, wrapped long text, page numbers, and a sign-off for Septiana Sukma Dewi. Transaction rows are capped at 50,000 in both formats, and the cap is noted in the output. Decimal strings remain the source of truth; numeric Excel cells are produced only at write time with `#,##0.00` formatting.

Frontend `/reports` has **Export Excel** and **Export PDF** buttons that download the blob with the server-provided filename, show loading/success/error toasts, and are disabled for an invalid date range.

Verification: backend `typecheck`/`build`, `npm run smoke:export` (downloads both files; checks the five Excel sheets, totals `150000.50`/`20000.00`/`130000.50`, zero-month bucket, signed transaction total, total row, PDF content type, and `%PDF` signature), frontend `build`, and runtime export responses 200 with the correct content types. Test data was removed.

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

Backend tests use Vitest (`npm test`): unit tests cover `buildTransactionWhere`, Zod schemas (including the optional catalog field), P2002 error serialization, and local binary-safe attachment fallback; the Supertest suite covers public health, protected 401s, generic auth failures, secure cookie login, full CRUD + decimal totals, invalid filters, XLSX/PDF export, logout invalidation, duplicate keys, merged date validation, archived-project rules, zero-filled monthly buckets, deterministic pagination, export filter validation, optional-catalog create/update/clear, and multipart attachments (multiple files per transaction, preview vs download disposition, replacement, clearing). Tests run against a separate `tracking_saldo_test` database (`npm run db:test` prepares it), leaving development data untouched. 33 tests pass.

Production preparation is documented in `DEPLOYMENT.md`: one Next.js Vercel project hosts the UI and API route, using PostgreSQL and an optional guarded MySQL data copy. The browser calls same-origin `/api/*`.

Verification: backend `npm test` (30 passed), `typecheck`, `build`, `db:verify` (nullable catalog accepted, cross-project/wrong-type still rejected); frontend `build`, `lint`; runtime `/login`, `/dashboard`, `/reports`, `/projects`, `/transactions` → 200; API health → 200. No credentials are stored in the repository.

## Dashboard music

The dashboard includes a music card (`Musik untuk menemanimu`) for searching a song title or pasting a song URL, then playing it inline with play/pause, seek, volume, and optional YouTube/Spotify links. Audio and metadata are proxied through same-origin Route Handlers under `frontend/src/app/api/music/`:

- `GET /api/music/search?q=...` — runs `prepare` → `fetch` and returns normalized song metadata.
- `GET /api/music/prepare?q=...` — resolves a song name/URL to a song ID.
- `GET /api/music/fetch?id=...` — returns normalized song detail.
- `GET /api/music/audio?id=...` — streams the audio, forwarding `Range` requests and `206 Partial Content`.

The upstream base URL defaults to `https://bhindi1.ddns.net/music/api` and can be changed with server-side `MUSIC_API_BASE_URL` (never expose it as `NEXT_PUBLIC_`). The payload parser accepts common wrapper shapes (`data`, `result`, `song`, `track`, `urls`, etc.) and field variants for title, artist, thumbnail, duration, audio, YouTube, and Spotify. If the detail call fails after a song ID is resolved, the player falls back to the proxied audio endpoint for that ID.

## Saldo as the main fund (Phase 10)

`Saldo` is now the top-level entity: every project belongs to one saldo (`Project.saldoId`, required), and projects act as its catalog. The saldo holds the stored `balance` that transactions update automatically.

- Backend `/api/saldos`: `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `POST /:id/funds` (top up or withdraw), `DELETE /:id` (only when no project belongs to it). `GET /:id` returns the project catalog with each project's computed balance.
- Projects accept an optional `saldoId` (the oldest fund is used when omitted, and one is created on demand for legacy callers), can be filtered with `?saldoId=`, and can only move to another saldo while they have no transactions.
- The migration `20261220000000_add_saldo` backfills existing projects into one `SALDO-UTAMA` fund whose starting balance equals the existing ledger, so historical data is preserved.
- Frontend: `/saldos` (search, sort, pagination, create/edit/delete, top-up/withdraw) and `/saldos/[id]` (fund stats and project catalog), plus saldo selection on the project form, a saldo filter on `/projects`, and a "Dana Saldo" card on the dashboard.
- Transactions: “Tambah Transaksi” can record a regular income/expense (with a Saldo selector that filters projects) or an inter-project transfer. A transfer writes two ledger rows in one database transaction — an `EXPENSE` on the source project and an `INCOME` on the destination project — so project/report totals stay accurate while the parent saldo balance nets to zero for same-saldo moves.
- Reports: `GET /api/reports/fund-flow` and the "Alur Dana" panel on `/reports` separate external income/expense from internal transfers using the shared `transferGroupId` (migration `20261226000000_add_transfer_group`), show each transfer once as `Dari → Ke`, and summarize net flow per saldo. Legacy/unpaired rows fall back to external flow.
- Reports saldo filter & catalog pagination: `/reports` can scope every panel and export to a saldo (`saldoId` on all `/api/reports/*` endpoints and `/api/transactions`), with the project dropdown narrowed to that saldo. Report totals are derived from transactions, while `Saldo.balance` also includes Dana Awal and `/funds` adjustments, so they naturally differ; the report states this explicitly.
- Verification: backend `npm run db:test`, `npm test` (51 passed, including fund-flow, saldo-filter and export-parity integration tests), `typecheck`, `build`, `db:verify`; frontend `npx tsc --noEmit`, `npm run lint` (only 3 pre-existing warnings), `npx next build`; browser E2E with 3 projects, 2 saldos, income/expense and 2 transfers verified saldo balances, project summaries, transaction list, all report endpoints and the `/reports` Alur Dana panel (project/type/date filters, empty/invalid range, action warnings), plus saldo and project creation from real UI forms; test data removed and local database restored.
- Audit fixes: same-saldo transfers no longer get rejected by the temporary source-balance dip (net zero fund effect); transaction delete reads and validates inside the ledger lock; moving a project to another saldo holds the ledger lock while checking that it is empty; transfer notes survive both projects being renamed; `/projects/new?saldoId=...` reliably preselects the fund.

## Roadmap

1. ✅ Project initialization, database, schema, migration, verified constraints
2. ✅ Project management API + UI (CRUD, search, status filter, sort, pagination, archive, per-project financial summary)
3. ✅ Project-specific catalog management (CRUD, type/status filter, search, sort, pagination, per-catalog totals, archive read-only, history protection)
4. ✅ Transactions with dynamic catalog filtering, pagination, attachments (feature-flagged)
5. ✅ Decimal-safe financial aggregation and report filters
6. ✅ Dashboard with real data and Recharts
7. ✅ Reports and filtered Excel export
8. ✅ Single-admin authentication and API hardening
9. ✅ Tests and deployment preparation (Next.js API route on Vercel, PostgreSQL)
10. ✅ Saldo as the main fund: stored balance, project catalog under saldo, automatic balance updates, data migration

## Known items to resolve before production

- `npm audit` reports advisories in Prisma 6 CLI dependencies and ExcelJS/uuid that require major upgrades (Prisma 7 / ExcelJS 3). Address deliberately in Phase 9 with compatibility testing rather than forcing a breaking change now.
- Attachments default to local filesystem storage for development. On Vercel serverless, local files are ephemeral; connect a private Vercel Blob store (`BLOB_READ_WRITE_TOKEN`) for durable production attachments, or set `ALLOW_ATTACHMENTS=false` to disable uploads explicitly. The Next API route encodes responses as binary-safe base64 so attachments, PDF, and XLSX downloads stay byte-exact.
- A PostgreSQL provider/database and production secrets must be configured before production login or data operations can work.
