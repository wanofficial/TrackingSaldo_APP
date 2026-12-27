import type { Metadata } from "next";
import { SaldosView } from "@/components/saldos/SaldosView";

export const metadata: Metadata = { title: "Saldo" };

// AuthProvider blocks this segment until the session check resolves.
export const instant = false;

export default function SaldosPage() {
  return <SaldosView />;
}
