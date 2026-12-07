# Project 2: Sales Dashboard

A sales analytics dashboard with a React + MUI client and a TypeScript API built on tsoa and Prisma.
Users sign in with **Supabase Auth**.

```
client/  React 19 + Vite + MUI 7 + MUI X Charts ──/api + Bearer JWT──► server/  Express + tsoa + Prisma ──► Postgres
         login page (supabase-js), KPI cards,                           verifies JWT via Supabase JWKS        (schema "app")
         charts, recent orders, "New order"                                                                     │
              │                                                                                                 │
              └──────── sign in / sign up ────────►  Supabase Auth  ◄───────────── same Supabase project ───────┘
```

The data is synthetic (products, categories, orders by region). It contains no customer or personal data.

## Prerequisites

- Node.js 20+ (tested on 24)
- Docker Desktop, running (for the local Supabase stack)

## Run locally

```bash
# 1. Local Supabase (Postgres + Auth + Studio) from project-2/
npx supabase start            # first run downloads images; ports 56320-56329
npx supabase status           # shows the local publishable + secret keys

# 2. Server (http://localhost:4000)
cd server
cp .env.example .env          # paste the two local keys into SUPABASE_PUBLISHABLE_KEY / SUPABASE_SECRET_KEY (tests only)
npm install
npx prisma migrate deploy     # create tables in schema "app"
npm run db:seed               # load sample data (~1,500 orders)
npm run dev

# 3. Client (http://localhost:5173), in a second terminal
cd client
cp .env.example .env.local    # paste the local publishable key into VITE_SUPABASE_PUBLISHABLE_KEY
npm install
npm run dev
```

Open http://localhost:5173, choose **Sign up**, and create an account. Locally, email confirmation is
off, so you're signed in immediately.

| URL | What |
|---|---|
| http://localhost:5173 | Dashboard (login first) |
| http://localhost:4000/docs | Swagger UI. Click **Authorize** and paste an access token to call protected routes |
| http://127.0.0.1:56323 | Supabase Studio: see users under **Authentication**, tables under schema `app` |
| http://127.0.0.1:56324 | Mailpit: catches emails the local Auth sends (confirmations, password resets) |

Stop everything with `npx supabase stop` (data is kept).

> npm 11 blocks package install scripts until approved. The `package.json` files already approve the
> ones that are needed (Prisma engines, esbuild) under `allowScripts`.

## How authentication works

1. **Client:** `LoginPage` calls `supabase.auth.signInWithPassword` / `signUp`. supabase-js stores the
   session and refreshes the access token automatically. `AuthProvider` exposes the session, and the
   dashboard only renders when there is one.
2. **Every API call** (`client/src/api.ts`) sends `Authorization: Bearer <access_token>`. A `401`
   response signs the user out, which brings them back to the login page.
3. **Server:** routes are marked `@Security("supabase")` in the tsoa controllers. tsoa's generated
   routes call `expressAuthentication` in `server/src/auth.ts`, which verifies the JWT's signature with
   the project's public keys (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`) and checks the issuer
   and audience. No shared secret is needed. The verified user is available as `request.user`.
4. **Roles (optional):** `@Security("supabase", ["admin"])` only allows users whose
   `app_metadata.role` is `"admin"`. Users can't change `app_metadata` themselves. Set it with SQL:
   ```sql
   update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}' where email = '<email>';
   ```
   The user has to sign in again to get a token with the new role.

`GET /api/health` is public. Everything else requires a signed-in user.

### Phone (SMS code) sign-in

The login page has an **Email / Phone** switch. Phone sign-in is passwordless:
`supabase.auth.signInWithOtp({ phone })` texts a 6-digit code, and `verifyOtp({ phone, token, type: "sms" })`
signs the user in. A new number is signed up automatically. Phone users have no email, so the API's
`/me` returns `phone` instead (digits only, no `+`).

