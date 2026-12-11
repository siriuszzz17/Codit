import {
  createSandboxProject,
  recordSandboxProjectVersion,
} from "@/modules/sandbox/sandbox-project-service";
import { linkGuidedProject } from "@/modules/sandbox/guided-progress";
import type { GuidedProject } from "@/modules/sandbox/guided-projects";

/** Cria o projeto do usuário a partir do modelo e registra o vínculo local do progresso. */
export async function startGuidedProject(userId: string, template: GuidedProject) {
  const created = await createSandboxProject(userId, {
    title: template.title,
    description: template.description,
    primaryLanguage: template.sandboxLanguage,
    visibility: "private",
    sourceCode: template.starterFiles[template.entryFile] ?? "",
    files: { ...template.starterFiles },
    entryFile: template.entryFile,
    tags: ["projeto-guiado"],
  });
  linkGuidedProject(userId, created.id, template.id);
  void recordSandboxProjectVersion(userId, created, "Versão inicial").catch(() => {});
  return created;
}
