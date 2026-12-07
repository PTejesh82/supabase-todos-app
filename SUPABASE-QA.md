# Supabase Q&A

## 1. What is Supabase and what is it used for?

**Supabase** is an open-source "backend-as-a-service" platform built on **PostgreSQL**. It gives you a full backend (database, auth, storage, APIs) without writing or hosting your own server. People often call it an open-source alternative to Firebase. The big difference is that Supabase uses a real relational SQL database, while Firebase uses a NoSQL document store.

### What it gives you

| Feature | What it does |
|---|---|
| **Postgres database** | A full PostgreSQL database with tables, joins, foreign keys, views, functions, triggers and extensions (for example `pgvector` for AI embeddings). |
| **Auto-generated APIs** | REST (via PostgREST) and GraphQL APIs are created automatically from your tables. Make a table and you can query it from the frontend straight away. |
| **Authentication** | Email/password, magic links, phone OTP, OAuth (Google, GitHub, etc.) and SSO. It issues JWTs and manages users. |
| **Row Level Security (RLS)** | Postgres policies that control which rows each user can read or write. This is what makes it safe to query the DB directly from the browser. |
| **Storage** | File and object storage (images, videos, documents) with access rules. |
| **Realtime** | Subscribe to database changes, presence and broadcast over WebSockets, for things like live chat or dashboards. |
| **Edge Functions** | Serverless TypeScript (Deno) functions for custom backend logic such as webhooks, payments or calling third-party APIs. |
| **Studio dashboard** | A web UI to manage tables, run SQL, view logs and manage users. |
| **CLI and local dev** | Run the whole stack locally with Docker, and manage migrations (`supabase db push`, etc.). |

### What it's used for

- **Building apps fast:** you skip writing CRUD APIs and auth from scratch. A React or Next.js frontend can use `@supabase/supabase-js` directly.
- **SaaS products and dashboards:** multi-user apps where RLS keeps each user's or tenant's data separate.
- **Realtime apps:** chat, collaboration tools, live feeds.
- **AI apps:** storing embeddings with `pgvector` for semantic search and RAG.
- **As a managed Postgres host:** some teams just use the database and connect from their own backend (for example with Prisma).

### How it typically works

```
Frontend (React)  ──supabase-js──►  Supabase API (PostgREST/Auth/Storage)
                                          │
                                          ▼
                                   PostgreSQL + RLS policies
```

The frontend uses the **anon (public) key**, and RLS policies enforce security. The **service_role key** skips RLS and should only ever be used on a server, never in the browser or a committed `.env`.

---

## 2. How do you create a table (with types and default values) and insert data using the Table Editor?

This walkthrough builds a `users` table in the **Table Editor** (the dashboard UI), with no SQL.

> **Note:** Supabase already has a built-in `auth.users` table for login accounts. The `users` table here goes in the `public` schema and holds your app's own user data. If you use Supabase Auth, link the two (see Step 5).

### Part 1: Create the `users` table

#### Step 1: Open the Table Editor
1. Go to the Supabase dashboard and open your project.
2. Click **Table Editor** in the left sidebar.
3. Click **+ New table**.

#### Step 2: Table details
- **Name:** `users`
- **Description:** optional, for example "App user profiles"
- **Enable Row Level Security (RLS):** leave this **checked** (recommended)
- **Enable Realtime:** check it only if you need live updates

#### Step 3: Columns Supabase adds for you

| Name | Type | Default Value | Notes |
|---|---|---|---|
| `id` | `int8` | (identity) | Primary key, auto-increments |
| `created_at` | `timestamptz` | `now()` | Set automatically when a row is inserted |

For user tables a **UUID** ID is better, so change `id` to type `uuid` with default `gen_random_uuid()`.

#### Step 4: Add the user columns
Click **+ Add column** for each one:

