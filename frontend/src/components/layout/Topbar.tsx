"use client";

import { format } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import { Bell, ChevronRight, LogOut, Menu, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { routeTitles } from "@/constants/navigation";

export function Topbar({ onOpenMobile }: { onOpenMobile: () => void }) {
  const pathname = usePathname();
  const { admin, logout } = useAuth();
  const [today, setToday] = useState("");

  useEffect(() => {
    setToday(format(new Date(), "EEEE, dd MMMM yyyy", { locale: idLocale }));
  }, []);

  const projectRoute = pathname.match(/^\/projects\/([^/]+)(\/(catalogs|edit))?/);
  const dynamicMatch =
    projectRoute && projectRoute[1] !== "new"
      ? {
          title: projectRoute[3] === "catalogs"
            ? "Katalog Proyek"
            : projectRoute[3] === "edit"
              ? "Ubah Proyek"
              : "Detail Proyek",
          section: "Financial Management",
        }
      : null;
  const match =
    dynamicMatch ??
    Object.entries(routeTitles)
      .filter(([route]) => pathname === route || pathname.startsWith(`${route}/`))
      .sort((a, b) => b[0].length - a[0].length)[0]?.[1] ?? {
      title: "TrackingSaldo",
      section: "Overview",
    };

  return (
    <header className="sticky top-0 z-20 border-b border-border-pink bg-white/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onOpenMobile}
          className="rounded-xl p-2 text-muted transition hover:bg-blush hover:text-primary-deep lg:hidden"
          aria-label="Buka menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
            <span>Beranda</span>
            <ChevronRight className="h-3 w-3" />
            <span className="hidden sm:inline">{match.section}</span>
            <ChevronRight className="hidden h-3 w-3 sm:inline" />
            <span className="truncate text-primary-deep">{match.title}</span>
          </div>
          <h2 className="truncate text-base font-bold text-ink">{match.title}</h2>
        </div>

        <div className="hidden items-center gap-4 xl:flex">
          <p className="text-xs capitalize text-muted">{today}</p>
          <button
            type="button"
            className="relative rounded-xl border border-border-pink bg-white p-2 text-muted transition hover:bg-blush hover:text-primary-deep"
            aria-label="Notifikasi"
          >
            <Bell className="h-4 w-4" />
            <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-primary" />
          </button>
        </div>

        <Link
          href="/projects/new"
          className="hidden h-8 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-white shadow-[0_8px_20px_-10px_rgba(217,108,145,0.9)] transition hover:bg-primary-deep sm:inline-flex"
        >
          <Plus className="h-4 w-4" />
          Tambah Proyek
        </Link>

        <div className="flex items-center gap-2 border-l border-border-pink pl-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-soft-pink to-blush text-xs font-bold text-primary-deep">
            {(admin?.email ?? "AD").slice(0, 2).toUpperCase()}
          </div>
          <div className="hidden leading-tight md:block">
            <p className="max-w-[170px] truncate text-xs font-semibold text-ink">
              {admin?.email ?? "Administrator"}
            </p>
            <p className="text-[10px] text-muted">Admin</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Keluar"
            title="Keluar"
            className="rounded-xl p-2 text-muted transition hover:bg-blush hover:text-expense"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
