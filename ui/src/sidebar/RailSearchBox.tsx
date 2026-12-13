/**
 * The rail's search box (Michael: "a search bar there, so I could just search
 * by the name of one of the terminals").
 *
 * Presentational on purpose: the Sidebar owns the query, the hits and the
 * cursor, and this only draws the input and turns its keys into intents. The
 * keyboard never leaves the box while the user walks the hits — ↑/↓ move a
 * highlight in the rail, Enter goes there — so typing, stepping and choosing
 * are one uninterrupted motion.
 */

import type { RefObject } from "react";

/**
 * Asks the rail to put the keyboard in its search box. The menubar's "Find
 * terminal" row sends it; the Ctrl+Shift+F handler does the same thing
 * directly. One event so a second doorway never becomes a second
 * implementation.
 */
export const RAIL_SEARCH_EVENT = "termx:focus-rail-search";

/** Printed in the empty box, so the binding is learned where it is used. */
export const RAIL_SEARCH_SHORTCUT = "Ctrl+Shift+F";

export interface RailSearchBoxProps {
  query: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onQueryChange(query: string): void;
  /** ↓ is +1, ↑ is -1; the Sidebar wraps. */
  onMove(step: 1 | -1): void;
  onSubmit(): void;
  /** The Sidebar decides: clear a query, or hand the keyboard back. */
  onEscape(): void;
}

export function RailSearchBox({
  query,
  inputRef,
  onQueryChange,
  onMove,
  onSubmit,
  onEscape,
}: RailSearchBoxProps) {
  return (
    <div className="rail-search" role="search">
      <span className="rail-search__icon" aria-hidden="true">⌕</span>
      <input
        ref={inputRef}
        // Not type="search": Chromium's own Esc-to-clear and clear button
        // would fight the two-step Esc the rail promises.
        type="text"
        role="searchbox"
        className="rail-search__input"
        data-testid="rail-search-input"
        aria-label="Search terminals"
        placeholder="Search terminals"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          // An IME still composing owns its Enter and arrows.
          if (event.nativeEvent.isComposing) {
            return;
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            onMove(event.key === "ArrowDown" ? 1 : -1);
          } else if (event.key === "Enter") {
            event.preventDefault();
            onSubmit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onEscape();
          }
        }}
      />
      {query ? (
        <button
          type="button"
          className="rail-search__clear"
          aria-label="Clear search"
          onClick={() => {
            onQueryChange("");
            inputRef.current?.focus();
          }}
        >
          ×
        </button>
      ) : (
        <kbd className="rail-search__hint" aria-hidden="true">{RAIL_SEARCH_SHORTCUT}</kbd>
      )}
    </div>
  );
}
