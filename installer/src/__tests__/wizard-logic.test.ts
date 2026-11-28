import { describe, expect, it } from "vitest";
import {
  buildInitialSelection,
  formatDependencyBadge,
  getSelectedDependencyIds,
} from "../lib/wizard-logic";
import type { DependencyStatus } from "../types/installer";

describe("wizard-logic", () => {
  it("pre-checks only missing dependencies based on default_checked", () => {
    const deps: DependencyStatus[] = [
      {
        id: "python",
        name: "Python 3.11",
        installed: true,
        version: "3.11.9",
        default_checked: false,
      },
      {
        id: "git",
        name: "Git",
        installed: false,
        version: null,
        default_checked: true,
      },
      {
        id: "vscode",
        name: "Visual Studio Code",
        installed: true,
        version: "1.96.2",
        default_checked: false,
      },
    ];

    const selection = buildInitialSelection(deps);
    expect(selection).toEqual({ python: false, git: true, vscode: false });
    expect(getSelectedDependencyIds(selection)).toEqual(["git"]);
  });

  it("formats installed and missing badges accurately", () => {
    expect(
      formatDependencyBadge({
        id: "python",
        name: "Python 3.11",
        installed: true,
        version: "3.11.9",
        default_checked: false,
      }),
    ).toEqual({ label: "[Já Instalado - v3.11]", tone: "installed" });

    expect(
      formatDependencyBadge({
        id: "git",
        name: "Git",
        installed: false,
        version: null,
        default_checked: true,
      }),
    ).toEqual({ label: "[Não Detectado]", tone: "missing" });
  });
});
