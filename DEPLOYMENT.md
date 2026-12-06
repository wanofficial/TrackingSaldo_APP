# Deployment guide — TrackingSaldo

Target: **Vercel Services** for the Next.js frontend and Express API, with **Netlify Database** for PostgreSQL. Because the app itself is not deployed to Netlify, create the database manually in the Netlify dashboard and copy its connection string into Vercel. The existing MySQL database and migration history remain available for the optional one-time data copy.

## Free-plan notes

- Vercel Services are currently in Beta. Confirm plan availability and current usage limits in the Vercel account.
- Netlify Database uses Netlify plan credits. A Vercel-hosted API still consumes the Netlify database's compute/bandwidth credits.
- Keep attachments disabled and maintain a separate backup for important financial records.

Sources: [Vercel Services](https://vercel.com/docs/services), [Vercel Express](https://vercel.com/docs/frameworks/backend/express), [Netlify pricing](https://www.netlify.com/pricing/), and [Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/).

## Vercel project setup

1. Import `wanofficial/TrackingSaldo_APP` into Vercel. Keep the project root at the repository root so Vercel reads `vercel.json`; the two services have their own roots.
2. In Netlify, manually create a PostgreSQL database for this project and copy its connection string. Do not deploy the Express app to Netlify.
3. The repository config defines these services:
   - `backend`: Express from `backend/`, publicly routed at `/api/*`.
   - `frontend`: Next.js from `frontend/`, publicly routed for all other paths.
4. Configure the following Vercel environment variables (keep secrets in the Vercel dashboard):

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | PostgreSQL connection string for the Netlify Database |
   | `JWT_SECRET` | Long random secret, at least 32 characters |
   | `NODE_ENV` | `production` |
   | `COOKIE_SAME_SITE` | `lax` (frontend and API share the Vercel origin) |
   | `CORS_ORIGIN` | Exact Vercel origin, e.g. `https://your-project.vercel.app` |
   | `ALLOW_ATTACHMENTS` | `false` |
   | `APP_TIMEZONE` | `Asia/Jakarta` |

   Vercel does not automatically receive Netlify's `NETLIFY_DB_URL`; copy the database connection string directly into Vercel's `DATABASE_URL` setting. Never put it in Git or chat.
5. Apply the PostgreSQL Prisma migrations once from a trusted machine with the production database URL configured locally:

   ```powershell
   cd backend
   npm run prisma:generate
   npm run prisma:migrate:deploy
   ```

6. Deploy from Vercel. Test `https://YOUR-PROJECT.vercel.app/api/health`; it should return `200`.

The browser calls same-origin `/api/*`. Vercel's top-level service rewrites route that path to Express; the frontend's Next.js rewrite remains only for local development. No service binding is configured: the frontend does not make server-to-server calls to the backend. Browser requests use the public `/api/*` route. If a future server-side function calls the backend, add a binding to the calling service and use its injected URL at runtime.

## Existing MySQL data (optional)

The one-time migration copies projects, catalogs, transactions, and admin password hashes into an empty PostgreSQL database. It intentionally omits sessions, leaves MySQL untouched, and defaults to dry-run.

1. Put `MYSQL_SOURCE_URL` and `POSTGRES_TARGET_URL` in the ignored local `backend/.env`; do not share these values in chat.
2. From the repository root, generate the isolated legacy client and review the dry-run counts:

   ```powershell
   npm --prefix backend run prisma:generate:mysql-migration
   npm --prefix backend run db:migrate:mysql-to-postgres
   ```

3. If the destination is empty and the counts are expected, explicitly copy the data:

   ```powershell
   npm --prefix backend run db:migrate:mysql-to-postgres -- --apply
   ```

If starting with an empty database, create the first admin against PostgreSQL using `npm --prefix backend run admin:create -- --email=... --password=...`.

## Verify

- `/api/health` returns `200`.
- Login works and protected routes return `401` without a session.
- Create a test project and transaction; verify report totals, then remove test data.
- Confirm Vercel and Netlify Database usage is within current plan limits.

