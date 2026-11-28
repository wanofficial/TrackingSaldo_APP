import Decimal from "decimal.js";
import { formatDecimal } from "@/lib/format";

/** Convert a decimal string to a number only at the chart rendering boundary. */
export function chartAmount(value: string): number {
  return new Decimal(value).toNumber();
}

function firstValue(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

export function chartCurrency(value: unknown): string {
  const raw = firstValue(value);
  return `Rp ${formatDecimal(raw === undefined || raw === null ? "0" : String(raw))}`;
}

export function axisCurrency(value: unknown): string {
  const amount = Number(firstValue(value));
  if (!Number.isFinite(amount)) return "";
  const absolute = Math.abs(amount);
  if (absolute >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)} jt`;
  if (absolute >= 1_000) return `${Math.round(amount / 1_000)} rb`;
  return String(Math.round(amount));
}
