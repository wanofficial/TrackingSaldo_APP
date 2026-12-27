import {
  ChartNoAxesCombined,
  FolderKanban,
  LayoutDashboard,
  ListTree,
  ArrowLeftRight,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  dynamic?: "firstProjectCatalogs";
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const navigationGroups: NavGroup[] = [
  {
    label: "OVERVIEW",
    items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }],
  },
  {
    label: "FINANCIAL MANAGEMENT",
    items: [
      { label: "Saldo", href: "/saldos", icon: Wallet },
      { label: "Transactions", href: "/transactions", icon: ArrowLeftRight },
      { label: "Projects", href: "/projects", icon: FolderKanban },
      { label: "Katalog", href: "/projects", icon: ListTree, dynamic: "firstProjectCatalogs" },
      { label: "Financial Reports", href: "/reports", icon: ChartNoAxesCombined },
    ],
  },
];

export const routeTitles: Record<string, { title: string; section: string }> = {
  "/dashboard": { title: "Dashboard", section: "Overview" },
  "/saldos": { title: "Saldo", section: "Financial Management" },
  "/transactions": { title: "Transactions", section: "Financial Management" },
  "/projects": { title: "Projects", section: "Financial Management" },
  "/projects/new": { title: "Tambah Proyek", section: "Financial Management" },
  "/reports": { title: "Financial Reports", section: "Financial Management" },
};
