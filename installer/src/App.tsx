import { useCallback, useEffect, useState } from "react";
import {
  OctopyMascotStage,
  type WizardStep,
} from "./components/OctopyMascotStage";
import { Titlebar } from "./components/Titlebar";
import {
  checkDependencies,
  finishInstallation,
  getDefaultInstallDir,
  onInstallLog,
  onInstallProgress,
  runInstallation,
  selectInstallDir,
} from "./lib/tauri-installer-client";
import {
  buildInitialSelection,
  getSelectedDependencyIds,
} from "./lib/wizard-logic";
import { ComponentsStep } from "./steps/ComponentsStep";
import { FinishStep } from "./steps/FinishStep";
import { ProgressStep } from "./steps/ProgressStep";
import { TermsStep } from "./steps/TermsStep";
import type {
  DependencyId,
  DependencyStatus,
  InstallEventPayload,
} from "./types/installer";

const INSTALLER_VERSION = "0.1.20";

export function App() {
  const [step, setStep] = useState<WizardStep>(1);
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [dependencies, setDependencies] = useState<DependencyStatus[]>([]);
  const [loadingDeps, setLoadingDeps] = useState(true);
  const [selection, setSelection] = useState<Record<DependencyId, boolean>>({
    python: false,
    git: false,
    vscode: false,
  });
  const [installDir, setInstallDir] = useState("");

  const [isInstalling, setIsInstalling] = useState(false);
  const [percent, setPercent] = useState(0);
  const [currentStepLabel, setCurrentStepLabel] = useState("Preparando");
  const [logs, setLogs] = useState<InstallEventPayload[]>([]);
  const [installError, setInstallError] = useState<string | null>(null);

  const [launchCodit, setLaunchCodit] = useState(true);
  const [createShortcut, setCreateShortcut] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);

  const loadEnvironment = useCallback(async () => {
    setLoadingDeps(true);
    try {
      const [deps, defaultDir] = await Promise.all([
        checkDependencies(),
        getDefaultInstallDir(),
      ]);
      setDependencies(deps);
      setSelection(buildInitialSelection(deps));
      setInstallDir((prev) => (prev.trim().length > 0 ? prev : defaultDir));
    } finally {
      setLoadingDeps(false);
    }
  }, []);

  useEffect(() => {
    void loadEnvironment();
  }, [loadEnvironment]);

  useEffect(() => {
    let unlistenLog: (() => void) | null = null;
    let unlistenProgress: (() => void) | null = null;

    void (async () => {
      unlistenLog = await onInstallLog((payload) => {
        setLogs((prev) => [...prev, payload]);
      });
      unlistenProgress = await onInstallProgress((payload) => {
        setPercent((prev) => Math.max(prev, payload.percent));
        setCurrentStepLabel(payload.step);
      });
    })();

    return () => {
      unlistenLog?.();
      unlistenProgress?.();
    };
  }, []);

  const handleToggleDependency = (id: DependencyId) => {
    setSelection((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleBrowseDir = async () => {
    const picked = await selectInstallDir(installDir);
    if (picked) {
      setInstallDir(picked);
    }
  };

  const startInstallation = async () => {
    setStep(3);
    setIsInstalling(true);
    setInstallError(null);
    setPercent(2);
    setCurrentStepLabel("Codit");
    setLogs([
      {
        step: "Codit",
        percent: 2,
        level: "INFO",
        message: "Iniciando processo de instalação silenciosa...",
      },
    ]);

    try {
      await runInstallation({
        install_dir: installDir,
        selected_dependencies: getSelectedDependencyIds(selection),
      });
      setPercent(100);
      setIsInstalling(false);
      setStep(4);
    } catch (error) {
      setIsInstalling(false);
      setInstallError(
        typeof error === "string"
          ? error
          : error instanceof Error
            ? error.message
            : "Erro inesperado durante a instalação.",
      );
    }
  };

  const handleFinish = async () => {
    setFinishing(true);
    setFinishError(null);
    try {
      await finishInstallation({
        install_dir: installDir,
        create_desktop_shortcut: createShortcut,
        launch_codit: launchCodit,
      });
    } catch (error) {
      setFinishing(false);
      setFinishError(
        typeof error === "string"
          ? error
          : error instanceof Error
            ? error.message
            : "Não foi possível finalizar a instalação.",
      );
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col bg-[#14121D] text-[#F4F3FA]">
      <Titlebar version={INSTALLER_VERSION} disableClose={isInstalling} />

      <main className="flex flex-1 p-4">
        <div className="flex flex-1 flex-col rounded-xl border border-[#342D52] bg-[#181426] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.45)]">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-pixel-mono text-[11px] tracking-[0.08em] text-[#8E84B2]">
              ETAPA {step} DE 4
            </span>
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {([1, 2, 3, 4] as const).map((idx) => (
                <span
                  key={idx}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === step
                      ? "w-6 bg-[#4DEEEA]"
                      : idx < step
                        ? "w-2.5 bg-[#8A38F6]"
                        : "w-2.5 bg-[#31294E]"
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="grid flex-1 grid-cols-[225px_1fr] gap-5">
            <OctopyMascotStage step={step} />

            <div className="min-w-0">
              {step === 1 ? (
                <TermsStep
                  accepted={termsAccepted}
                  onAcceptedChange={setTermsAccepted}
                  onNext={() => setStep(2)}
                />
              ) : null}

              {step === 2 ? (
                <ComponentsStep
                  dependencies={dependencies}
                  loading={loadingDeps}
                  selection={selection}
                  installDir={installDir}
                  onToggleDependency={handleToggleDependency}
                  onBrowseDir={() => void handleBrowseDir()}
                  onRefresh={() => void loadEnvironment()}
                  onBack={() => setStep(1)}
                  onInstall={() => void startInstallation()}
                />
              ) : null}

              {step === 3 ? (
                <ProgressStep
                  percent={percent}
                  currentStep={currentStepLabel}
                  logs={logs}
                  errorMessage={installError}
                  isInstalling={isInstalling}
                  onRetry={() => void startInstallation()}
                  onBack={() => setStep(2)}
                />
              ) : null}

              {step === 4 ? (
                <FinishStep
                  installDir={installDir}
                  launchCodit={launchCodit}
                  createShortcut={createShortcut}
                  finishing={finishing}
                  errorMessage={finishError}
                  onLaunchCoditChange={setLaunchCodit}
                  onCreateShortcutChange={setCreateShortcut}
                  onFinish={() => void handleFinish()}
                />
              ) : null}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
