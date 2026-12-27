# Deploy TrackingSaldo on Vercel

The Next.js app now serves both the UI and `/api/*` from one Vercel project. A Next.js Route Handler adapts the existing Express API so endpoints, validation, authentication, and Prisma services stay consistent. A separate Express service is not required for deployment.

## Vercel project

1. Import `wanofficial/TrackingSaldo_APP` into Vercel.
2. Set **Root Directory** to `frontend`. Keep the framework as **Next.js** and enable **Include source files outside of the Root Directory in the Build Step** so the shared API code and backend dependencies are available.
3. Configure these environment variables for Production (and Preview if needed):

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | PostgreSQL connection string |
   | `JWT_SECRET` | Long random secret, at least 32 characters |
   | `NODE_ENV` | `production` |
   | `COOKIE_SAME_SITE` | `lax` |
   | `ALLOW_ATTACHMENTS` | `true` |
   | `MAX_ATTACHMENT_FILES` | `10` |
   | `MAX_ATTACHMENT_MB` | `5` |
   | `APP_TIMEZONE` | `Asia/Jakarta` |
   | `MUSIC_API_BASE_URL` | `https://bhindi1.ddns.net/music/api` |
   | `CORS_ORIGIN` | The deployed origin, e.g. `https://your-project.vercel.app` |

4. The checked-in `frontend/vercel.json` installs the frontend and backend dependencies, then the build generates the Prisma client from `backend/prisma/schema.prisma` and builds Next.js.
5. Test `https://YOUR-PROJECT.vercel.app/api/health`; it should return JSON with status `ok`.

The API is under the same origin as the frontend, so browser calls use `/api` and do not require a separate service URL or Vercel service binding. Keep `NEXT_PUBLIC_API_URL=/api`.

## Database setup

Create a PostgreSQL database with a provider you choose (Netlify Database is optional) and configure its URL as `DATABASE_URL` in Vercel. Vercel does not automatically receive a Netlify Database URL. Do not commit or send database credentials or `JWT_SECRET` in chat.

Apply the Prisma schema migrations once from a trusted local machine with `backend/.env` set to the target PostgreSQL URL:

```powershell
cd backend
npm run prisma:generate
npm run prisma:migrate:deploy
```

If you are starting with an empty database, create the initial admin after migrations:

```powershell
npm run admin:create -- --email=admin@example.com --password=YOUR_LONG_PASSWORD
```

## Transaction attachments

Create a private Vercel Blob store and connect it to the Vercel project. The connection adds `BLOB_READ_WRITE_TOKEN` for production and preview deployments. Set `ALLOW_ATTACHMENTS=true` in those environments (enabled by default). The form accepts up to 10 JPG, PNG, WEBP, or PDF files, with a 5 MB limit per file, and transactions can hold multiple attachments. Each row in the transaction table offers separate preview (inline) and download actions per attachment.

The attachment table migration is applied with the other Prisma migrations. New files are stored in private Vercel Blob storage and downloaded through the authenticated transaction API. Without `BLOB_READ_WRITE_TOKEN`, uploads fall back to local filesystem storage under `UPLOAD_DIR`, which is convenient for local development but not durable on Vercel serverless. Existing local attachment paths remain read-only compatibility records.

## Dashboard music

The dashboard music player uses same-origin Next.js Route Handlers under `/api/music/*` (`search`, `prepare`, `fetch`, and `audio`). These routes proxy requests server-side to `MUSIC_API_BASE_URL`, which defaults to `https://bhindi1.ddns.net/music/api`. The variable is optional; set it only if the music API host changes. It is server-only and must not be prefixed with `NEXT_PUBLIC_`.

The audio proxy forwards range requests so seeking works and streams the response body without buffering the whole song. The response parser tolerates nested payload wrappers and alternative field names, and the UI falls back to the proxied audio endpoint if detail metadata is unavailable.

## Optional MySQL data copy

The existing MySQL database is not modified. The migration script copies projects, catalogs, transactions, and admin password hashes to an empty PostgreSQL target, omits sessions, groups the copied projects under a generated `SALDO-UTAMA` fund whose balance is seeded from the copied ledger, and defaults to dry-run.

1. Set `MYSQL_SOURCE_URL` and `POSTGRES_TARGET_URL` in the ignored local `backend/.env`.
2. Review row counts without writing:

   ```powershell
   npm run prisma:generate:mysql-migration
   npm run db:migrate:mysql-to-postgres
   ```

3. If the destination is empty and the counts are expected, explicitly apply:

   ```powershell
   npm run db:migrate:mysql-to-postgres -- --apply
   ```

## Limitations

- Serverless local files are not durable; use the private Vercel Blob store described above for transaction attachments.
- Check current Vercel and database provider free-plan limits. Free tiers may pause or change, so keep an independent backup for important financial data.
- Verify `/api/health`, login, a protected endpoint, and report totals after deployment.
