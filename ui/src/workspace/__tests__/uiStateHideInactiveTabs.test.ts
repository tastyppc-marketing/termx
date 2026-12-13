/**
 * `uiState.hideInactiveTabs`: the side rail's "Hide inactive" choice, which
 * has to survive a restart — the rail is full of exited tabs precisely after
 * a restart, so a choice forgotten on reboot would be useless.
 *
 * Only `true` is ever stored. Showing everything is both the default and the
 * state of a machine that has never pressed the button, so it round-trips as
 * an absent field rather than a stored `false`.
 */

import { describe, expect, it } from "vitest";
import {
  applyTrayConfigure,
  DEFAULT_UI_STATE,
  parseUiState,
  serializeUiState,
  setHideInactiveTabs,
  setHostsCollapsed,
  setMinimizedPanes,
  type UiStateV1,
} from "../uiState";

describe("uiState.hideInactiveTabs", () => {
  it("stays absent by default and after a round-trip", () => {
    expect(DEFAULT_UI_STATE.hideInactiveTabs).toBeUndefined();

    const parsed = parseUiState(serializeUiState(DEFAULT_UI_STATE));

    expect(parsed).toEqual(DEFAULT_UI_STATE);
    expect("hideInactiveTabs" in parsed).toBe(false);
  });

  it("round-trips across a restart without disturbing other state", () => {
    const state: UiStateV1 = {
      ...DEFAULT_UI_STATE,
      recentFolders: ["C:\\Dev"],
      hostsCollapsed: true,
      hideInactiveTabs: true,
    };

    const parsed = parseUiState(serializeUiState(state));

    expect(parsed).toEqual(state);
    expect(parsed.hideInactiveTabs).toBe(true);
    expect(parsed.hostsCollapsed).toBe(true);
    expect(parsed.recentFolders).toEqual(["C:\\Dev"]);
  });

  it("drops anything but a literal true, per field", () => {
    const malformed = [false, null, "true", 1, [], {}];

    for (const hideInactiveTabs of malformed) {
      const parsed = parseUiState(
        JSON.stringify({
          recentFolders: ["C:\\Dev"],
          trayChips: { "viewer-header": ["viewer-close"] },
          hideInactiveTabs,
        }),
      );

      expect(parsed.hideInactiveTabs).toBeUndefined();
      expect(parsed.recentFolders).toEqual(["C:\\Dev"]);
      expect(parsed.trayChips).toEqual({ "viewer-header": ["viewer-close"] });
    }
  });

  it("toggles, and no-ops by reference when the button reports what is stored", () => {
    const hidden = setHideInactiveTabs(DEFAULT_UI_STATE, true);

    expect(hidden).not.toBe(DEFAULT_UI_STATE);
    expect(hidden.hideInactiveTabs).toBe(true);
    expect(setHideInactiveTabs(hidden, true)).toBe(hidden);
    expect(setHideInactiveTabs(DEFAULT_UI_STATE, false)).toBe(DEFAULT_UI_STATE);
  });

  it("clears the field on show so the default state round-trips, keeping unrelated fields", () => {
    const hidden = setHideInactiveTabs(
      setMinimizedPanes(
        setHostsCollapsed(
          applyTrayConfigure(DEFAULT_UI_STATE, "viewer-header", ["viewer-close"]),
          true,
        ),
        [7],
      ),
      true,
    );
    expect(hidden.hideInactiveTabs).toBe(true);

    const shown = setHideInactiveTabs(hidden, false);

    expect("hideInactiveTabs" in shown).toBe(false);
    expect(shown.hideInactiveTabs).toBeUndefined();
    expect(shown.trayChips).toEqual({ "viewer-header": ["viewer-close"] });
    expect(shown.hostsCollapsed).toBe(true);
    expect(shown.minimizedPanes).toEqual([7]);
    expect("hideInactiveTabs" in parseUiState(serializeUiState(shown))).toBe(false);
  });
});
