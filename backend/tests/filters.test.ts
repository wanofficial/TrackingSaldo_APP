import { describe, expect, it } from "vitest";
import { buildTransactionWhere } from "../src/utils/transaction-filter";

describe("buildTransactionWhere", () => {
  it("returns an empty filter when no criteria are given", () => {
    expect(buildTransactionWhere({})).toEqual({});
  });

  it("maps project, catalog and type directly", () => {
    expect(
      buildTransactionWhere({
        projectId: "project-1",
        catalogId: "catalog-1",
        type: "EXPENSE",
      }),
    ).toEqual({ projectId: "project-1", catalogId: "catalog-1", type: "EXPENSE" });
  });

  it("uses inclusive UTC day boundaries for date ranges", () => {
    expect(buildTransactionWhere({ from: "2026-01-01", to: "2026-01-31" })).toEqual({
      transactionDate: {
        gte: new Date("2026-01-01T00:00:00Z"),
        lte: new Date("2026-01-31T23:59:59.999Z"),
      },
    });
  });

  it("supports open-ended ranges", () => {
    const where = buildTransactionWhere({ from: "2026-03-01" });
    expect(where.transactionDate?.gte).toEqual(new Date("2026-03-01T00:00:00Z"));
    expect(where.transactionDate?.lte).toBeUndefined();
  });

  it("searches description, catalog name and project name", () => {
    expect(buildTransactionWhere({ search: "  sewa  " })).toEqual({
      OR: [
        { description: { contains: "  sewa  ", mode: "insensitive" } },
        { catalog: { name: { contains: "  sewa  ", mode: "insensitive" } } },
        { project: { name: { contains: "  sewa  ", mode: "insensitive" } } },
      ],
    });
  });
});
