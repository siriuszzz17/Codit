"use client";

import { useState } from "react";
import {
  rowsFromJson,
  rowsToJson,
  type AdminLessonRow,
} from "@/modules/admin/admin-lesson-schemas";

export interface RowsEditorColumn {
  key: string;
  label: string;
  placeholder?: string;
  /** Valor JSON (ex.: `expected`): editado como texto, salvo como JSON. */
  json?: boolean;
  /** Valor numérico (ex.: `level` das dicas). */
  number?: boolean;
  /** Campo de várias linhas. */
  multiline?: boolean;
}

interface AdminLessonRowsEditorProps {
  title: string;
  description: string;
  value: string;
  columns: readonly RowsEditorColumn[];
  addLabel: string;
  maxRows: number;
  newRow: (index: number) => AdminLessonRow;
  onChange: (next: string) => void;
}

const FIELD_CLASS =
  "w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none";

/**
 * Editor visual de listas JSON da lição (casos de teste, dicas, asserções).
 * Cai para o modo texto quando o JSON atual não é uma lista de objetos.
 */
export function AdminLessonRowsEditor({
  title,
  description,
  value,
  columns,
  addLabel,
  maxRows,
  newRow,
  onChange,
}: AdminLessonRowsEditorProps) {
  const keys = columns.map((column) => column.key);
  const jsonKeys = columns.filter((c) => c.json).map((c) => c.key);
  const numberKeys = columns.filter((c) => c.number).map((c) => c.key);
  const rows = rowsFromJson(value, keys, jsonKeys);
  const [rawMode, setRawMode] = useState(false);
  const showRaw = rawMode || rows === null;

  function commit(nextRows: AdminLessonRow[]) {
    onChange(rowsToJson(nextRows, jsonKeys, numberKeys));
  }

  function updateCell(rowIndex: number, key: string, cell: string) {
    if (!rows) return;
    commit(
      rows.map((row, index) =>
        index === rowIndex ? { ...row, [key]: cell } : row,
      ),
    );
  }

  return (
    <fieldset className="space-y-2 rounded-md border border-[var(--border-subtle)] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <legend className="text-xs font-semibold text-[var(--text-primary)]">
            {title}
          </legend>
          <p className="text-[11px] text-[var(--text-muted)]">{description}</p>
        </div>
        <button
          type="button"
          disabled={rows === null}
          onClick={() => setRawMode((current) => !current)}
          className="min-h-8 rounded-md border border-[var(--border-subtle)] px-2.5 font-mono text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] disabled:opacity-50"
        >
          {showRaw ? "Editor visual" : "Editar JSON"}
        </button>
      </div>

      {showRaw ? (
        <>
          {rows === null ? (
            <p role="alert" className="text-[11px] text-[var(--status-error)]">
              O JSON não é uma lista válida. Corrija para voltar ao editor
              visual.
            </p>
          ) : null}
          <textarea
            aria-label={`${title} em JSON`}
            className={FIELD_CLASS}
            rows={6}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </>
      ) : (
        <>
          {rows.length === 0 ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              Nenhum item ainda.
            </p>
          ) : (
            <ol className="space-y-2">
              {rows.map((row, rowIndex) => (
                <li
                  key={rowIndex}
                  className="space-y-1.5 rounded-md bg-[var(--bg-elevated)] p-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      Item {rowIndex + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commit(rows.filter((_, index) => index !== rowIndex))
                      }
                      className="text-[11px] text-[var(--text-muted)] hover:text-[var(--status-error)] hover:underline"
                    >
                      Remover
                    </button>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {columns.map((column) => {
                      const id = `${title}-${rowIndex}-${column.key}`;
                      return (
                        <label
                          key={column.key}
                          htmlFor={id}
                          className={`space-y-0.5 text-[11px] text-[var(--text-secondary)] ${
                            column.multiline ? "sm:col-span-2" : ""
                          }`}
                        >
                          {column.label}
                          {column.multiline ? (
                            <textarea
                              id={id}
                              rows={2}
                              className={FIELD_CLASS}
                              placeholder={column.placeholder}
                              value={row[column.key] ?? ""}
                              onChange={(event) =>
                                updateCell(
                                  rowIndex,
                                  column.key,
                                  event.target.value,
                                )
                              }
                            />
                          ) : (
                            <input
                              id={id}
                              className={FIELD_CLASS}
                              placeholder={column.placeholder}
                              inputMode={column.number ? "numeric" : undefined}
                              value={row[column.key] ?? ""}
                              onChange={(event) =>
                                updateCell(
                                  rowIndex,
                                  column.key,
                                  event.target.value,
                                )
                              }
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ol>
          )}
          <button
            type="button"
            disabled={rows.length >= maxRows}
            onClick={() => commit([...rows, newRow(rows.length)])}
            className="min-h-8 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50"
          >
            {addLabel}
          </button>
        </>
      )}
    </fieldset>
  );
}
