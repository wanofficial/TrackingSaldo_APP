import type { Metadata } from "next";
import { CatalogsView } from "@/components/catalogs/CatalogsView";

export const metadata: Metadata = { title: "Katalog Proyek" };

export default async function ProjectCatalogsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CatalogsView projectId={id} />;
}
