"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMonth } from "@/lib/format";
import type { MonthlyReportPoint } from "@/types/report";
import { axisCurrency, chartAmount, chartCurrency } from "./chart-utils";

export function MonthlyTrendChart({ points }: { points: MonthlyReportPoint[] }) {
  const data = points.map((point) => ({
    month: formatMonth(point.month),
    income: chartAmount(point.totalIncome),
    expense: chartAmount(point.totalExpense),
  }));

  return (
    <div className="h-72 w-full" aria-label="Grafik tren pemasukan dan pengeluaran per bulan">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="incomeGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#299d78" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#299d78" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="expenseGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#d85d72" stopOpacity={0.3} />
              <stop offset="100%" stopColor="#d85d72" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#f2dce5" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="month"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#917b87", fontSize: 11 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#917b87", fontSize: 11 }}
            tickFormatter={axisCurrency}
            width={74}
          />
          <Tooltip
            formatter={(value) => chartCurrency(value)}
            contentStyle={{
              borderRadius: 12,
              border: "1px solid #f2dce5",
              boxShadow: "0 10px 30px -18px rgba(56,38,48,0.5)",
              fontSize: 12,
            }}
          />
          <Area
            type="monotone"
            dataKey="income"
            name="Pemasukan"
            stroke="#299d78"
            strokeWidth={2}
            fill="url(#incomeGradient)"
          />
          <Area
            type="monotone"
            dataKey="expense"
            name="Pengeluaran"
            stroke="#d85d72"
            strokeWidth={2}
            fill="url(#expenseGradient)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
