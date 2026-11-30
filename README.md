# Supabase Todos (test app)

```
web/ (UI, static HTML)  ──►  Edge Function "todos" (API)  ──►  Postgres table "todos" (DB)
   host anywhere              hosted on Supabase              hosted on Supabase
```

| Path | What it is |
|---|---|
| `supabase/migrations/*_create_todos.sql` | DB schema + seed rows (RLS on, no direct browser access) |
| `supabase/functions/todos/index.ts` | REST API: `GET /todos`, `POST /todos`, `PATCH /todos/:id`, `DELETE /todos/:id` |
| `web/index.html`, `web/config.js` | Simple UI that calls the API |

## Option 1 — Run locally (needs Docker Desktop running)

```bash
npx supabase start                 # starts Postgres, API gateway, Studio; applies the migration
npx supabase functions serve       # serves the Edge Function (keep running)
```

Copy the **publishable key** printed by `supabase start` into `web/config.js`
(`SUPABASE_URL` stays `http://127.0.0.1:55321`), then serve the UI:

```bash
npx serve web                      # open the URL it prints
```

Studio (DB browser) is at http://127.0.0.1:55323.

## Option 2 — Publish to Supabase cloud

1. Create a project at https://supabase.com/dashboard (free tier is fine). Note the **project ref**
   (the `xxxx` in `https://xxxx.supabase.co`).
2. Link and deploy the DB + API:

   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push --remote            # creates the todos table (without --remote it targets the LOCAL stack)
   npx supabase functions deploy todos      # deploys the API
   ```
3. Edit `web/config.js`:
   - `SUPABASE_URL`: `https://<project-ref>.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY`: Dashboard → Project Settings → API Keys → publishable key
4. Host the UI (Supabase doesn't host frontends):
   - **Quickest:** drag the `web/` folder onto https://app.netlify.com/drop
   - or `npx vercel web`, or just open `web/index.html` in a browser for a quick test.

## Test the API directly

```bash
curl https://<project-ref>.supabase.co/functions/v1/todos -H "apikey: <publishable-key>"
curl -X POST https://<project-ref>.supabase.co/functions/v1/todos \
  -H "apikey: <publishable-key>" -H "Content-Type: application/json" -d '{"title":"hello"}'
```

## Notes

- The publishable key is safe to put in the UI. **Never** put the secret / service_role key in `web/`.
- CORS is `*` for testing; set `Access-Control-Allow-Origin` in `index.ts` to your UI's URL before real use.
- Anyone with the publishable key can use this API (there's no user login). That's fine for a test app;
  add Supabase Auth for anything real.
