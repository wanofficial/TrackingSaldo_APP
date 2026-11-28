import type { LucideIcon } from "lucide-react";
import { Card } from "./card";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "primary",
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  tone?: "primary" | "income" | "expense" | "balance" | "muted";
  className?: string;
}) {
  const tones = {
    primary: "bg-blush text-primary-deep",
    income: "bg-[#e7f6f0] text-income",
    expense: "bg-[#fdecef] text-expense",
    balance: "bg-soft-pink text-balance",
    muted: "bg-[#f6f1f3] text-muted",
  };

  return (
    <Card className={cn("flex items-start gap-4 p-5 transition hover:-translate-y-0.5 hover:shadow-lg", className)}>
      <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", tones[tone])}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted">{label}</p>
        <p className="mt-1 truncate text-xl font-bold tabular-nums tracking-tight text-ink">
          {value}
        </p>
        {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
      </div>
    </Card>
  );
}
