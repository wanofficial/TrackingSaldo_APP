import type { Metadata } from "next";
import { ProjectForm } from "@/components/projects/ProjectForm";

export const metadata: Metadata = { title: "Tambah Proyek" };

export default async function NewProjectPage({
  searchParams,
}: {
  searchParams: Promise<{ saldoId?: string | string[] }>;
}) {
  const { saldoId } = await searchParams;
  return <ProjectForm defaultSaldoId={typeof saldoId === "string" ? saldoId : undefined} />;
}
