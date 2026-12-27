import type { QueryClient } from "@tanstack/react-query";

/**
 * Every financial mutation must refresh all views derived from the same data.
 * Catalog keys live under ["projects", ...], so invalidating projects covers them.
 */
export function invalidateFinancialData(queryClient: QueryClient): Promise<unknown> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["transactions"] }),
    queryClient.invalidateQueries({ queryKey: ["projects"] }),
    queryClient.invalidateQueries({ queryKey: ["reports"] }),
    queryClient.invalidateQueries({ queryKey: ["saldos"] }),
  ]);
}
