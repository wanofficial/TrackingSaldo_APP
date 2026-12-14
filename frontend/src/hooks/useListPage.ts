"use client";

import { useState } from "react";

/**
 * Page state that follows its filter signature and stays inside the real page
 * range when data shrinks. Render-time synchronization avoids cascading effects.
 */
export function useListPage(filterKey: string) {
  const [page, setPage] = useState(1);
  const [lastFilterKey, setLastFilterKey] = useState(filterKey);

  if (filterKey !== lastFilterKey) {
    setLastFilterKey(filterKey);
    setPage(1);
  }

  const clampTo = (totalPages?: number) => {
    if (totalPages === undefined) return page;

    const limit = Math.max(totalPages, 1);
    if (page > limit) setPage(limit);
    return Math.min(page, limit);
  };

  return { page, setPage, clampTo };
}
