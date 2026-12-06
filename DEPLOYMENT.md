# Deployment guide — TrackingSaldo

Target: **Vercel for Next.js** and **Netlify Functions + Netlify Database for Express/PostgreSQL**. The local MySQL database is retained as the migration source and is never modified by the migration script.

## Free-plan limits

- Vercel Hobby is intended for personal, non-commercial projects. Check the current eligibility and usage limits before deploying.
- Netlify Free currently uses a limited monthly credit allocation (300 credits in the published plan); database compute/bandwidth and function usage consume credits, and projects may pause at the hard limit.
- Free-plan terms, database availability, and quotas can change. Keep attachments disabled and maintain a separate backup of important financial records.

Sources: [Vercel plans](https://vercel.com/docs/plans), [Netlify pricing](https://www.netlify.com/pricing/), [Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/), and [Express on Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/express/).

## 1. Create the Netlify API and database

1. Connect the repository to Netlify and set the site's **Base directory** to `backend`. The checked-in `backend/netlify.toml` configures the function build and `/api/*` rewrite.
2. In the Netlify project, create/attach a **Netlify Database** before the first deploy. Netlify makes its PostgreSQL connection available as `NETLIFY_DB_URL`; the build uses Prisma migrations.
3. Configure these Netlify environment variables:

   | Variable | Value |
   | --- | --- |
   | `JWT_SECRET` | Long random secret (at least 32 characters) |
   | `NODE_ENV` | `production` |
   | `COOKIE_SAME_SITE` | `none` |
   | `CORS_ORIGIN` | Exact Vercel production origin, e.g. `https://your-app.vercel.app` |
   | `ALLOW_ATTACHMENTS` | `false` |
   | `APP_TIMEZONE` | `Asia/Jakarta` |

   Do not copy database credentials or `JWT_SECRET` into Git, Vercel, or chat.
4. Deploy. The build maps Netlify's `NETLIFY_DB_URL` to Prisma's required `DATABASE_URL`, generates Prisma Client, builds the API, then applies `backend/prisma/migrations` using `prisma migrate deploy`. The Express app runs as a Netlify Function through `serverless-http`; `/api/health` should return `200`.

The API uses Prisma's migration history, so do not add duplicate schema migrations under Netlify's native `netlify/database/migrations` directory. Future schema changes should remain backwards-compatible and be reviewed before production deployment.

## 2. Deploy the frontend to Vercel

1. Import the same repository and set **Root Directory** to `frontend`.
2. Add the server-only variable `API_UPSTREAM_URL=https://YOUR-NETLIFY-SITE.netlify.app/api` for production and preview environments.
3. Keep `NEXT_PUBLIC_API_URL=/api`. The browser calls the same-origin Vercel route; Next.js rewrites it to Netlify.
4. Redeploy after setting the variable. Confirm the login flow works and the cookie is `HttpOnly; Secure; SameSite=None`.

No database URL or JWT secret belongs in Vercel. Set `CORS_ORIGIN` on Netlify to the exact Vercel origin.

## 3. Copy the existing MySQL data (optional)

The one-time migration preserves projects, catalogs, transactions, and admin password hashes. It deliberately omits sessions so everyone must sign in again. It never writes to the MySQL source, requires an empty PostgreSQL target, and defaults to a dry run.

1. After the Netlify database schema has been deployed, set `MYSQL_SOURCE_URL` to the existing MySQL URL and `POSTGRES_TARGET_URL` to the Netlify PostgreSQL URL in the local `backend/.env` (ignored by Git). Do not send either value over chat.
2. From the repository root, generate the isolated legacy MySQL client and inspect the planned row counts:

   ```powershell
   npm --prefix backend run prisma:generate:mysql-migration
   npm --prefix backend run db:migrate:mysql-to-postgres
   ```

3. If the source counts are expected and the destination is empty, run the explicit write:

   ```powershell
   npm --prefix backend run db:migrate:mysql-to-postgres -- --apply
   ```

If the database is intentionally starting empty instead, create the first admin against the PostgreSQL URL using `npm --prefix backend run admin:create -- --email=... --password=...`.

## 4. Verify deployment

- `GET https://YOUR-NETLIFY-SITE.netlify.app/api/health` returns `200`.
- Login from the Vercel site, then confirm authenticated project/report requests work.
- Check that unauthenticated protected API routes return `401`.
- Create and inspect a test project/transaction, then remove the test data.
- Confirm Netlify usage remains within the current free credit allowance and keep an independent database backup.

## Deployment access

No Netlify/Vercel account connection, Git remote, or provider credentials are configured in this workspace. The repository and migration preparation can be completed locally, but the actual deploy requires connecting this repository to the user's Netlify and Vercel accounts. Do not share private keys or database credentials in chat.
