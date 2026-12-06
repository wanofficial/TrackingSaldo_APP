"use client";

import {
  Bar,
  Cell,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CatalogReportRow } from "@/types/report";
import { axisCurrency, chartAmount, chartCurrency } from "./chart-utils";

function shortLabel(name: string): string {
  return name.length > 20 ? `${name.slice(0, 19)}…` : name;
}

export function TopCatalogsChart({ rows }: { rows: CatalogReportRow[] }) {
  // The UI promises the largest catalogs, so sort here instead of trusting the API order.
  const data = [...rows]
    .sort((a, b) => Math.abs(Number(b.totalAmount)) - Math.abs(Number(a.totalAmount)))
    .slice(0, 5)
    .map((row) => ({
    catalogId: row.catalogId,
    name: shortLabel(row.name),
    fullName: row.name,
    amount: chartAmount(row.totalAmount),
    fill: row.type === "INCOME" ? "#299d78" : "#d85d72",
  }));

  return (
    <div className="h-72 w-full" aria-label="Grafik 5 katalog dengan nominal terbesar">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid stroke="#f2dce5" strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#917b87", fontSize: 11 }}
            tickFormatter={axisCurrency}
          />
          <YAxis
            type="category"
            dataKey="name"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#917b87", fontSize: 11 }}
            width={132}
          />
          <Tooltip
            formatter={(value) => chartCurrency(value)}
            labelFormatter={(_label, payload) => payload[0]?.payload?.fullName ?? ""}
            contentStyle={{
              borderRadius: 12,
              border: "1px solid #f2dce5",
              boxShadow: "0 10px 30px -18px rgba(56,38,48,0.5)",
              fontSize: 12,
            }}
          />
          <Bar dataKey="amount" name="Total" radius={[0, 8, 8, 0]}>
            {data.map((entry) => (
              <Cell key={entry.catalogId} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
