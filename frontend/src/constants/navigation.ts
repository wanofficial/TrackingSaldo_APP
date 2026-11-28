import {
  ChartNoAxesCombined,
  FolderKanban,
  LayoutDashboard,
  ListTree,
  Settings,
  ArrowLeftRight,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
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
      { label: "Transactions", href: "/transactions", icon: ArrowLeftRight },
      { label: "Projects", href: "/projects", icon: FolderKanban },
      { label: "Catalogs", href: "/catalogs", icon: ListTree },
      { label: "Financial Reports", href: "/reports", icon: ChartNoAxesCombined },
    ],
  },
  {
    label: "PREFERENCES",
    items: [{ label: "Settings", href: "/settings", icon: Settings }],
  },
];

export const routeTitles: Record<string, { title: string; section: string }> = {
  "/dashboard": { title: "Dashboard", section: "Overview" },
  "/transactions": { title: "Transactions", section: "Financial Management" },
  "/projects": { title: "Projects", section: "Financial Management" },
  "/projects/new": { title: "Tambah Proyek", section: "Financial Management" },
  "/catalogs": { title: "Catalogs", section: "Financial Management" },
  "/reports": { title: "Financial Reports", section: "Financial Management" },
  "/settings": { title: "Settings", section: "Preferences" },
};
