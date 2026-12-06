"use client";

import { format } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import { useSyncExternalStore } from "react";
import { todayIso } from "@/lib/format";

// Clock values are external state: read them in a snapshot instead of setting
// state in an effect. The server snapshot is intentionally stable for hydration.
const subscribe = () => () => {};
const empty = () => "";
const yearZero = () => 0;
const getTodayIso = () => todayIso();
const getTodayLabel = () => format(new Date(), "EEEE, dd MMMM yyyy", { locale: idLocale });
const getCurrentYear = () => new Date().getFullYear();

export function useTodayIso(): string {
  return useSyncExternalStore(subscribe, getTodayIso, empty);
}

export function useTodayLabel(): string {
  return useSyncExternalStore(subscribe, getTodayLabel, empty);
}

export function useCurrentYear(): number {
  return useSyncExternalStore(subscribe, getCurrentYear, yearZero);
}
