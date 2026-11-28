# Deployment guide — TrackingSaldo

Target: **Vercel** (Next.js frontend), **Render** (Express API), and a **managed MySQL-compatible database** (for example TiDB Cloud Starter). Never use PostgreSQL/Neon and never commit credentials.

## 1. Database

1. Create a MySQL-compatible cluster and database (for example `tracking_saldo`).
2. Enable TLS and copy the connection string, e.g. `mysql://USER:PASSWORD@HOST:4000/tracking_saldo?sslMode=VERIFY_IDENTITY`.
3. Verify the provider supports: enums, `DECIMAL(18,2)`, foreign keys, composite unique indexes, and composite foreign keys. Confirm free-tier row/storage/connection quotas before launch.
4. Apply migrations once from a trusted machine or Render shell:

```bash
cd backend
DATABASE_URL='mysql://USER:PASSWORD@HOST:PORT/tracking_saldo?sslMode=VERIFY_IDENTITY' npx prisma migrate deploy
```

Migrations are forward-only. Back up the database before deploying a schema change.

## 2. Backend on Render

Create a **Web Service** from the `backend` directory.

| Setting | Value |
| --- | --- |
| Runtime | Node |
| Build command | `npm install && npm run prisma:generate && npm run build` |
| Start command | `npm run start` |
| Health check path | `/api/health` |

Environment variables (set them in Render, never in Git):

| Variable | Production value |
| --- | --- |
| `DATABASE_URL` | TLS MySQL-compatible URL from step 1 |
| `PORT` | `4000` (Render injects its own; the app reads `PORT`) |
| `CORS_ORIGIN` | `https://YOUR-FRONTEND.vercel.app` |
| `JWT_SECRET` | Long random secret used as the session HMAC key |
| `SESSION_COOKIE_NAME` | `tracking_saldo_session` |
| `SESSION_TTL_HOURS` | `12` |
| `LOGIN_RATE_LIMIT_MAX` | `5` |
| `COOKIE_SAME_SITE` | `none` (frontend and API are on different sites) |
| `NODE_ENV` | `production` (forces `secure` cookies) |
| `APP_TIMEZONE` | `Asia/Jakarta` |
| `ALLOW_ATTACHMENTS` | `false` until object storage is configured |

`app.set("trust proxy", 1)` is already enabled so `express-rate-limit` sees the client IP behind Render's proxy.

## 3. Frontend on Vercel

Import the repository and set the **Root Directory** to `frontend`.

| Variable | Value |
| --- | --- |
| `API_UPSTREAM_URL` | `https://YOUR-BACKEND.onrender.com/api` (server-only) |
| `NEXT_PUBLIC_API_URL` | `/api` (default; browser calls the same-origin proxy) |

Next.js rewrites `/api/:path*` to `API_UPSTREAM_URL/:path*`, so the browser never needs to know the backend host and CORS is not involved in normal app traffic. No backend secrets belong in Vercel.

## 4. Admin bootstrap

There is no public signup endpoint. After the database is migrated, run exactly once against the production `DATABASE_URL`:

```bash
cd backend
npm run admin:create -- --email='admin@your-domain.com' --password='a-long-random-password'
```

Store the credentials in a password manager/secret store. The command refuses to create a second admin and never prints the password.

## 5. Post-deploy verification

- `GET /api/health` → `200`.
- `GET /api/projects` without cookie → `401`.
- Login through `/login`, then `GET /api/auth/me` → admin email.
- Create a project + income/expense catalogs + one transaction; verify dashboard KPIs and `/reports` totals match to 2 decimals.
- Download an Excel export and confirm the five sheets and signed transaction total.
- Logout, then retry a protected endpoint → `401`.
- Confirm the session cookie has `HttpOnly; Secure; SameSite=None` and that CORS allows only the Vercel origin.

## 6. Known production decisions

- `npm audit` currently reports advisories in Prisma 6 CLI dependencies and ExcelJS/uuid that call for major upgrades. Upgrade only after compatibility testing (Prisma 7 / ExcelJS 3); do not force a breaking change without rerunning migrations, tests, and the export smoke.
- Attachments are stored locally in development only. Keep `ALLOW_ATTACHMENTS=false` until an object-storage provider and signed URLs are implemented.
- No balances are stored; all totals are recalculated from `Transaction` rows on every request. Preserve transaction history when archive/delete rules are changed.