| Name | Type | Default Value | Nullable? | Extra (⚙️) |
|---|---|---|---|---|
| `id` | `uuid` | `gen_random_uuid()` | ❌ | Primary key |
| `full_name` | `text` | *(blank)* | ❌ (required) | |
| `email` | `text` | *(blank)* | ❌ (required) | **Is Unique** ✅ |
| `phone` | `text` | *(blank)* | ✅ | |
| `age` | `int4` | *(blank)* | ✅ | CHECK: `age >= 0` |
| `role` | `text` | `user` | ❌ | CHECK: `role in ('user','admin')` |
| `is_active` | `bool` | `true` | ❌ | |
| `interests` | `text` + **Define as Array** | `{}` | ✅ | |
| `preferences` | `jsonb` | `{}` | ✅ | |
| `created_at` | `timestamptz` | `now()` | ❌ | |
| `updated_at` | `timestamptz` | `now()` | ❌ | |

**Setting the type:** click the **Type** dropdown and pick from:
- `int2` / `int4` / `int8` (whole numbers), `float4` / `float8`, `numeric` (exact decimals, best for money)
- `text`, `varchar`, `uuid`
- `bool`
- `date`, `time`, `timestamptz` (date and time with time zone; recommended)
- `json` / `jsonb`
- any **enum** types you've created (for example a `user_role` enum instead of the `role` CHECK)

**Setting the default value:** type a literal (`0`, `true`, `user`) in the **Default Value** box, or click the **list icon** next to it to pick a function:
- `now()`: the current timestamp
- `gen_random_uuid()`: a random UUID
- `auth.uid()`: the logged-in user's ID

**More options (⚙️ gear icon on each column):**
- **Is Nullable:** uncheck to make the column required (`NOT NULL`)
- **Is Unique:** no duplicate values allowed (used for `email`)
- **Is Identity:** auto-incrementing number
- **Define as Array:** makes the column an array, e.g. `text[]`
- **CHECK constraint:** a validation rule, e.g. `age >= 0`

#### Step 5 (optional): Link to Supabase Auth (`auth.users`)
If users sign up through Supabase Auth, connect each row to their login account:
1. Add a column `auth_id` with type `uuid` and default `auth.uid()`, marked **Is Unique**.
2. Click the **🔗 link icon** on that column (or **Add foreign key relation**).
3. Choose schema **auth**, table **users**, column **id**.
4. Set **On delete** to `Cascade`, so the profile row is deleted along with the account.
5. Click **Save**.

(Another common pattern is to make `id` itself the foreign key to `auth.users.id`, with no separate `auth_id` column.)

#### Step 6: Save
Click **Save** at the bottom of the panel. The `users` table appears in the sidebar.

#### Changing the table later
- **Add a column:** click **+** at the right end of the column headers, or **Insert**, then **Insert column**.
- **Edit or delete a column:** click the **▾** arrow on the column header, then **Edit column** or **Delete column**.
- **Edit the table:** click **⋮** next to the table name in the sidebar, then **Edit table**.

### Part 2: Insert data into `users`

#### Option 1: Insert one row
1. Open the `users` table.
2. Click **Insert**, then **Insert row**.
3. Fill in the form:
   - `full_name`: `Test User`
   - `email`: `test.user@example.com`
   - `age`: `25`
   - `interests`: `{reading,music}`
   - `preferences`: `{"theme": "dark", "newsletter": true}`
   - Leave `id`, `role`, `is_active`, `created_at` and `updated_at` **blank**, and their defaults are filled in (`gen_random_uuid()`, `user`, `true`, `now()`).
4. Click **Save**.

#### Option 2: Edit inline
- **Double-click any cell** to edit it, then press Enter to save.
- **Right-click a row** (or use its checkbox) to **Delete** or **Duplicate** it.

#### Option 3: Import from CSV (bulk insert)
1. Click **Insert**, then **Import data from CSV**.
2. Drag in a `.csv` file or paste CSV text.
3. Check the preview, where columns are matched to the CSV headers.
4. Click **Import data**.

Sample `users.csv` (dummy data):
```csv
full_name,email,age,role
User One,user1@example.com,28,admin
User Two,user2@example.com,34,user
User Three,user3@example.com,22,user
```
Leave out `id`, `is_active`, `created_at` and `updated_at`, and they get their defaults. The header names must match the column names exactly.

### SQL equivalent (for reference)
This is the same table and data written in SQL, which you can run in the **SQL Editor**:
```sql
create table public.users (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null,
  email       text not null unique,
  phone       text,
  age         int4 check (age >= 0),
  role        text not null default 'user' check (role in ('user','admin')),
  is_active   boolean not null default true,
  interests   text[] default '{}',
  preferences jsonb default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.users enable row level security;

insert into public.users (full_name, email, age, preferences)
values ('Test User', 'test.user@example.com', 25, '{"theme":"dark"}')
returning *;
```

