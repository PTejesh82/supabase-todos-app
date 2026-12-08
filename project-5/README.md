# Project 5: Sales Dashboard on Vercel

The project-2 sales dashboard, set up to deploy the client **and** the API as **one Vercel project**
(project-2 deploys them separately on Netlify and Render).

A sales analytics dashboard with a React + MUI client and a TypeScript API built on tsoa and Prisma.
Users sign in with **Supabase Auth**, and can talk to each other in a **realtime chat** (see [Chat](#chat)).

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
# 1. Local Supabase (Postgres + Auth + Studio) from project-5/
npx supabase start            # first run downloads images; ports 56520-56529
npx supabase status           # shows the local publishable + secret keys

# 2. Server (http://localhost:4000)
cd server
cp .env.example .env          # paste the two local keys into SUPABASE_PUBLISHABLE_KEY / SUPABASE_SECRET_KEY (tests, temporary rooms)
npm install
npx prisma migrate deploy     # part 1, schema: create tables in schema "app"
npm run db:data               # part 2, data: #general room and room owners (safe to re-run)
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
| http://127.0.0.1:56523 | Supabase Studio: see users under **Authentication**, tables under schema `app` |
| http://127.0.0.1:56524 | Mailpit: catches emails the local Auth sends (confirmations, password resets) |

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

### Email confirmation with a code

With **Confirm email** on, a new account must be confirmed before it can sign in. The email
carries a **6-digit code**, not a link. Some mailboxes (work or school, security scanners) open
every link in a new email to check it, which confirms the account without the owner doing
anything. A scanner can't type a code.

- **Sign up:** after `signUp`, the form switches to `EmailCodeStep`, which checks the code with
  `supabase.auth.verifyOtp({ email, token, type: "email" })` and signs the user in.
  **Send a new code** calls `supabase.auth.resend({ type: "signup", email })`.
- **Sign in before confirming:** Supabase refuses with `email_not_confirmed`, and the form offers
  **Enter code**.
- **Email already registered:** Supabase creates nothing and sends no email. Depending on the
  project it returns `user_already_exists` or a user with no identities. The form says so.
- **Local:** confirmations are on in `supabase/config.jsonc`, with the template in
  `supabase/templates/confirmation.html`. Emails arrive in Mailpit at http://127.0.0.1:56524.
- **Cloud (dashboard, once):**
  1. **Authentication → Sign In / Providers → Email:** **Confirm email** on.
  2. **Authentication → Emails → Confirm signup:** replace the template body with the contents of
     `supabase/templates/confirmation.html` (it uses `{{ .Token }}` and has no link), and set the
     subject to "Your confirmation code".
  3. Optional, back in **Sign In / Providers → Email:** check **Email OTP Length** (6) and
     **Email OTP Expiration** (3600 seconds). The app accepts 6 to 10 digits.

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

### Passkeys

Users can sign in with Face ID, Touch ID, Windows Hello, a phone or a security key instead of a
password. Supabase Auth runs the WebAuthn ceremony; the browser keeps the private key and Supabase
stores only the public key. Passkey sign-ins produce a normal session, so the API, dashboard and chat
need no changes.

1. **Add one** (while signed in): key icon in the top bar → **Add a passkey** → confirm on the device.
   The same dialog lists passkeys (with last use) and removes them.
2. **Sign in**: login page → **Sign in with a passkey** → pick it in the browser prompt.

Code: `client/src/auth/passkeys.ts` (support check, error messages), `PasskeysDialog.tsx`,
`LoginPage.tsx`. A user cancelling the browser prompt shows no error.

A passkey belongs to one **relying party ID** (a domain) and only works there:

- **Local:** enabled in `supabase/config.jsonc` with RP ID `localhost` and origin
  `http://localhost:5173`. Open the app at `localhost`, not `127.0.0.1`. Restart the stack after
  changing it.
- **Cloud:** Dashboard → Authentication → **Passkeys** (enable) and its WebAuthn settings:
  display name e.g. `Sales Dashboard`, **RP ID** = your exact host, e.g. `project-5-xyz.vercel.app`,
  **origins** = `https://project-5-xyz.vercel.app`.
  - `vercel.app` is a public suffix, so the RP ID must be your full Vercel host. Passkeys then don't
    work on preview URLs (different hosts).
  - Moving to a custom domain later means passkeys made on the `vercel.app` host stop working
    there; users add new ones. Set up the custom domain first if you plan one.

### Two-step verification (MFA tab)

Optional sign-in with an authenticator app (TOTP: Google Authenticator, Microsoft Authenticator,
1Password…). The normal **Sign in** tab is unchanged; MFA is an extra tab, not a requirement.

1. **Set up** (while signed in): shield icon in the top bar → **Set up authenticator app** → scan
   the QR code (or type the key) → enter the 6-digit code to confirm. The dialog also lists and
   removes apps.
2. **Sign in**: login page → **MFA** tab → email + password + current 6-digit code.

How the MFA tab works (`client/src/auth/MfaLogin.tsx`): it signs in on a separate in-memory client,
verifies the code there (session upgraded to `aal2`), and only then hands the session to the app
with `setSession()`. A wrong code never signs anyone in, and the half-finished session is revoked.

| | Session level | Notes |
|---|---|---|
| Sign in tab (password), phone, passkey | `aal1` | Works for every account, with or without an app set up |
| MFA tab (password + code) | `aal2` | Needs an authenticator app set up |

- **Removing an app needs `aal2`:** Supabase refuses it from a password-only session, so someone who
  only knows the password can't turn it off. Sign in on the MFA tab first.
- **Not enforced:** because the Sign in tab still works with just a password, this adds a stronger
  sign-in option but doesn't stop password-only sign-in. Enforcing it (requiring `aal2` for users
  with an app, in the API and RLS) would be a separate change.
- **Lost phone:** there are no backup codes. Set up the app on two devices, or an admin removes the
  factor (Dashboard → Authentication → Users → user → MFA factors) so the user can set it up again.
- **Local:** enabled in `supabase/config.jsonc` (`auth.mfa.totp`). **Cloud:** Authentication →
  Multi-Factor → **TOTP (App Authenticator)** must be enabled (it is by default).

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
| GET | `/api/chat/rooms` | user | Chat rooms, each with your `access` and (owners) `pendingRequests` |
| POST | `/api/chat/rooms` | user | Create `{ name }` (lowercase slug, e.g. `sales-team`); you become its owner |
| POST | `/api/chat/rooms/{roomId}/join` | user | Ask the owner to let you in (again allowed after a decline) |
| GET | `/api/chat/rooms/{roomId}/requests` | owner | Pending join requests |
| POST | `/api/chat/rooms/{roomId}/requests/{userId}/approve` · `/decline` | owner | Decide a request |
| GET | `/api/chat/rooms/{roomId}/messages?before=&limit=50` | room access | Latest messages, oldest first; page back with `before=<message id>` |
| POST | `/api/chat/rooms/{roomId}/messages` | room access | Send `{ body }` (1-2000 chars) |
| DELETE | `/api/chat/messages/{id}` | author | Delete one of your own messages |

Errors: `401` not signed in or bad token, `403` missing role, not a member of the room, not the
owner or not your message, `404` not found, `409` room name taken, `422` validation failed.

Routes, validation, auth checks and the OpenAPI spec are generated by **tsoa** from the controllers
in `server/src/controllers`. Run `npm run tsoa` after changing a controller (`dev`, `build` and `test`
do it automatically). Generated files live in `server/src/generated/` and are not committed.

## Chat

The **Chat** tab (URL `#chat`) is a realtime chat for everyone signed in: rooms, live messages,
who's online, and typing indicators.

**Rooms and approval:**

- **#general** is open: everyone signed in can read and post.
- **Rooms users create** are members only. Everyone sees them in the list (with a lock), but only
  the owner (the creator) and members the owner approved can read messages, post, see who's
  online or see who's typing.
- **Joining:** open the room → **Request to join**. The owner gets a live notification and a
  **Requests** badge, then approves or declines. The requester's screen unlocks by itself the moment
  they're approved, or shows the decline (they may ask again).

| Your access (`access`) | Can read and post | What you see |
|---|---|---|
| `open` (#general), `owner`, `member` | yes | The conversation |
| `none`, `declined` | no | Lock + **Request to join** / **Ask again** |
| `pending` | no | "Request sent", waiting for the owner |

```
send / delete / history ──► POST /api/chat/... (Express + Prisma) ──► app.chat_messages
                                                                           │ logical replication
browser ◄── Supabase Realtime (WebSocket, private channel "chat:room:<id>") ◄┘
             • postgres_changes: INSERT / DELETE on app.chat_messages (filtered by room)
             • presence: who has the room open
             • broadcast: "typing" events (never stored)
```

- **Writes go through the API**, like the rest of the app: it validates input, attributes the
  message to the verified user and enforces "delete only your own". Browsers never write to the
  tables directly.
- **Delivery is direct from Supabase Realtime to the browser.** Nothing long-lived runs on the
  API, which is why it works on Vercel's serverless functions.
- **Missed messages:** after any (re)connect the client refetches the latest page and merges by id,
  so nothing is lost while a laptop sleeps or the network drops.
- **Temporary rooms:** turn on **Temporary messages** when creating a room (it can't be changed
  later; the room shows a timer icon). Its messages are **never stored**: the API checks access,
  stamps the verified sender and broadcasts the message, and only people with the room open see
  it. A refresh, leaving the room or a dropped connection loses it, and there is no history,
  "load older" or delete. Same approval rules as other rooms.
  ```
  POST /api/chat/rooms/<id>/messages ──► API (checks access, no database write)
      ──► Realtime Broadcast (secret key) on "chat:room:<id>:messages" ──► browsers with the room open
  ```
  That topic is **receive-only** for browsers (migration `20261208090000_chat_temporary_rooms`):
  members may listen, nobody may send, so a member can't post a fake message in someone else's
  name. Typing and presence still use the normal room channel.
- **Display names:** messages show `user_metadata.display_name` (editable in the chat sidebar), else
  the part of the email before `@`, else `User ••1234` for phone users. Full emails and phone
  numbers are never shown to other users. A name is saved with each message, so renaming only
  affects new messages. Names are self-chosen, so they are not proof of identity.

### Realtime security (migrations `20261208040000_chat` and `20261208043100_chat_room_membership`)

Membership is enforced in three places, so skipping the UI doesn't get anyone in:

| Layer | Rule |
|---|---|
| **API** | Messages endpoints return `403` unless your access is `open`, `owner` or `member`. Only the owner can list or decide requests |
| **RLS on `chat_messages`** (live delivery) | Realtime only delivers a message row to users for whom `chat_can_use_room(room_id)` is true. Even a client listening on its own channel gets nothing from members-only rooms |
| **Policies on `realtime.messages`** (private channels) | `chat:rooms` is open to everyone signed in; `chat:room:<id>` (presence, typing) only to people who may use that room. Others get `Unauthorized` |

| What | Why |
|---|---|
| `chat_room_members` table (`OWNER`/`MEMBER`, `PENDING`/`APPROVED`/`DECLINED`) | Who may use each room. A join request is a `PENDING` row |
| `chat_can_use_room`, `chat_is_room_owner`, `chat_can_use_topic` (SECURITY DEFINER) | Let the policies check membership without giving browsers access to the table |
| RLS on `chat_room_members`: your own rows + rows of rooms you own | Requesters get their approval live; owners get join requests live; nobody else sees them |
| `GRANT USAGE ON SCHEMA app` + `SELECT` to `authenticated` | Required for those RLS checks. The `app` schema is still **not** exposed by the Data API, so this opens no REST endpoint |
| Tables added to the `supabase_realtime` publication | Streams their changes to Realtime |

The API connects as the table owner, so RLS doesn't affect it. The SQL checks that each Supabase
object exists first, so the migrations also run in Prisma's plain-Postgres shadow database.
The migrations change only the schema. Rows are filled in afterwards by `npm run db:data`
([server/prisma/data/chat.ts](server/prisma/data/chat.ts), TypeScript with Prisma): it creates
#general and keeps it open, and makes each existing room's creator its approved owner, named
from Supabase Auth (admin API, needs `SUPABASE_SECRET_KEY`). It only changes rows that still
need it, so it is safe to run again.

Realtime checks channel access when a channel is joined. An approved member who is later removed
from the table would keep their open channel until they reconnect, but the API and RLS cut them
off immediately. The app has no "remove member" action yet.

**Local:** Realtime is enabled in `supabase/config.jsonc` (it was off in project-2). On a freshly
started stack the first subscription can take a few seconds to start receiving changes.
**Cloud:** Realtime is on by default. Applying the migration (Deployment step 1) is all it needs.

## Scripts

**server/**

| Script | Does |
|---|---|
| `npm run dev` | Generate routes, then run with auto-reload |
| `npm run build` / `npm start` | Compile to `dist/` / run the compiled server |
| `npm test` | Integration tests (needs the local stack + seeded DB; creates and deletes a temp user) |
| `npm run db:migrate` | Create + apply a migration after editing `prisma/schema.prisma` |
| `npm run db:deploy` | Apply existing migrations (production) |
| `npm run db:data` | Data step after the migrations: #general and room owners (safe to re-run) |
| `npm run db:seed` | Reset and reload sample data |
| `npm run db:studio` | Browse the DB in Prisma Studio |

**client/**: `npm run dev`, `npm run build` (type-check + production bundle in `dist/`), `npm run preview`.

## Deployment (Vercel)

| Part | Where | How |
|---|---|---|
| Database + Auth | **Supabase** | Postgres for Prisma, plus user accounts |
| Client | **Vercel** static hosting | `client/dist`, served from the CDN |
| API | **Vercel** serverless function | `api/index.js` wraps the Express app, served under `/api` and `/docs` |

```
https://<app>.vercel.app/            → client/dist (static)
https://<app>.vercel.app/api/*       → api/index.js → server/dist/app.js (Express + tsoa + Prisma) → Supabase Postgres
https://<app>.vercel.app/docs        → same function (Swagger UI)
```

The client and API share one domain, so the client calls `/api/...` on its own origin: **no CORS
setup and no `VITE_API_URL`**.

Tables live in a separate `app` schema (`?schema=app`), so Supabase's auto-generated public Data API
does **not** expose them. The only way in is through this API, which requires a valid user token.

### Files that make it deployable

| File | Purpose |
|---|---|
| `vercel.json` | Install both apps (`npm ci --prefix server/client`), build both, publish `client/dist`, send `/api/*` and `/docs*` to the function |
| `api/index.js` | Function entry point: exports the compiled Express `app` from `server/dist` |
| `package.json` (root) | Pins Node `24.x` for Vercel; `npm run build` builds both apps locally the same way Vercel does |
| `server/prisma/schema.prisma` | `binaryTargets` adds `rhel-openssl-3.0.x`, the Linux Vercel functions run on |
| `.vercelignore` | Keeps `node_modules`, build output and `.env` files out of CLI uploads |

### Steps

1. **Database (once):** Supabase Dashboard → **Connect** → **ORMs** → **Prisma**. Copy the two URLs and
   add `schema=app` to both. Put them in `server/.env.production` (gitignored), then from `server/`:
   ```bash
   npx dotenv -e .env.production -- npx prisma migrate deploy   # part 1: schema
   npx dotenv -e .env.production -- npm run db:data            # part 2: data
   npx dotenv -e .env.production -- npm run db:seed
   ```
   Migrations are not run during the Vercel build, so run `migrate deploy` and then `db:data` this
   way after every schema change. `db:data` needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in
   `.env.production` only when it has to look up a room owner's name.
   If the database already has the sales data (for example it's shared with project-2), run only
   `migrate deploy`: the seed deletes and reloads products and orders.
2. **Create the Vercel project:** vercel.com → **Add New… → Project** → import this Git repository.
   - **Root Directory:** `project-5`
   - **Framework Preset:** Other. Leave build, output and install settings empty: `vercel.json` sets them.
3. **Environment variables** (Project → Settings → Environment Variables, for Production and Preview):

   | Name | Value | Used by |
   |---|---|---|
   | `DATABASE_URL` | Pooler URL, port **6543**, `?pgbouncer=true&connection_limit=1&schema=app` | API (runtime) |
   | `DIRECT_URL` | Session URL, port **5432**, `?schema=app` | Prisma (migrations) |
   | `SUPABASE_URL` | `https://<ref>.supabase.co` | API: verifies user tokens |
   | `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` | Client (build time) |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | The project's publishable key | Client (build time) |
   | `SUPABASE_SECRET_KEY` | The project's **secret** key (mark it **Sensitive**) | API only: sends messages in temporary chat rooms |

   Leave out `VITE_API_URL`, `CORS_ORIGIN` and `PORT`. `SUPABASE_SECRET_KEY` bypasses RLS, so it
   must **never** get a `VITE_` prefix: Vite only puts `VITE_*` variables into the browser bundle,
   so without the prefix it stays on the server. Without it everything works except sending in
   temporary rooms (503).
   `VITE_*` values are baked into the client at build time: redeploy after changing them.
   `connection_limit=1` matters: each function instance has its own Prisma client, and the
   transaction pooler shares a small number of real connections between them.
4. **Deploy:** push to the connected branch (or click **Deploy**). From a terminal you can also run
   `npx vercel` (preview) / `npx vercel --prod` inside `project-5/`.
5. **Supabase Auth settings:** Dashboard → **Authentication** → **URL Configuration**. Set **Site URL**
   to `https://<app>.vercel.app` and add it to **Redirect URLs**, so confirmation emails link back to
   your app. To let preview deployments work too, add `https://*-<team>.vercel.app/**`.
   Email confirmation is **on** by default in cloud projects: new users must click the link before
   they can sign in.
6. **Check it:** `https://<app>.vercel.app/api/health` should return `"status": "ok"` with the database check, and `/docs` shows Swagger UI.

### Serverless notes

- **Cold starts:** the first request after idle loads Prisma and fetches Supabase's JWKS keys (cached
  after that). Expect a slower first request.
- **Timeout:** `maxDuration` is 30 s in `vercel.json`. Every route here finishes well under that.
- **Realtime chat** needs nothing on Vercel: browsers hold their WebSocket to Supabase, not to the
  function.
- **Local dev is unchanged:** use `npm run dev` in `server/` and `client/` as above. `npx vercel dev`
  also works if you want to run the Vercel routing locally.
