import type { Metadata } from "next";
import { SaldoDetail } from "@/components/saldos/SaldoDetail";

export const metadata: Metadata = { title: "Detail Saldo" };

export default async function SaldoDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SaldoDetail id={id} />;
}
