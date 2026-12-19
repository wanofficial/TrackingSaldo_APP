import type { Metadata } from "next";
import { ReportsView } from "@/components/reports/ReportsView";

export const metadata: Metadata = { title: "Financial Reports" };

// AuthProvider blocks this segment until the session check resolves.
export const instant = false;

export default function ReportsPage() {
  return <ReportsView />;
}
