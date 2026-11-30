// Todos REST API running as a Supabase Edge Function.
//
//   GET    /todos            -> list todos
//   POST   /todos            -> create   body: { "title": "..." }
//   PATCH  /todos/:id        -> update   body: { "done": true } and/or { "title": "..." }
//   DELETE /todos/:id        -> delete
//
// Callers must send the project's publishable key in the `apikey` header.

import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*", // tighten to your UI's URL for real use
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
};

const json = (body: unknown, status = 200) => Response.json(body, { status });

const api = withSupabase({ auth: ["publishable", "secret"] }, async (req, ctx) => {
  const db = ctx.supabaseAdmin; // RLS has no policies, so only this client can access the table
  const url = new URL(req.url);
  // Path looks like /todos or /todos/123 (a /functions/v1 prefix may be present)
  const idPart = url.pathname.split("/todos")[1]?.replace(/^\//, "") ?? "";
  const id = idPart ? Number(idPart) : null;

  if (idPart && !Number.isInteger(id)) return json({ error: "Invalid id" }, 400);

  switch (req.method) {
    case "GET": {
      const { data, error } = await db.from("todos").select("*").order("created_at");
      return error ? json({ error: error.message }, 500) : json(data);
    }

    case "POST": {
      const { title } = await req.json().catch(() => ({}));
      if (typeof title !== "string" || !title.trim()) {
        return json({ error: "title is required" }, 400);
      }
      const { data, error } = await db
        .from("todos").insert({ title: title.trim() }).select().single();
      return error ? json({ error: error.message }, 500) : json(data, 201);
    }

    case "PATCH": {
      if (id === null) return json({ error: "id is required" }, 400);
      const body = await req.json().catch(() => ({}));
      const changes: Record<string, unknown> = {};
      if (typeof body.done === "boolean") changes.done = body.done;
      if (typeof body.title === "string" && body.title.trim()) changes.title = body.title.trim();
      if (!Object.keys(changes).length) return json({ error: "Nothing to update" }, 400);

      const { data, error } = await db
        .from("todos").update(changes).eq("id", id).select().maybeSingle();
      if (error) return json({ error: error.message }, 500);
      return data ? json(data) : json({ error: "Not found" }, 404);
    }

    case "DELETE": {
      if (id === null) return json({ error: "id is required" }, 400);
      const { error } = await db.from("todos").delete().eq("id", id);
      return error ? json({ error: error.message }, 500) : new Response(null, { status: 204 });
    }

    default:
      return json({ error: "Method not allowed" }, 405);
  }
});

export default {
  async fetch(req: Request): Promise<Response> {
    // Browser preflight requests carry no apikey, so answer them before auth.
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    let res: Response;
    try {
      res = await api.fetch(req);
    } catch (err) {
      res = json({ error: String(err) }, 500);
    }
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(corsHeaders)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  },
};
