"use client";

import type { FormEvent } from "react";
import type { ChatMessageItem } from "@/modules/messaging/messaging-service";
import { formatInboxTimestamp } from "@/components/messaging/workspace/messages-formatters";

interface ConversationSearchBarProps {
  searchQuery: string;
  searchingMessages: boolean;
  searchResults: ChatMessageItem[];
  onSearchQueryChange: (value: string) => void;
  onSubmitSearch: (event: FormEvent<HTMLFormElement>) => void;
}

export function ConversationSearchBar({
  searchQuery,
  searchingMessages,
  searchResults,
  onSearchQueryChange,
  onSubmitSearch,
}: ConversationSearchBarProps) {
  return (
    <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 px-3 py-2 sm:px-4">
      <form onSubmit={onSubmitSearch} className="flex items-center gap-2">
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => onSearchQueryChange(event.target.value)}
          placeholder="Buscar texto nesta conversa..."
          aria-label="Buscar texto nesta conversa"
          className="min-h-9 flex-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none sm:text-sm"
        />
        <button
          type="submit"
          disabled={searchingMessages || !searchQuery.trim()}
          className="inline-flex min-h-9 items-center justify-center rounded-full bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
        >
          {searchingMessages ? "Buscando..." : "Buscar"}
        </button>
      </form>
      {searchResults.length > 0 ? (
        <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
          {searchResults.map(({ message: hit, sender: hitSender }) => (
            <li
              key={hit.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">
                  {hitSender?.full_name ?? "Participante"}
                </span>
                <span>{formatInboxTimestamp(hit.created_at)}</span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-[var(--text-primary)]">
                {hit.content}
              </p>
            </li>
          ))}
        </ul>
      ) : searchQuery.trim() && !searchingMessages ? (
        <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">
          Nenhuma mensagem encontrada para &ldquo;{searchQuery.trim()}&rdquo;.
        </p>
      ) : null}
    </div>
  );
}
