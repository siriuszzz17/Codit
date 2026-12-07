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

const STORAGE_KEY = "codit:call-bar-position";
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

function readStoredPosition(): Position | null {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "null",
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
export function DraggableCallPanel({ children }: { children: ReactNode }) {
  const panelRef = useRef<HTMLElement | null>(null);
  const grabRef = useRef<Position | null>(null);
  const [position, setPosition] = useState<Position | null>(readStoredPosition);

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
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clamped));
    } catch {
      // Sem armazenamento, a posição vale só até recarregar.
    }
  }, []);

  // Posição salva em uma janela maior não pode deixar o painel fora da tela.
  useEffect(() => {
    const keepVisible = () => {
      const stored = readStoredPosition();
      if (stored) {
        moveTo(stored);
      }
    };
    keepVisible();
    window.addEventListener("resize", keepVisible);
    return () => window.removeEventListener("resize", keepVisible);
  }, [moveTo]);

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
      aria-label="Chamada em andamento. Arraste ou use as setas para mover."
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
      className="fixed bottom-[calc(4.75rem+var(--codit-safe-bottom))] right-3 left-3 z-40 mx-auto w-fit max-w-[calc(100vw-1.5rem)] cursor-grab touch-none select-none rounded-2xl active:cursor-grabbing md:bottom-4 md:left-auto md:right-4"
    >
      {children}
    </aside>
  );
}
