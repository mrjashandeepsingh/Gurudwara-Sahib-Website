# Gurudwara Nirmal Kutiya Sahib website

## Run locally

1. Copy `.env.example` to `.env.local`.
2. Set a private `ADMIN_CODE`.
3. Run `npm start` and open the URL printed in the terminal. Do not use `file://` or a static Live Server extension; those servers cannot answer `/api/*`. If port 3000 is busy, the server selects an available local port.

Without Supabase variables, local development uses SQLite at `data/nirmal-kutiya.db` and stores uploads in `assets/uploads/`. If `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set locally, it uses Supabase instead. Run `database/supabase-schema.sql` in the Supabase SQL Editor before using the remote database.

## Supabase and translation setup

Run `database/supabase-schema.sql` in the Supabase project's SQL Editor. It creates the `events` and `photos` tables, enables row-level security, and creates the public `nirmal-kutiya-assets` bucket. Public visitors can read posters from the bucket; writes go through the authenticated server API.

Set these variables in Vercel **Project Settings → Environment Variables**:

- `SUPABASE_URL`: project URL from Supabase **Project Settings → API Keys**.
- `SUPABASE_SERVICE_ROLE_KEY`: the server-only secret key from **Project Settings → API Keys**. Never put this in browser code or commit it.
- `SUPABASE_STORAGE_BUCKET`: `nirmal-kutiya-assets`.
- `ADMIN_CODE`: a strong private developer sign-in code.
- `SESSION_SECRET`: a long random secret for admin sessions.
- `CRON_SECRET`: a separate long random secret for scheduled expiry cleanup.

The Supabase connection is made with its HTTPS API, so this app does not need a raw Postgres `DATABASE_URL`. If a database password was exposed, reset it in Supabase before using it again. Keep all API and database secrets in Vercel or `.env.local`, never in HTML or JavaScript.

The Developer forms accept English and Punjabi text directly. Punjabi titles and descriptions are optional; the site falls back to English where a Punjabi version is not provided. English titles and event dates are required.

## Push and deploy

Review the changed files, then commit and push your branch to the GitHub repository:

```powershell
git status
git add -A
git diff --cached --check
git commit -m "Connect Supabase and improve samagam admin"
git push origin <your-branch>
```

In Vercel, import the GitHub repository, use the **Other** framework preset, and configure the environment variables above. `vercel.json` runs `npm run build` to compile the CSS and publishes the project root; its rewrites send API paths to the shared Node function in `api/index.js`. Pushes to the connected branch trigger deployments automatically. Vercel starts API functions on requests—`npm start` is only for local development and should not be configured as a long-running production server command.

Expired samagams and their posters are deleted on the first event API request after their end time. The Vercel cron is a daily fallback compatible with Hobby deployments; Pro can use a per-minute schedule by changing the cron expression in `vercel.json`.

Rebuild the compiled stylesheet after editing `src/input.css` with `npm run build:css`.
