/**
 * Minimized panes outside the tab: the window's taskbar lists them (so the
 * layout reports them up and can drop its own shelf), and a restart brings
 * them back minimized (so the layout can start with some already put away).
 */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SplitNode } from "../../state/layout";
import type { PaneHostClient } from "../../terminal/TerminalPane";
import type { PaneSessionState } from "../../workspace/WorkspaceController";
import { SplitLayout, type SplitLayoutActions } from "../SplitLayout";

vi.mock("../../terminal/TerminalPane", () => ({
  TerminalPane: ({ sessionId }: { sessionId: number }) => (
    <div className="terminal-pane">
      <textarea className="xterm-helper-textarea" aria-label={`Terminal ${sessionId}`} />
    </div>
  ),
}));

const TREE: SplitNode = {
  kind: "split", dir: "row", sizes: [0.5, 0.5],
  children: [{ kind: "pane", sessionId: 1 }, { kind: "pane", sessionId: 2 }],
};
const LIVE: Record<number, PaneSessionState> = {
  1: { status: "live", exitCode: null },
  2: { status: "live", exitCode: null },
};

let container: HTMLDivElement;
let root: Root;
let actions: SplitLayoutActions;
let setFocus: (id: number) => void = () => {};
const reported = vi.fn();
const focusMoves = vi.fn();

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
    .IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  actions = {
    splitPane: vi.fn(), closePane: vi.fn(), dismissPane: vi.fn(),
    restartPane: vi.fn(), resizePane: vi.fn(),
  };
  reported.mockClear();
  focusMoves.mockClear();
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

function Harness({ initial, shelf }: { initial?: readonly number[]; shelf?: boolean }) {
  const [focused, setFocused] = useState(1);
  setFocus = setFocused;
  return (
    <SplitLayout
      tabId="tab-1" root={TREE} client={{} as PaneHostClient} paneStates={LIVE}
      focusedSessionId={focused}
      onFocusPane={(id) => { focusMoves(id); setFocused(id); }}
      dismissingSessionIds={new Set()} actions={actions}
      paneTitles={{ 1: "API", 2: "Web" }}
      initialMinimized={initial}
      onMinimizedChange={reported}
      minimizedShelf={shelf}
    />
  );
}

async function render(props: { initial?: readonly number[]; shelf?: boolean } = {}) {
  await act(async () => root.render(<Harness {...props} />));
}

const pane = (id: number) => container.querySelector<HTMLElement>(`[data-testid='split-pane-${id}']`)!;
const chips = () => container.querySelectorAll("[data-testid^='restore-pane-']");

describe("SplitLayout minimized panes, seen from outside the tab", () => {
  it("reports each change in layout order", async () => {
    await render();
    expect(reported).toHaveBeenLastCalledWith([]);

    await act(async () => pane(1).querySelector<HTMLButtonElement>("button[aria-label='Minimize pane']")!.click());
    expect(reported).toHaveBeenLastCalledWith([1]);

    await act(async () => container.querySelector<HTMLButtonElement>("[data-testid='restore-pane-1']")!.click());
    expect(reported).toHaveBeenLastCalledWith([]);
  });

  it("starts with last run's panes minimized and moves focus off them", async () => {
    // 99 belongs to another tab: every tab is handed the same window-wide list.
    await render({ initial: [1, 99] });

    expect(pane(1).style.visibility).toBe("hidden");
    expect(pane(1).hasAttribute("inert")).toBe(true);
    expect(pane(2).style.width).toBe("100%");
    expect(focusMoves).toHaveBeenCalledWith(2);
    expect(reported).toHaveBeenLastCalledWith([1]);
  });

  it("drops its own shelf when the window's taskbar lists the panes", async () => {
    await render({ initial: [1], shelf: false });

    expect(chips()).toHaveLength(0);
    expect(container.querySelector(".split-minimized-shelf")).toBeNull();
  });

  it("restores a pane the taskbar asks for by focusing it", async () => {
    await render({ initial: [1], shelf: false });

    await act(async () => setFocus(1));

    expect(pane(1).style.visibility).not.toBe("hidden");
    expect(pane(1).hasAttribute("inert")).toBe(false);
    expect(reported).toHaveBeenLastCalledWith([]);
  });
});