And inserting from an app with `supabase-js`:
```ts
const { data, error } = await supabase
  .from('users')
  .insert({ full_name: 'Test User', email: 'test.user@example.com', age: 25 })
  .select()
```

### Tips
- **Inserts from the dashboard ignore RLS** because Studio uses admin access. Your **app** still needs policies. Go to **Authentication**, then **Policies**, then **New policy** on `users` (for example, "Users can read and update their own row": `auth.uid() = auth_id`).
- **Defaults set in the UI also apply to inserts from your app.** If the app leaves a column out, the default is used. Sending `null` explicitly does **not** use the default.
- **Use `timestamptz`, not `timestamp`**, so time zones are handled correctly.
- **To see the SQL the UI generated,** open the table's **Definition** tab in the Table Editor.

---

## 3. What is RLS (Row Level Security)?

**RLS (Row Level Security)** is a PostgreSQL feature that controls **which rows** each user can see or change in a table. Without it, a user who can query a table sees every row in it. With it, each user only gets the rows they're allowed to access.

### Why it matters in Supabase

In Supabase, your frontend talks **directly to the database** through the auto-generated API, using the public **anon key**. That key is visible in the browser, so anyone could use it to query your tables.

RLS is the security layer that makes this safe:
- **RLS on, no policies:** nobody can read or write anything through the API, so everything is blocked by default.
- **RLS on, with policies:** only the access you've explicitly allowed works.
- **RLS off:** anyone with your anon key can read and change the **whole table**. ⚠️

```
Browser (anon key + user JWT)
        │
        ▼
Supabase API ──► Postgres checks RLS policies ──► returns only allowed rows
```

### How it works

1. **Enable RLS** on the table.
2. **Write policies.** A policy is a rule that returns true or false for each row.
3. On every query, Postgres quietly adds your policy as a filter. For example, `select * from users` effectively becomes `select * from users where auth.uid() = auth_id`.

A policy has these parts:

| Part | Meaning |
|---|---|
| **Operation** | `select`, `insert`, `update`, `delete`, or `all` |
| **Role** | Who it applies to: `anon` (not logged in), `authenticated` (logged in), or `public` (both) |
| **`using (...)`** | Which **existing** rows the user can see, update or delete |
| **`with check (...)`** | Which **new or changed** rows the user is allowed to write (insert/update) |

### Helper functions

- `auth.uid()`: the ID of the logged-in user (from their JWT), or `null` if nobody is logged in
- `auth.jwt()`: the full JWT claims, e.g. `auth.jwt() ->> 'email'`, or a custom role
- `auth.role()`: `anon` or `authenticated` (older helper)

### Examples (using the `users` table)

```sql
-- 1. Turn RLS on
alter table public.users enable row level security;

-- 2. Users can read only their own row
create policy "Users can view own profile"
  on public.users for select
  to authenticated
  using (auth.uid() = auth_id);

-- 3. Users can create only a row that belongs to them
create policy "Users can insert own profile"
  on public.users for insert
  to authenticated
  with check (auth.uid() = auth_id);

-- 4. Users can update only their own row, and can't reassign it to someone else
create policy "Users can update own profile"
  on public.users for update
  to authenticated
  using (auth.uid() = auth_id)
  with check (auth.uid() = auth_id);

-- 5. Admins can see everyone
create policy "Admins can view all users"
  on public.users for select
  to authenticated
  using (
    exists (select 1 from public.users u
            where u.auth_id = auth.uid() and u.role = 'admin')
  );

-- 6. Public read (e.g. a products table anyone can browse)
create policy "Anyone can read active products"
  on public.products for select
  to anon, authenticated
  using (is_active = true);
```

Policies for the **same operation** are combined with **OR**. A row is visible if *any* select policy allows it, so policies 2 and 5 together mean "users see their own row, and admins see all rows".

> Example 5 queries the same table it protects, which can cause recursion problems. In real projects, put the admin check in a `security definer` function or in a JWT claim.

### In the dashboard (no SQL)

