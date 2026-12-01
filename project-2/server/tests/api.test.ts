/**
 * Integration tests: run against the database in DATABASE_URL (seed it first: `npm run db:seed`).
 */
import "dotenv/config";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/db";

afterAll(() => prisma.$disconnect());

describe("health", () => {
  it("reports the database is up", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok", database: "up" });
  });
});

describe("dashboard", () => {
  it("returns KPI summary", async () => {
    const res = await request(app).get("/api/dashboard/summary");
    expect(res.status).toBe(200);
    expect(res.body.totalRevenue).toBeGreaterThan(0);
    expect(res.body.productCount).toBe(15);
    expect(res.body.completedOrders).toBeLessThanOrEqual(res.body.totalOrders);
  });

  it("returns one bucket per requested month", async () => {
    const res = await request(app).get("/api/dashboard/revenue-by-month?months=6");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(6);
    expect(res.body[0].month).toMatch(/^\d{4}-\d{2}$/);
  });

  it("rejects an out-of-range months value", async () => {
    const res = await request(app).get("/api/dashboard/revenue-by-month?months=0");
    expect(res.status).toBe(422);
  });

  it("returns sales by category, region and top products", async () => {
    const [cat, region, top] = await Promise.all([
      request(app).get("/api/dashboard/sales-by-category"),
      request(app).get("/api/dashboard/sales-by-region"),
      request(app).get("/api/dashboard/top-products?limit=3"),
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
    const products = await request(app).get("/api/products");
    const product = products.body[0];

    const created = await request(app)
      .post("/api/orders")
      .send({ productId: product.id, quantity: 2, region: "EAST" });
    expect(created.status).toBe(201);
    expect(created.body.total).toBeCloseTo(product.price * 2, 2);

    const list = await request(app).get("/api/orders?limit=1");
    expect(list.body.items[0].id).toBe(created.body.id);

    const del = await request(app).delete(`/api/orders/${created.body.id}`);
    expect(del.status).toBe(204);

    const again = await request(app).delete(`/api/orders/${created.body.id}`);
    expect(again.status).toBe(404);
  });

  it("rejects invalid input", async () => {
    const res = await request(app).post("/api/orders").send({ productId: 1, quantity: 0, region: "MARS" });
    expect(res.status).toBe(422);
  });

  it("rejects unknown fields", async () => {
    const res = await request(app).post("/api/orders").send({ productId: 1, quantity: 1, region: "EAST", total: 1 });
    expect(res.status).toBe(422);
  });

  it("returns 404 for an unknown product", async () => {
    const res = await request(app).post("/api/orders").send({ productId: 999999, quantity: 1, region: "EAST" });
    expect(res.status).toBe(404);
  });
});
