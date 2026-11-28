import type { ProjectStatus } from "@/types/project";

export const projectStatusLabels: Record<ProjectStatus, string> = {
  ACTIVE: "Aktif",
  COMPLETED: "Selesai",
  ARCHIVED: "Diarsipkan",
};

export const projectStatusStyles: Record<ProjectStatus, string> = {
  ACTIVE: "bg-[#e7f6f0] text-income",
  COMPLETED: "bg-blush text-primary-deep",
  ARCHIVED: "bg-[#f6f1f3] text-muted",
};

export const projectStatusOptions: ProjectStatus[] = ["ACTIVE", "COMPLETED", "ARCHIVED"];
