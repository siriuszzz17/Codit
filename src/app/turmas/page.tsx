import type { Metadata } from "next";
import { ClassroomsWorkspace } from "@/components/classroom/classrooms-workspace";

export const metadata: Metadata = {
  title: "Turmas Codit",
  description:
    "Crie turmas, atribua trilhas e acompanhe o progresso dos alunos no Codit.",
};

export default function TurmasPage() {
  return <ClassroomsWorkspace />;
}
