import type { Metadata } from "next";
import { ProjectForm } from "@/components/projects/ProjectForm";

export const metadata: Metadata = { title: "Ubah Proyek" };

export default async function EditProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProjectForm id={id} />;
}
