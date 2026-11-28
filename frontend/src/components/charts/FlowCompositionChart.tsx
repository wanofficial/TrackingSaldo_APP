"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { ReportTotals } from "@/types/report";
import { chartAmount, chartCurrency } from "./chart-utils";

export function FlowCompositionChart({ totals }: { totals: ReportTotals }) {
  const data = [
    { name: "Pemasukan", value: chartAmount(totals.totalIncome), color: "#299d78" },
    { name: "Pengeluaran", value: chartAmount(totals.totalExpense), color: "#d85d72" },
  ];

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="h-56 w-full" aria-label="Grafik komposisi pemasukan dan pengeluaran">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius={58}
              outerRadius={84}
              paddingAngle={3}
              stroke="none"
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value) => chartCurrency(value)}
              contentStyle={{
                borderRadius: 12,
                border: "1px solid #f2dce5",
                boxShadow: "0 10px 30px -18px rgba(56,38,48,0.5)",
                fontSize: 12,
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="grid w-full grid-cols-2 gap-2 text-center">
        {data.map((entry) => (
          <div key={entry.name} className="rounded-xl bg-light-pink px-3 py-2">
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-muted">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </div>
            <p className="mt-1 text-xs font-bold tabular-nums text-ink">
              {chartCurrency(entry.value)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