1. Go to **Authentication**, then **Policies** (or click **RLS policy** on the table in the Table Editor).
2. Find the `users` table and click **Create policy**.
3. Pick a **template** (for example "Enable read access for users based on their user ID") or write your own.
4. Choose the operation and roles, write the `USING` / `WITH CHECK` expression, then click **Save**.

### What happens when RLS blocks a request

| Operation | Result |
|---|---|
| `select` | Returns **an empty list**, with no error. This often confuses people: "why is my data empty?" |
| `insert` | Error: `new row violates row-level security policy` |
| `update` / `delete` | Affects **0 rows** silently |

### Things to remember

- **Turn on RLS for every table in the `public` schema.** Supabase's Security Advisor warns about tables that don't have it.
- **The `service_role` key bypasses RLS.** Use it only on the server, never in the frontend.
- **The dashboard, SQL Editor and direct Postgres connections** (e.g. Prisma as the `postgres` user) also bypass RLS.
- **Add indexes on columns your policies use** (like `auth_id`) to keep queries fast.
- **Test as a real user.** In the SQL Editor, use the **role selector** to run queries as `anon` or `authenticated`. Testing as admin skips RLS and hides problems.

---

## 4. CRUD and file upload with `supabase-js` (from project-4)

These examples come from **project-4** (a React + Vite task manager). It uses a `tasks` table (`id`, `title`, `description`, `email`, `image_url`, `created_at`) and a Storage bucket called `tasks-images`.

### 4.1 How to connect to Supabase

Install the client library:
```bash
npm install @supabase/supabase-js
```

Create one shared client in `src/supabase-client.ts`:
```ts
import { createClient } from "@supabase/supabase-js"

export const supabase = createClient(
    "https://<project-ref>.supabase.co",   // Project URL
    "sb_publishable_..."                    // Publishable (anon) key
)
```

- Get both values from **Project Settings**, then **API**.
- Use the **publishable / anon** key in the frontend. Never use the `service_role` / secret key there.
- It's better to keep these values in a `.env` file instead of hardcoding them:
  ```ts
  // .env → VITE_SUPABASE_URL=...  VITE_SUPABASE_ANON_KEY=...
  export const supabase = createClient(
      import.meta.env.VITE_SUPABASE_URL,
      import.meta.env.VITE_SUPABASE_ANON_KEY
  )
  ```
- Import `supabase` wherever you need it: `import { supabase } from '../supabase-client'`

### 4.2 How to fetch data from the DB (SELECT)

```ts
const fetchTasks = async () => {
  const { error, data } = await supabase
    .from("tasks")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) {
    console.log("fetch error:", error);
    return;
  }
  setTasks(data)
}

useEffect(() => {
  fetchTasks()
}, [])
```

- `.from("tasks")` picks the table, and `.select("*")` returns all columns (or list specific ones: `.select("id, title")`).
- `.order(column, { ascending })` sorts the results.
- Other useful filters: `.eq("id", 1)`, `.neq()`, `.gt()`, `.like("title", "%abc%")`, `.in("id", [1,2])`, `.limit(10)`, `.single()`.
- Every call returns `{ data, error }`, so always check `error`.
- If RLS blocks the read, `data` comes back **empty** with no error.

### 4.3 How to insert data (INSERT)

```ts
async function handleSubmit(e: FormEvent) {
  e.preventDefault()

  let imageUrl: string | null = null;
  if (taskImage) {
    imageUrl = await uploadImage(taskImage)   // see 4.6
  }

  const { error, data } = await supabase
    .from("tasks")
    .insert({ title, description, email: session.user.email, image_url: imageUrl })
    .select()
    .single();

  if (error) {
    console.log("insert error:", error);
    return;
  }
  resetForm()
  setTasks((prev) => [...prev, data])
}
```

- `.insert({...})` takes one object, or an array of objects for several rows.
- `.select().single()` returns the inserted row (with its generated `id` and `created_at`), so you can add it to state without fetching again.
- Columns you leave out use their **default values**.
- `session.user.email` comes from Supabase Auth (`supabase.auth.getSession()`).

### 4.4 How to update data (UPDATE)

```ts
async function submitTask(task: Task) {
  if (!task.title.trim()) return

  const { error } = await supabase
    .from("tasks")
    .update({ title: task.title.trim(), description: task.description.trim() })
    .eq("id", task.id)

  if (error) {
    console.log("update error:", error);
  }
}
```

