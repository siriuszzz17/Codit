"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

const DEFAULT_STORAGE_KEY = "codit:call-bar-position";
const DEFAULT_CLASS =
  "fixed bottom-[calc(4.75rem+var(--codit-safe-bottom))] right-3 left-3 z-40 mx-auto w-fit max-w-[calc(100vw-1.5rem)] md:bottom-4 md:left-auto md:right-4";
const EDGE = 8;
const KEY_STEP = 24;

interface Position {
  x: number;
  y: number;
}

export function clampPanelPosition(
  position: Position,
  panel: { width: number; height: number },
  viewport: { width: number; height: number },
): Position {
  const clamp = (value: number, max: number) =>
    Math.min(Math.max(EDGE, max), Math.max(EDGE, value));
  return {
    x: clamp(position.x, viewport.width - panel.width - EDGE),
    y: clamp(position.y, viewport.height - panel.height - EDGE),
  };
}

function readStoredPosition(storageKey: string): Position | null {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(storageKey) ?? "null",
    );
    const { x, y } = (parsed ?? {}) as Partial<Position>;
    return Number.isFinite(x) && Number.isFinite(y)
      ? { x: x as number, y: y as number }
      : null;
  } catch {
    return null;
  }
}

/** Painel flutuante da chamada que o usuário arrasta (ou move pelas setas). */
export function DraggableCallPanel({
  children,
  storageKey = DEFAULT_STORAGE_KEY,
  className = DEFAULT_CLASS,
  label = "Chamada em andamento. Arraste ou use as setas para mover.",
}: {
  children: ReactNode;
  storageKey?: string;
  className?: string;
  label?: string;
}) {
  const panelRef = useRef<HTMLElement | null>(null);
  const grabRef = useRef<Position | null>(null);
  const [position, setPosition] = useState<Position | null>(() =>
    readStoredPosition(storageKey),
  );

  const moveTo = useCallback((next: Position) => {
    const panel = panelRef.current;
    if (!panel) {
      return;
    }
    const clamped = clampPanelPosition(
      next,
      { width: panel.offsetWidth, height: panel.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    setPosition(clamped);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(clamped));
    } catch {
      // Sem armazenamento, a posição vale só até recarregar.
    }
  }, [storageKey]);

  // Posição salva em uma janela maior não pode deixar o painel fora da tela.
  useEffect(() => {
    const keepVisible = () => {
      const stored = readStoredPosition(storageKey);
      if (stored) {
        moveTo(stored);
      }
    };
    keepVisible();
    window.addEventListener("resize", keepVisible);
    return () => window.removeEventListener("resize", keepVisible);
  }, [moveTo, storageKey]);

  function handlePointerDown(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || (event.target as Element).closest("button, a")) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    grabRef.current = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    const grab = grabRef.current;
    if (grab) {
      moveTo({ x: event.clientX - grab.x, y: event.clientY - grab.y });
    }
  }

  function handlePointerEnd() {
    grabRef.current = null;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.target !== event.currentTarget) {
      return;
    }
    const delta: Record<string, Position> = {
      ArrowLeft: { x: -KEY_STEP, y: 0 },
      ArrowRight: { x: KEY_STEP, y: 0 },
      ArrowUp: { x: 0, y: -KEY_STEP },
      ArrowDown: { x: 0, y: KEY_STEP },
    };
    const step = delta[event.key];
    if (!step) {
      return;
    }
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    moveTo({ x: rect.left + step.x, y: rect.top + step.y });
  }

  return (
    <aside
      ref={panelRef}
      aria-label={label}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onKeyDown={handleKeyDown}
      style={
        position
          ? {
              left: position.x,
              top: position.y,
              right: "auto",
              bottom: "auto",
              margin: 0,
            }
          : undefined
      }
      className={`${className} cursor-grab touch-none select-none rounded-2xl active:cursor-grabbing`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1.5 z-10 h-1 w-10 -translate-x-1/2 rounded-full bg-white/35"
      />
      {children}
    </aside>
  );
}
