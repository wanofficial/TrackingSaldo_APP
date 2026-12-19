"use client";

import { useMemo } from "react";
import { useListPage } from "@/hooks/useListPage";

const DEFAULT_PAGE_SIZE = 10;

export function useClientTable<T>(
  items: T[],
  search: string,
  getSearchText: (item: T) => string,
  filterKey = "",
) {
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredItems = useMemo(
    () =>
      normalizedSearch
        ? items.filter((item) =>
            getSearchText(item).toLocaleLowerCase().includes(normalizedSearch),
          )
        : items,
    [getSearchText, items, normalizedSearch],
  );
  const { setPage, clampTo } = useListPage(`${filterKey}|${normalizedSearch}`);
  const totalPages = Math.max(Math.ceil(filteredItems.length / DEFAULT_PAGE_SIZE), 1);
  const currentPage = clampTo(totalPages);
  const pageItems = filteredItems.slice(
    (currentPage - 1) * DEFAULT_PAGE_SIZE,
    currentPage * DEFAULT_PAGE_SIZE,
  );

  return {
    filteredItems,
    pageItems,
    page: currentPage,
    totalPages,
    setPage,
  };
}
