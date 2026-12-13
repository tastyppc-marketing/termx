/**
 * `uiState.minimizedPanes`: the panes left minimized, so a restart brings
 * them back minimized (Michael: the taskbar should be "a little bit more
 * robust"). Sessions outlive the window, so their host ids are stable keys.
 */

import { describe, expect, it } from "vitest";
import {
  DEFAULT_UI_STATE,
  parseUiState,
  serializeUiState,
  setMinimizedPanes,
  type UiStateV1,
} from "../uiState";

describe("uiState.minimizedPanes", () => {
  it("stays absent by default and after a round-trip", () => {
    const parsed = parseUiState(serializeUiState(DEFAULT_UI_STATE));

    expect(parsed).toEqual(DEFAULT_UI_STATE);
    expect("minimizedPanes" in parsed).toBe(false);
  });

  it("round-trips across a restart without disturbing other state", () => {
    const state: UiStateV1 = {
      ...DEFAULT_UI_STATE,
      recentFolders: ["C:\\Dev"],
      minimizedPanes: [4, 9],
    };

    expect(parseUiState(serializeUiState(state))).toEqual(state);
  });

  it("drops junk ids and keeps each id once, sorted", () => {
    const parsed = parseUiState(
      JSON.stringify({ minimizedPanes: [9, "3", 4, -1, 4.5, 9, null] }),
    );

    expect(parsed.minimizedPanes).toEqual([4, 9]);
  });

  it("treats a non-list as nothing minimized", () => {
    expect(parseUiState(JSON.stringify({ minimizedPanes: 4 })).minimizedPanes).toBeUndefined();
  });

  it("returns the same state when the set is unchanged, in any order", () => {
    const state = setMinimizedPanes(DEFAULT_UI_STATE, [9, 4]);

    expect(state.minimizedPanes).toEqual([4, 9]);
    expect(setMinimizedPanes(state, [4, 9, 9])).toBe(state);
  });

  it("drops the field once nothing is minimized", () => {
    const state = setMinimizedPanes(DEFAULT_UI_STATE, [4]);
    const cleared = setMinimizedPanes(state, []);

    expect("minimizedPanes" in cleared).toBe(false);
    expect(setMinimizedPanes(DEFAULT_UI_STATE, [])).toBe(DEFAULT_UI_STATE);
  });
});
