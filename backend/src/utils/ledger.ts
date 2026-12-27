import { Prisma } from "@prisma/client";

// Serializes every stored-balance mutation (transactions, fund top-ups) so two
// requests cannot both pass the funds check before either write becomes visible.
const LEDGER_LOCK_KEY = 764123901;

type DbClient = Prisma.TransactionClient;

/** Income adds to the fund; expense subtracts from it. */
export function signedAmount(
  type: "INCOME" | "EXPENSE",
  amount: Prisma.Decimal,
): Prisma.Decimal {
  return type === "INCOME" ? amount : amount.negated();
}

export async function lockLedger(db: DbClient): Promise<void> {
  // pg_advisory_xact_lock returns PostgreSQL `void`; cast to text so Prisma's
  // raw query deserializer receives a supported scalar type.
  await db.$queryRaw`SELECT pg_advisory_xact_lock(${LEDGER_LOCK_KEY}::bigint)::text AS locked`;
}
