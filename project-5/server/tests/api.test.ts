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
