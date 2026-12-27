"use client";

import {
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  WalletCards,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { navigationGroups, type NavItem } from "@/constants/navigation";
import { useProjects } from "@/hooks/useProjects";
import { cn } from "@/lib/utils";

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}

function SidebarContent({
  collapsed,
  pathname,
  onToggleCollapse,
}: {
  collapsed: boolean;
  pathname: string;
  onToggleCollapse: () => void;
}) {
  const projectsQuery = useProjects({
    status: "ACTIVE",
    limit: 1,
    sortBy: "createdAt",
    sortOrder: "desc",
  });
  const firstProjectId = projectsQuery.data?.items[0]?.id;
  // Katalog has no target until an active project exists. Rendering it with the
  // fallback href would create a second link to /projects alongside "Projects".
  const visibleItems = (items: NavItem[]) =>
    items.filter((item) => item.dynamic !== "firstProjectCatalogs" || Boolean(firstProjectId));
  const resolveHref = (item: NavItem) =>
    item.dynamic === "firstProjectCatalogs" && firstProjectId
      ? `/projects/${firstProjectId}/catalogs`
      : item.href;
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <div className={cn("flex h-16 items-center gap-3 px-5", collapsed && "justify-center px-2")}>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary-deep text-white shadow-[0_8px_18px_-8px_rgba(185,77,118,0.9)]">
          <WalletCards className="h-5 w-5" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-[15px] font-bold tracking-tight text-ink">TrackingSaldo</p>
            <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
              Financial suite
            </p>
          </div>
        )}
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {navigationGroups.map((group) => (
          <div key={group.label}>
            {!collapsed && (
              <p className="mb-2 px-3 text-[10px] font-bold tracking-[0.14em] text-muted/80">
                {group.label}
              </p>
            )}
            <div className="space-y-1">
              {visibleItems(group.items).map((item) => {
                const href = resolveHref(item);
                const active = isActive(href);
                const Icon = item.icon;
                return (
                  <Link
                    key={`${group.label}:${item.label}`}
                    href={href}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200",
                      active
                        ? "bg-blush text-primary-deep"
                        : "text-muted hover:bg-light-pink hover:text-primary-deep",
                      collapsed && "justify-center px-2",
                    )}
                  >
                    {active && (
                      <span className="absolute -left-3 h-6 w-1 rounded-r-full bg-primary" />
                    )}
                    <Icon className={cn("h-[18px] w-[18px] shrink-0", active && "text-primary")} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className={cn("border-t border-border-pink p-4", collapsed && "px-2")}>
        {!collapsed && (
          <div className="mb-3 flex items-start gap-2 rounded-xl bg-gradient-to-br from-blush to-light-pink p-3">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p className="text-[11px] leading-relaxed text-mauve">
              Saldo utama diperbarui otomatis dari setiap transaksi Anda.
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className={cn(
            "hidden w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted transition hover:bg-blush hover:text-primary-deep lg:flex",
            collapsed && "justify-center px-2",
          )}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          {!collapsed && "Tutup sidebar"}
        </button>
      </div>
    </>
  );
}

export function Sidebar({
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();

  return (
    <>
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border-pink bg-white/90 backdrop-blur-xl transition-[width] duration-300 lg:flex",
          collapsed ? "w-[76px]" : "w-[264px]",
        )}
      >
        <SidebarContent
          collapsed={collapsed}
          pathname={pathname}
          onToggleCollapse={onToggleCollapse}
        />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/25 backdrop-blur-[2px]" onClick={onCloseMobile} aria-hidden />
          <aside className="animate-fade-up absolute inset-y-0 left-0 flex w-[280px] flex-col border-r border-border-pink bg-white">
            <button
              type="button"
              onClick={onCloseMobile}
              className="absolute right-3 top-4 rounded-lg p-2 text-muted hover:bg-blush"
              aria-label="Tutup menu"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent
              collapsed={false}
              pathname={pathname}
              onToggleCollapse={onToggleCollapse}
            />
          </aside>
        </div>
      )}
    </>
  );
}
