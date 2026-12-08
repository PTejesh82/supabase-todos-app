import { useCallback, useEffect, useState } from "react";
import {
  api,
  type CategorySales,
  type DashboardSummary,
  type MonthlyRevenue,
  type Order,
  type Paged,
  type Product,
  type RegionSales,
  type TopProduct,
} from "./api";

export interface DashboardData {
  summary: DashboardSummary;
  monthly: MonthlyRevenue[];
  categories: CategorySales[];
  regions: RegionSales[];
  topProducts: TopProduct[];
  products: Product[];
  orders: Paged<Order>;
}

/**
 * Loads every dashboard dataset in parallel. `reload()` refetches after a change.
 * Nothing is fetched while `enabled` is false (e.g. the chat tab is open).
 */
export function useDashboardData(months: number, enabled = true) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [summary, monthly, categories, regions, topProducts, products, orders] = await Promise.all([
        api.summary(),
        api.revenueByMonth(months),
        api.salesByCategory(),
        api.salesByRegion(),
        api.topProducts(5),
        api.products(),
        api.orders(8),
      ]);
      setData({ summary, monthly, categories, regions, topProducts, products, orders });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [months]);

  useEffect(() => {
    if (enabled) void reload();
  }, [reload, enabled]);

  return { data, error, loading, reload };
}
