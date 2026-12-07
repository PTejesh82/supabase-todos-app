/**
 * Seeds categories, products and ~12 months of synthetic orders.
 * Deterministic (seeded PRNG) so every run produces the same data. Contains no personal data.
 */
import { PrismaClient, Region, OrderStatus } from "@prisma/client";

const prisma = new PrismaClient();

// Small deterministic PRNG (mulberry32)
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const catalog: Record<string, [string, number][]> = {
  Electronics: [["Wireless Earbuds", 59.99], ["Smart Watch", 149.0], ["USB-C Hub", 34.5]],
  "Home & Kitchen": [["Air Fryer", 89.99], ["Coffee Grinder", 39.95], ["Desk Lamp", 24.99]],
  Sports: [["Yoga Mat", 19.99], ["Running Shoes", 79.0], ["Water Bottle", 12.5]],
  Books: [["TypeScript Handbook", 29.99], ["Data Viz Guide", 34.0], ["SQL Basics", 22.5]],
  Toys: [["Building Blocks", 44.99], ["Puzzle 1000pc", 17.99], ["RC Car", 64.0]],
};

async function main() {
  const random = rng(42);
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(random() * arr.length)];

  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();

  const products: { id: number; price: number }[] = [];
  for (const [categoryName, items] of Object.entries(catalog)) {
    const category = await prisma.category.create({ data: { name: categoryName } });
    for (const [name, price] of items) {
      const p = await prisma.product.create({ data: { name, price, categoryId: category.id } });
      products.push({ id: p.id, price });
    }
  }

  const regions = Object.values(Region);
  const now = new Date();
  const orders = [];
  for (let monthsAgo = 11; monthsAgo >= 0; monthsAgo--) {
    // Gentle upward trend plus some seasonality
    const count = 80 + (11 - monthsAgo) * 8 + Math.round(random() * 30);
    for (let i = 0; i < count; i++) {
      const product = pick(products);
      const quantity = 1 + Math.floor(random() * 4);
      const day = 1 + Math.floor(random() * 28);
      const orderedAt = new Date(now.getFullYear(), now.getMonth() - monthsAgo, day, Math.floor(random() * 24));
      if (orderedAt > now) continue; // skip future days in the current month
      const roll = random();
      const status = roll < 0.85 ? OrderStatus.COMPLETED : roll < 0.95 ? OrderStatus.PENDING : OrderStatus.CANCELLED;
      orders.push({
        productId: product.id,
        quantity,
        unitPrice: product.price,
        total: Math.round(product.price * quantity * 100) / 100,
        region: pick(regions),
        status,
        orderedAt,
      });
    }
  }
  await prisma.order.createMany({ data: orders });

  console.log(`Seeded ${Object.keys(catalog).length} categories, ${products.length} products, ${orders.length} orders.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