- `.update({...})` sets the new values, and `.eq("id", task.id)` picks **which row** to change.
- ⚠️ Always add a filter (`.eq`, `.in`, etc.). Without one, Supabase refuses to update or tries to update every row.
- Add `.select()` if you want the updated row back.
- If RLS blocks the update, **0 rows** change and there's no error.

### 4.5 How to delete data (DELETE)

```ts
async function confirmDelete() {
  if (!pendingDelete) return
  const task = pendingDelete

  // 1. Delete the row
  const { error } = await supabase.from("tasks").delete().eq("id", task.id)
  if (error) {
    console.log("delete error:", error);
    return;
  }

  // 2. Optionally delete the image file from Storage too
  if (deleteImageToo && task.image_url) {
    const path = storagePathFromUrl(task.image_url)
    if (path) {
      const { data: removed, error: storageError } =
        await supabase.storage.from("tasks-images").remove([path])

      if (storageError) {
        console.log("image delete error:", storageError);
      } else if (!removed || removed.length === 0) {
        // Storage returns no error when RLS blocks the delete or the path
        // doesn't exist; it just removes nothing.
        console.warn("image not deleted:", path);
      }
    }
  }

  setPendingDelete(null)
  fetchTasks();
}

// Public URL: .../storage/v1/object/public/tasks-images/<path>; this returns <path>
function storagePathFromUrl(url: string): string | null {
  const marker = "/object/public/tasks-images/";
  const index = url.indexOf(marker);
  if (index === -1) return null;
  return decodeURIComponent(url.slice(index + marker.length));
}
```

- `.delete().eq("id", task.id)` deletes the matching row. Always add a filter.
- Deleting a row does **not** delete its file in Storage. Remove the file yourself with `storage.from(bucket).remove([path])`.
- `remove()` needs the **file path inside the bucket**, not the full URL. That's why the code pulls the path out of the URL.
- Storage deletes need **SELECT + DELETE** policies on `storage.objects`. Without them, `remove()` silently removes nothing.

### 4.6 How to upload a file (Storage)

First set up the bucket in the dashboard: go to **Storage**, then **New bucket**, name it `tasks-images`, and mark it **Public** so images can be viewed by URL. Then add policies on `storage.objects` for **INSERT** (upload), plus **SELECT** and **DELETE** if you need them.

Pick a file:
```tsx
<input type="file" accept="image/*" onChange={handleImageChange} />

function handleImageChange(e: ChangeEvent<HTMLInputElement>) {
  if (e.target.files && e.target.files.length > 0) {
    setTaskImage(e.target.files[0])
  }
}
```

Upload it and get the public URL:
```ts
const uploadImage = async (file: File): Promise<string | null> => {
  const filePath = `${file.name}-${Date.now()}`;   // unique name, avoids overwriting

  const { error } = await supabase.storage
    .from("tasks-images")
    .upload(filePath, file);

  if (error) {
    console.log('file upload error', error);
    return null
  }

  const { data } = supabase.storage.from("tasks-images").getPublicUrl(filePath);
  return data.publicUrl;
}
```

- `.storage.from(bucket).upload(path, file)` stores the file at that path in the bucket.
- `.getPublicUrl(path)` builds the public URL (it only works for **public** buckets). For private buckets, use `.createSignedUrl(path, seconds)`.
- Save that URL in the table (here, `tasks.image_url`) and show it with `<img src={task.image_url} />`.
- Uploading to a path that already exists fails unless you pass `{ upsert: true }`. Adding `Date.now()` to the name keeps paths unique.

### Quick reference

| Action | Code |
|---|---|
| Connect | `createClient(url, anonKey)` |
| Fetch | `supabase.from("tasks").select("*")` |
| Insert | `supabase.from("tasks").insert({...}).select()` |
| Update | `supabase.from("tasks").update({...}).eq("id", id)` |
| Delete | `supabase.from("tasks").delete().eq("id", id)` |
| Upload | `supabase.storage.from("bucket").upload(path, file)` |
| File URL | `supabase.storage.from("bucket").getPublicUrl(path)` |
| Delete file | `supabase.storage.from("bucket").remove([path])` |
