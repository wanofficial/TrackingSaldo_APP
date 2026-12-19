import type { Metadata } from "next";
import { ProjectsView } from "@/components/projects/ProjectsView";

export const metadata: Metadata = { title: "Projects" };

// AuthProvider blocks this segment until the session check resolves.
export const instant = false;

export default function ProjectsPage() {
  return <ProjectsView />;
}
