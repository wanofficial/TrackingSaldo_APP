import { format, parseISO } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import Decimal from "decimal.js";

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Formats from a decimal string; no JS float is used as the money source of truth. */
export function formatCurrency(value: string | number | Decimal): string {
  const amount = new Decimal(value);
  const sign = amount.isNegative() ? "-" : "";
  const rounded = amount.abs().toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
  return `Rp${sign} ${groupThousands(rounded)}`;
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
  try {
    return format(new Date(value), "dd MMM yyyy · HH:mm", { locale: idLocale });
  } catch {
    return "—";
  }
}

export function formatMonth(value: string): string {
  try {
    return format(parseISO(`${value}-01`), "MMM yyyy", { locale: idLocale });
  } catch {
    return value;
  }
}

export function todayIso(): string {
  return format(new Date(), "yyyy-MM-dd");
}