- **Local:** no SMS is sent. Use the test number `+1 555 555 0100` with code `123456` (`test_otp` in
  `supabase/config.jsonc`). Twilio is enabled there with placeholder values only because the CLI
  turns phone login off when no provider is set. Restart the stack after changing the config.
- **Cloud:** Dashboard → Authentication → Sign In / Providers → **Phone**: enable it and pick an SMS
  provider (Twilio, MessageBird, Vonage or Textlocal) with your account's credentials. Real SMS costs
  money per message. In the same screen you can add test numbers with fixed codes for demos.

## API

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | public | Liveness + DB ping |
| GET | `/api/me` | user | The signed-in user (from the verified token) |
| GET | `/api/dashboard/summary` | user | KPI totals |
| GET | `/api/dashboard/revenue-by-month?months=12` | user | Monthly revenue (1-36 months) |
| GET | `/api/dashboard/sales-by-category` | user | Revenue / units per category |
| GET | `/api/dashboard/sales-by-region` | user | Revenue / orders per region |
| GET | `/api/dashboard/top-products?limit=5` | user | Best sellers by revenue |
| GET | `/api/products` · `/api/products/{id}` | user | Products |
| GET | `/api/orders?limit=10&offset=0` | user | Recent orders (paged) |
| POST | `/api/orders` | user | Create `{ productId, quantity, region }` (price comes from the product) |
| DELETE | `/api/orders/{id}` | user | Delete an order |

Errors: `401` not signed in or bad token, `403` missing role, `404` not found, `422` validation failed.

Routes, validation, auth checks and the OpenAPI spec are generated by **tsoa** from the controllers
in `server/src/controllers`. Run `npm run tsoa` after changing a controller (`dev`, `build` and `test`
do it automatically). Generated files live in `server/src/generated/` and are not committed.

## Scripts

**server/**

| Script | Does |
|---|---|
| `npm run dev` | Generate routes, then run with auto-reload |
| `npm run build` / `npm start` | Compile to `dist/` / run the compiled server |
| `npm test` | Integration tests (needs the local stack + seeded DB; creates and deletes a temp user) |
| `npm run db:migrate` | Create + apply a migration after editing `prisma/schema.prisma` |
| `npm run db:deploy` | Apply existing migrations (production) |
| `npm run db:seed` | Reset and reload sample data |
| `npm run db:studio` | Browse the DB in Prisma Studio |

**client/**: `npm run dev`, `npm run build` (type-check + production bundle in `dist/`), `npm run preview`.

## Deployment

| Part | Where | Why |
|---|---|---|
| Database + Auth | **Supabase** | Postgres for Prisma, plus user accounts |
| Server | Render / Railway / Fly.io | Supabase does not run long-lived Node servers |
| Client | Netlify / Vercel | Supabase does not host frontends |

Tables live in a separate `app` schema (`?schema=app`), so Supabase's auto-generated public Data API
does **not** expose them. The only way in is through this server, which requires a valid user token.

1. **Database:** Dashboard → **Connect** → **ORMs** → **Prisma**, copy the two URLs and add `schema=app`
   to both. Put them in `server/.env.production` (gitignored), then from `server/`:
   ```bash
   npx dotenv -e .env.production -- npx prisma migrate deploy
   npx dotenv -e .env.production -- npm run db:seed
   ```
2. **Server** (root directory `project-2/server`, build `npm install && npm run build`, start `npm start`).
   Env vars: `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL=https://<ref>.supabase.co`, `CORS_ORIGIN=<client URL>`.
3. **Client** (base directory `project-2/client`, build `npm run build`, publish `dist`).
   Env vars: `VITE_API_URL=<server URL>`, `VITE_SUPABASE_URL=https://<ref>.supabase.co`,
   `VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key>`.
4. **Supabase Auth settings:** Dashboard → **Authentication** → **URL Configuration**. Set **Site URL**
   to the client URL and add it to **Redirect URLs**, so confirmation emails link back to your app.
   Email confirmation is **on** by default in cloud projects: new users must click the link before
   they can sign in.
