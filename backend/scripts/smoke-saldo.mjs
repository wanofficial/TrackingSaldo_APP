import { prisma } from "./prisma-client.mjs";

/**
 * Smoke scripts clean rows directly with Prisma, bypassing the API, so the
 * stored fund balance would keep the effects of deleted transactions.
 * Capture the fund state before a run and restore it afterwards.
 */
export async function captureSaldoState() {
  return prisma.saldo.findMany({ select: { id: true, balance: true } });
}

export async function restoreSaldoState(before) {
  const known = new Set(before.map((saldo) => saldo.id));
  const current = await prisma.saldo.findMany({
    select: { id: true, _count: { select: { projects: true } } },
  });
  for (const saldo of current) {
    if (!known.has(saldo.id) && saldo._count.projects === 0) {
      await prisma.saldo.delete({ where: { id: saldo.id } });
    }
  }
  for (const saldo of before) {
    await prisma.saldo.updateMany({
      where: { id: saldo.id },
      data: { balance: saldo.balance },
    });
  }
}
