import { prisma } from "../db";
import type { CategorySales, DashboardSummary, MonthlyRevenue, RegionSales, TopProduct } from "../models";

const COMPLETED = { status: "COMPLETED" as const };
const round2 = (n: number) => Math.round(n * 100) / 100;

export async function getSummary(): Promise<DashboardSummary> {
  const [totalOrders, completed, productCount] = await Promise.all([
    prisma.order.count(),
    prisma.order.aggregate({ where: COMPLETED, _sum: { total: true }, _count: true }),
    prisma.product.count(),
  ]);
  const totalRevenue = Number(completed._sum.total ?? 0);
  return {
    totalRevenue: round2(totalRevenue),
    totalOrders,
    completedOrders: completed._count,
    averageOrderValue: completed._count ? round2(totalRevenue / completed._count) : 0,
    productCount,
  };
}

export async function getRevenueByMonth(months: number): Promise<MonthlyRevenue[]> {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));

  const orders = await prisma.order.findMany({
    where: { ...COMPLETED, orderedAt: { gte: start } },
    select: { total: true, orderedAt: true },
  });

  // Pre-fill every month so the chart has no gaps
  const buckets = new Map<string, MonthlyRevenue>();
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
    const key = d.toISOString().slice(0, 7);
    buckets.set(key, { month: key, revenue: 0, orders: 0 });
  }
  for (const o of orders) {
    const b = buckets.get(o.orderedAt.toISOString().slice(0, 7));
    if (b) {
      b.revenue += Number(o.total);
      b.orders += 1;
    }
  }
  return [...buckets.values()].map((b) => ({ ...b, revenue: round2(b.revenue) }));
}

export async function getSalesByCategory(): Promise<CategorySales[]> {
  const [grouped, products] = await Promise.all([
    prisma.order.groupBy({ by: ["productId"], where: COMPLETED, _sum: { total: true, quantity: true } }),
    prisma.product.findMany({ select: { id: true, category: { select: { name: true } } } }),
  ]);
  const categoryOf = new Map(products.map((p) => [p.id, p.category.name]));

  const totals = new Map<string, CategorySales>();
  for (const g of grouped) {
    const category = categoryOf.get(g.productId) ?? "Unknown";
    const t = totals.get(category) ?? { category, revenue: 0, unitsSold: 0 };
    t.revenue += Number(g._sum.total ?? 0);
    t.unitsSold += g._sum.quantity ?? 0;
    totals.set(category, t);
  }
  return [...totals.values()]
    .map((t) => ({ ...t, revenue: round2(t.revenue) }))
    .sort((a, b) => b.revenue - a.revenue);
}

export async function getSalesByRegion(): Promise<RegionSales[]> {
  const grouped = await prisma.order.groupBy({
    by: ["region"],
    where: COMPLETED,
    _sum: { total: true },
    _count: true,
  });
  return grouped
    .map((g) => ({ region: g.region, revenue: round2(Number(g._sum.total ?? 0)), orders: g._count }))
    .sort((a, b) => b.revenue - a.revenue);
}

export async function getTopProducts(limit: number): Promise<TopProduct[]> {
  const grouped = await prisma.order.groupBy({
    by: ["productId"],
    where: COMPLETED,
    _sum: { total: true, quantity: true },
    orderBy: { _sum: { total: "desc" } },
    take: limit,
  });
  const products = await prisma.product.findMany({
    where: { id: { in: grouped.map((g) => g.productId) } },
    include: { category: true },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  return grouped.map((g) => ({
    productId: g.productId,
    name: byId.get(g.productId)?.name ?? "Unknown",
    category: byId.get(g.productId)?.category.name ?? "Unknown",
    revenue: round2(Number(g._sum.total ?? 0)),
    unitsSold: g._sum.quantity ?? 0,
  }));
}
