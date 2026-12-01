import { BarChart } from "@mui/x-charts/BarChart";
import { LineChart } from "@mui/x-charts/LineChart";
import { PieChart } from "@mui/x-charts/PieChart";
import { currency, monthLabel, type CategorySales, type MonthlyRevenue, type RegionSales, type TopProduct } from "../api";

const money = (v: number | null) => (v == null ? "" : currency(v));
const compactMoney = (v: number) =>
  v.toLocaleString(undefined, { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });

export function RevenueTrendChart({ data }: { data: MonthlyRevenue[] }) {
  return (
    <LineChart
      height={300}
      xAxis={[{ scaleType: "point", data: data.map((d) => monthLabel(d.month)) }]}
      yAxis={[{ valueFormatter: compactMoney, width: 60 }]}
      series={[{ data: data.map((d) => d.revenue), label: "Revenue", area: true, valueFormatter: money, showMark: false }]}
      sx={{ "& .MuiAreaElement-root": { fillOpacity: 0.15 } }}
      hideLegend
    />
  );
}

export function OrdersPerMonthChart({ data }: { data: MonthlyRevenue[] }) {
  return (
    <BarChart
      height={300}
      xAxis={[{ scaleType: "band", data: data.map((d) => monthLabel(d.month)) }]}
      series={[{ data: data.map((d) => d.orders), label: "Completed orders" }]}
      hideLegend
    />
  );
}

export function CategoryBarChart({ data }: { data: CategorySales[] }) {
  return (
    <BarChart
      height={300}
      layout="horizontal"
      yAxis={[{ scaleType: "band", data: data.map((d) => d.category), width: 110 }]}
      xAxis={[{ valueFormatter: compactMoney }]}
      series={[{ data: data.map((d) => d.revenue), label: "Revenue", valueFormatter: money }]}
      hideLegend
    />
  );
}

const regionName = (r: string) => r.charAt(0) + r.slice(1).toLowerCase();

export function RegionPieChart({ data }: { data: RegionSales[] }) {
  return (
    <PieChart
      height={300}
      series={[
        {
          data: data.map((d, i) => ({ id: i, value: d.revenue, label: regionName(d.region) })),
          innerRadius: 60,
          paddingAngle: 2,
          cornerRadius: 4,
          valueFormatter: (item) => currency(item.value),
          highlightScope: { fade: "global", highlight: "item" },
        },
      ]}
    />
  );
}

export function TopProductsChart({ data }: { data: TopProduct[] }) {
  return (
    <BarChart
      height={300}
      layout="horizontal"
      yAxis={[{ scaleType: "band", data: data.map((d) => d.name), width: 140 }]}
      xAxis={[{ valueFormatter: compactMoney }]}
      series={[{ data: data.map((d) => d.revenue), label: "Revenue", valueFormatter: money }]}
      hideLegend
    />
  );
}
