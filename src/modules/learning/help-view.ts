/** Estado de "Pedir ajuda" (`?ajuda=`): o código de um amigo aberto só para leitura. */
export interface HelpView {
  senderName: string;
  messageId: string;
  slug: string;
  /** Rascunho do aluno antes de abrir o código do amigo. */
  ownCode: string;
}

/** A visão de ajuda só vale na lição em que foi aberta; trocar de `?slug=` a descarta. */
export function activeHelpView(view: HelpView | null, slug: string): HelpView | null {
  return view && view.slug === slug ? view : null;
}

export function helpAppliedKey(slug: string, messageId: string): string {
  return `${slug}:${messageId}`;
}

/** Ao voltar da ajuda: o rascunho que o aluno tinha antes, ou o código salvo. */
export function restoreOwnCode(savedDraft: string | null, fallback: string): string {
  return savedDraft ?? fallback;
}

interface TimelineLike {
  recordChange: (code: string) => void;
  recordPaste: (chars: number) => void;
  recordRun: (result: { passed: boolean; passedCount: number; totalCount: number }, code: string) => void;
}

/** Em visão de ajuda o código é do amigo: nada dele vira tentativa do aluno. */
export function guardTimeline<T extends TimelineLike>(timeline: T, blocked: boolean): T {
  if (!blocked) return timeline;
  return {
    ...timeline,
    recordChange: () => undefined,
    recordPaste: () => undefined,
    recordRun: () => undefined,
  };
}
