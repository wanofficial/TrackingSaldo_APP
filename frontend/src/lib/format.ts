import { format, isValid, parseISO } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import Decimal from "decimal.js";

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Formats from a decimal string; no JS float is used as the money source of truth. */
export function formatCurrency(value: string | number | Decimal): string {
  const amount = new Decimal(value);
  const sign = amount.isNegative() ? "-" : "";
  // Always show cents so every screen matches the stored 2-decimal precision.
  const [whole, fraction] = amount.abs().toFixed(2).split(".");
  return `${sign}Rp ${groupThousands(whole ?? "0")},${fraction ?? "00"}`;
}

export function formatDecimal(value: string | number | Decimal): string {
  const amount = new Decimal(value);
  const sign = amount.isNegative() ? "-" : "";
  const [whole, fraction] = amount.abs().toFixed(2).split(".");
  return `${sign}${groupThousands(whole ?? "0")},${fraction ?? "00"}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  try {
    return format(parseISO(value.slice(0, 10)), "dd MMM yyyy", { locale: idLocale });
  } catch {
    return "—";
  }
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = parseISO(value);
  if (!isValid(parsed)) return "—";
  return format(parsed, "dd MMM yyyy · HH:mm", { locale: idLocale });
}

export function formatMonth(value: string): string {
  // Accept both "YYYY-MM" and full date strings from the API.
  const month = value.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) return value;
  const parsed = parseISO(`${month}-01`);
  if (!isValid(parsed)) return value;
  return format(parsed, "MMM yyyy", { locale: idLocale });
}

export function todayIso(): string {
  return format(new Date(), "yyyy-MM-dd");
}
