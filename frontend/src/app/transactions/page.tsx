import type { Metadata } from "next";
import { Suspense } from "react";
import { TransactionsView } from "@/components/transactions/TransactionsView";
import { TableSkeleton } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Transactions" };

export default function TransactionsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <TransactionsView />
    </Suspense>
  );
}
