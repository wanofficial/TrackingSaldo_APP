import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./button";

export function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;

  const pages: number[] = [];
  const windowSize = 5;
  const start = Math.max(1, Math.min(page - 2, Math.max(1, totalPages - windowSize + 1)));
  const end = Math.min(totalPages, start + windowSize - 1);
  for (let index = start; index <= end; index += 1) pages.push(index);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <p className="text-xs text-muted">
        Halaman <span className="font-semibold text-ink">{page}</span> dari {totalPages}
      </p>
      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        {pages.map((value) => (
          <Button
            key={value}
            variant={value === page ? "primary" : "ghost"}
            size="sm"
            onClick={() => onPageChange(value)}
            className="min-w-8"
          >
            {value}
          </Button>
        ))}
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Halaman berikutnya"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
