import type { Metadata } from "next";
import { DashboardView } from "@/components/dashboard/DashboardView";

export const metadata: Metadata = { title: "Dashboard" };

// AuthProvider blocks this segment until the session check resolves.
export const instant = false;

export default function DashboardPage() {
  return <DashboardView />;
}
