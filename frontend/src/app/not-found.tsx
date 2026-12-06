import Link from "next/link";
import { SearchX } from "lucide-react";
import { buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="flex max-w-md flex-col items-center gap-4 p-10 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blush text-primary">
          <SearchX className="h-7 w-7" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-ink">Halaman tidak ditemukan</h1>
          <p className="mt-2 text-sm text-muted">
            Halaman yang Anda cari tidak tersedia atau sudah dipindahkan.
          </p>
        </div>
        <Link href="/projects" className={buttonClassName({ size: "sm" })}>
          Kembali ke Projects
        </Link>
      </Card>
    </div>
  );
}
