/**
 * Integration tests. Need the local Supabase stack running (`npx supabase start` in project-5/)
 * and a seeded database (`npm run db:seed`). A throwaway user is created and deleted per run.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { SignJWT } from "jose";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/db";

const SUPABASE_URL = process.env.SUPABASE_URL!;
const admin = createClient(SUPABASE_URL, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const publicClient = createClient(SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY!, {
  auth: { persistSession: false },
});

let userId: string;
let token: string;
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  const email = `test-${randomUUID()}@example.test`;
  const password = `pw-${randomUUID()}`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  userId = created.data.user.id;

  const signedIn = await publicClient.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  token = signedIn.data.session.access_token;
});

afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId);
  await prisma.$disconnect();
});

describe("authentication", () => {
  it("leaves /health public", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok", database: "up" });
  });

  it("rejects requests without a token", async () => {
    const res = await request(app).get("/api/dashboard/summary");
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/missing bearer token/i);
  });

  it("rejects a malformed token", async () => {
    const res = await request(app).get("/api/orders").set("Authorization", "Bearer not-a-jwt");
    expect(res.status).toBe(401);
  });

  it("rejects a token signed with someone else's key", async () => {
    const forged = await new SignJWT({ role: "authenticated", email: "x@example.test" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(randomUUID())
      .setIssuer(`${SUPABASE_URL}/auth/v1`)
      .setAudience("authenticated")
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("attacker-secret-attacker-secret-32b"));
    const res = await request(app).get("/api/products").set("Authorization", `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  it("returns the signed-in user from /me", async () => {
    const res = await request(app).get("/api/me").set(auth());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: userId, role: "authenticated" });
  });
});

describe("dashboard", () => {
  it("returns KPI summary", async () => {
    const res = await request(app).get("/api/dashboard/summary").set(auth());
    expect(res.status).toBe(200);
    expect(res.body.totalRevenue).toBeGreaterThan(0);
    expect(res.body.productCount).toBe(15);
    expect(res.body.completedOrders).toBeLessThanOrEqual(res.body.totalOrders);
  });

  it("returns one bucket per requested month", async () => {
    const res = await request(app).get("/api/dashboard/revenue-by-month?months=6").set(auth());
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(6);
    expect(res.body[0].month).toMatch(/^\d{4}-\d{2}$/);
  });

  it("rejects an out-of-range months value", async () => {
    const res = await request(app).get("/api/dashboard/revenue-by-month?months=0").set(auth());
    expect(res.status).toBe(422);
  });

  it("returns sales by category, region and top products", async () => {
    const [cat, region, top] = await Promise.all([
      request(app).get("/api/dashboard/sales-by-category").set(auth()),
      request(app).get("/api/dashboard/sales-by-region").set(auth()),
      request(app).get("/api/dashboard/top-products?limit=3").set(auth()),
    ]);
    expect(cat.status).toBe(200);
    expect(cat.body).toHaveLength(5);
    expect(region.status).toBe(200);
    expect(region.body.length).toBeLessThanOrEqual(4);
    expect(top.status).toBe(200);
    expect(top.body).toHaveLength(3);
    expect(top.body[0].revenue).toBeGreaterThanOrEqual(top.body[1].revenue);
  });
});

describe("orders", () => {
  it("creates, lists and deletes an order", async () => {
    const products = await request(app).get("/api/products").set(auth());
    const product = products.body[0];

    const created = await request(app)
      .post("/api/orders")
      .set(auth())
      .send({ productId: product.id, quantity: 2, region: "EAST" });
    expect(created.status).toBe(201);
    expect(created.body.total).toBeCloseTo(product.price * 2, 2);

    const list = await request(app).get("/api/orders?limit=1").set(auth());
    expect(list.body.items[0].id).toBe(created.body.id);

    const del = await request(app).delete(`/api/orders/${created.body.id}`).set(auth());
    expect(del.status).toBe(204);

    const again = await request(app).delete(`/api/orders/${created.body.id}`).set(auth());
    expect(again.status).toBe(404);
  });

  it("rejects invalid input", async () => {
    const res = await request(app)
      .post("/api/orders")
      .set(auth())
      .send({ productId: 1, quantity: 0, region: "MARS" });
    expect(res.status).toBe(422);
  });

  it("rejects unknown fields", async () => {
    const res = await request(app)
      .post("/api/orders")
      .set(auth())
      .send({ productId: 1, quantity: 1, region: "EAST", total: 1 });
    expect(res.status).toBe(422);
  });

  it("returns 404 for an unknown product", async () => {
    const res = await request(app)
      .post("/api/orders")
      .set(auth())
      .send({ productId: 999999, quantity: 1, region: "EAST" });
    expect(res.status).toBe(404);
  });
});

describe("chat", () => {
  let roomId: number;

  it("lists rooms, including the default #general", async () => {
    const res = await request(app).get("/api/chat/rooms").set(auth());
    expect(res.status).toBe(200);
    const general = res.body.find((r: { name: string }) => r.name === "general");
    expect(general).toBeDefined();
    roomId = general.id;
  });

  it("requires a token", async () => {
    const res = await request(app).get("/api/chat/rooms");
    expect(res.status).toBe(401);
  });

  it("sends, lists, pages and deletes messages", async () => {
    const sent = await request(app)
      .post(`/api/chat/rooms/${roomId}/messages`)
      .set(auth())
      .send({ body: "  hello from the tests  " });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ roomId, userId, body: "hello from the tests" });
    // Display name comes from the token, never the full email address
    expect(sent.body.authorName).not.toContain("@");

    const second = await request(app).post(`/api/chat/rooms/${roomId}/messages`).set(auth()).send({ body: "second" });

    const latest = await request(app).get(`/api/chat/rooms/${roomId}/messages?limit=1`).set(auth());
    expect(latest.status).toBe(200);
    expect(latest.body.items.map((m: { id: number }) => m.id)).toEqual([second.body.id]);
    expect(latest.body.hasMore).toBe(true);

    const older = await request(app)
      .get(`/api/chat/rooms/${roomId}/messages?limit=1&before=${second.body.id}`)
      .set(auth());
    expect(older.body.items[0].id).toBe(sent.body.id);

    for (const id of [sent.body.id, second.body.id]) {
      const del = await request(app).delete(`/api/chat/messages/${id}`).set(auth());
      expect(del.status).toBe(204);
    }
    const gone = await request(app).delete(`/api/chat/messages/${sent.body.id}`).set(auth());
    expect(gone.status).toBe(404);
  });

  it("rejects empty, too long and unknown-field messages", async () => {
    const url = `/api/chat/rooms/${roomId}/messages`;
    expect((await request(app).post(url).set(auth()).send({ body: "   " })).status).toBe(422);
    expect((await request(app).post(url).set(auth()).send({ body: "x".repeat(2001) })).status).toBe(422);
    expect((await request(app).post(url).set(auth()).send({ body: "hi", userId: randomUUID() })).status).toBe(422);
  });

  it("returns 404 for an unknown room", async () => {
    const res = await request(app).post("/api/chat/rooms/999999/messages").set(auth()).send({ body: "hi" });
    expect(res.status).toBe(404);
  });

  it("only lets authors delete their own messages", async () => {
    const other = await prisma.chatMessage.create({
      data: { roomId, userId: randomUUID(), authorName: "someone-else", body: "not yours" },
    });
    try {
      const res = await request(app).delete(`/api/chat/messages/${other.id}`).set(auth());
      expect(res.status).toBe(403);
    } finally {
      await prisma.chatMessage.delete({ where: { id: other.id } });
    }
  });

  it("creates rooms with valid, unique names", async () => {
    const name = `test-${randomUUID().slice(0, 8)}`;
    const created = await request(app).post("/api/chat/rooms").set(auth()).send({ name });
    expect(created.status).toBe(201);
    try {
      const dup = await request(app).post("/api/chat/rooms").set(auth()).send({ name });
      expect(dup.status).toBe(409);
      const bad = await request(app).post("/api/chat/rooms").set(auth()).send({ name: "Bad Name!" });
      expect(bad.status).toBe(422);
    } finally {
      await prisma.chatRoom.delete({ where: { id: created.body.id } });
    }
  });
});

describe("chat room approval", () => {
  // A second user who asks to join rooms owned by the main test user.
  let otherId: string;
  let otherToken: string;
  const asOther = () => ({ Authorization: `Bearer ${otherToken}` });
  const roomIds: number[] = [];

  beforeAll(async () => {
    const email = `test-${randomUUID()}@example.test`;
    const password = `pw-${randomUUID()}`;
    const created = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: "Requester Test" },
    });
    if (created.error) throw created.error;
    otherId = created.data.user.id;
    const signedIn = await publicClient.auth.signInWithPassword({ email, password });
    if (signedIn.error) throw signedIn.error;
    otherToken = signedIn.data.session.access_token;
  });

  afterAll(async () => {
    if (roomIds.length) await prisma.chatRoom.deleteMany({ where: { id: { in: roomIds } } });
    if (otherId) await admin.auth.admin.deleteUser(otherId);
  });

  async function newRoom() {
    const res = await request(app).post("/api/chat/rooms").set(auth()).send({ name: `test-${randomUUID().slice(0, 8)}` });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ access: "owner", requiresApproval: true });
    roomIds.push(res.body.id);
    return res.body.id as number;
  }
  const accessIn = async (roomId: number, headers: Record<string, string>) => {
    const rooms = await request(app).get("/api/chat/rooms").set(headers);
    return rooms.body.find((r: { id: number }) => r.id === roomId);
  };

  it("keeps #general open to everyone", async () => {
    const general = (await request(app).get("/api/chat/rooms").set(asOther())).body.find(
      (r: { name: string }) => r.name === "general",
    );
    expect(general).toMatchObject({ access: "open", requiresApproval: false });
  });

  it("shows new rooms to others, but they can't read or send until approved", async () => {
    const roomId = await newRoom();
    expect(await accessIn(roomId, asOther())).toMatchObject({ access: "none" });

    expect((await request(app).get(`/api/chat/rooms/${roomId}/messages`).set(asOther())).status).toBe(403);
    const send = await request(app).post(`/api/chat/rooms/${roomId}/messages`).set(asOther()).send({ body: "hi" });
    expect(send.status).toBe(403);
  });

  it("join request -> owner approves -> requester can chat", async () => {
    const roomId = await newRoom();

    const join = await request(app).post(`/api/chat/rooms/${roomId}/join`).set(asOther());
    expect(join.status).toBe(200);
    expect(join.body.access).toBe("pending");
    // Still locked while pending
    expect((await request(app).get(`/api/chat/rooms/${roomId}/messages`).set(asOther())).status).toBe(403);

    // Owner sees the request (with the display name, not the email)
    expect(await accessIn(roomId, auth())).toMatchObject({ access: "owner", pendingRequests: 1 });
    const requests = await request(app).get(`/api/chat/rooms/${roomId}/requests`).set(auth());
    expect(requests.status).toBe(200);
    expect(requests.body).toEqual([expect.objectContaining({ userId: otherId, name: "Requester Test" })]);

    // Only the owner may decide
    expect((await request(app).get(`/api/chat/rooms/${roomId}/requests`).set(asOther())).status).toBe(403);
    const selfApprove = await request(app).post(`/api/chat/rooms/${roomId}/requests/${otherId}/approve`).set(asOther());
    expect(selfApprove.status).toBe(403);

    const approve = await request(app).post(`/api/chat/rooms/${roomId}/requests/${otherId}/approve`).set(auth());
    expect(approve.status).toBe(204);
    expect(await accessIn(roomId, asOther())).toMatchObject({ access: "member" });
    expect(await accessIn(roomId, auth())).toMatchObject({ pendingRequests: 0 });

    const send = await request(app).post(`/api/chat/rooms/${roomId}/messages`).set(asOther()).send({ body: "thanks!" });
    expect(send.status).toBe(201);
    expect((await request(app).get(`/api/chat/rooms/${roomId}/messages`).set(asOther())).body.items).toHaveLength(1);

    // Already decided: nothing pending any more
    const again = await request(app).post(`/api/chat/rooms/${roomId}/requests/${otherId}/approve`).set(auth());
    expect(again.status).toBe(404);
  });

  it("declined requesters stay locked out and may ask again", async () => {
    const roomId = await newRoom();
    await request(app).post(`/api/chat/rooms/${roomId}/join`).set(asOther());

    const decline = await request(app).post(`/api/chat/rooms/${roomId}/requests/${otherId}/decline`).set(auth());
    expect(decline.status).toBe(204);
    expect(await accessIn(roomId, asOther())).toMatchObject({ access: "declined" });
    expect((await request(app).post(`/api/chat/rooms/${roomId}/messages`).set(asOther()).send({ body: "x" })).status).toBe(403);

    const retry = await request(app).post(`/api/chat/rooms/${roomId}/join`).set(asOther());
    expect(retry.body.access).toBe("pending");
  });

  it("temporary rooms deliver messages without storing them", async () => {
    const res = await request(app)
      .post("/api/chat/rooms")
      .set(auth())
      .send({ name: `test-${randomUUID().slice(0, 8)}`, temporary: true });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ access: "owner", temporary: true, requiresApproval: true });
    const roomId = res.body.id as number;
    roomIds.push(roomId);

    // Normal rooms stay stored
    expect(await accessIn(roomIds[0]!, auth())).toMatchObject({ temporary: false });

    const sent = await request(app).post(`/api/chat/rooms/${roomId}/messages`).set(auth()).send({ body: "  gone soon  " });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ roomId, userId, body: "gone soon" });
    expect(sent.body.authorName).not.toContain("@");

    // Nothing stored, nothing to list or delete
    expect(await prisma.chatMessage.count({ where: { roomId } })).toBe(0);
    const list = await request(app).get(`/api/chat/rooms/${roomId}/messages`).set(auth());
    expect(list.body).toEqual({ items: [], hasMore: false });
    expect((await request(app).delete(`/api/chat/messages/${sent.body.id}`).set(auth())).status).toBe(404);

    // Same membership rules as any other room
    const outsider = await request(app).post(`/api/chat/rooms/${roomId}/messages`).set(asOther()).send({ body: "hi" });
    expect(outsider.status).toBe(403);
  });

  it("returns 404 for unknown rooms and requests", async () => {
    expect((await request(app).post("/api/chat/rooms/999999/join").set(asOther())).status).toBe(404);
    const roomId = await newRoom();
    expect((await request(app).post(`/api/chat/rooms/${roomId}/requests/not-a-uuid/approve`).set(auth())).status).toBe(404);
    expect((await request(app).post(`/api/chat/rooms/${roomId}/requests/${randomUUID()}/decline`).set(auth())).status).toBe(404);
  });
});
