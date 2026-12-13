/**
 * "Hide inactive" App wiring (hide-inactive design): the rail's button flips
 * `uiState.hideInactiveTabs`, and a stored `true` is honoured on the next boot.
 *
 * Unlike the other App suites the REAL Sidebar is rendered here: the point is
 * that the stored choice actually reaches the rail and takes the row away, and
 * a stand-in would only prove that a prop was passed.
 */

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Layout } from "../state/layout";
import type {
  SidebarTabModel,
  WorkspaceSnapshot,
} from "../workspace/WorkspaceController";
import type { BootstrappedWorkspace } from "../workspace/bootstrapWorkspace";
import { DEFAULT_UI_STATE, UiStateStore } from "../workspace/uiState";
import { fixtureWorkspace } from "./fixtureWorkspace";

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    requestUserAttention: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    onCloseRequested: vi.fn(async () => () => undefined),
  }),
  UserAttentionType: { Critical: 1, Informational: 2 },
}));
vi.mock("../terminal/TerminalPane", () => ({
  TerminalPane: ({ sessionId }: { sessionId: number }) => (
    <div data-session-id={sessionId} data-testid="workspace-terminal" />
  ),
}));

import App from "../App";

function tab(id: string, sessionId: number, status: SidebarTabModel["status"]): SidebarTabModel {
  return {
    id,
    groupId: null,
    title: `Tab ${id}`,
    color: "blue",
    fill: "off",
    primarySessionId: sessionId,
    sessionIds: [sessionId],
    status,
    activity: "idle",
    profile: "powershell",
    cwd: "C:\\work\\project",
  };
}

/** `tab-live` (active, running) and `tab-dead` (exited). */
function snapshot(): WorkspaceSnapshot {
  const tabs = [tab("tab-live", 1, "live"), tab("tab-dead", 2, "dead")];
  const layoutTabs: Layout["tabs"] = {};
  for (const entry of tabs) {
    layoutTabs[entry.id] = {
      id: entry.id,
      title: entry.title,
      color: entry.color,
      fill: entry.fill,
      split: { kind: "pane" as const, sessionId: entry.primarySessionId },
    };
  }
  const layout: Layout = {
    version: 3,
    auxWindows: {},
    windowNames: {},
    groups: {},
    rootItems: tabs.map((entry) => ({ kind: "tab" as const, id: entry.id })),
    tabs: layoutTabs,
    activeTabId: "tab-live",
  };
  return {
    layout,
    rootItems: tabs.map((entry) => ({ kind: "tab" as const, tab: entry })),
    ungroupedTabs: tabs,
    groups: [],
    paneStates: {
      1: { status: "live", exitCode: null },
      2: { status: "dead", exitCode: 0 },
    },
    activeTabId: "tab-live",
    activeSessionId: 1,
    persistence: { saving: false, error: null },
    notice: null,
  };
}

function harness(uiState: UiStateStore) {
  const current = snapshot();
  const controller = {
    attachments: {
      attach: vi.fn(),
      onError: vi.fn(() => () => undefined),
      close: vi.fn(),
    },
    getSnapshot: () => current,
    subscribe: () => () => undefined,
    dispose: vi.fn(),
    activateTab: vi.fn(),
    renameTab: vi.fn(),
    recolorTab: vi.fn(),
    moveTab: vi.fn(),
    reorderGroup: vi.fn(),
    createGroup: vi.fn(),
    renameGroup: vi.fn(),
    toggleGroup: vi.fn(),
    createTab: vi.fn(),
    duplicateTab: vi.fn(),
    openFolderHere: vi.fn(),
    closeLiveTab: vi.fn(),
    closeGroup: vi.fn(),
    dismissDeadTab: vi.fn(),
    splitPane: vi.fn(async () => null),
    closePane: vi.fn(async () => undefined),
    resizePane: vi.fn(),
    reportSessionCwd: vi.fn(),
    setFolderSearchHandler: vi.fn(),
    createTabWithCwd: vi.fn(async () => undefined),
    createTabViaNativeDialog: vi.fn(async () => undefined),
    mergeTabs: vi.fn(),
    popOutPane: vi.fn(),
    resumeSession: vi.fn(async () => undefined),
    sessionDims: vi.fn(() => ({})),
    paneTitles: vi.fn(() => ({})),
    paneCwds: vi.fn(() => ({})),
    sessionCwd: vi.fn(() => null),
    resumedSessionKeyForTab: vi.fn(() => null),
    resumedEntries: vi.fn(() => []),
    rebindResumedTab: vi.fn(),
    setResumeBootListener: vi.fn(),
    setFocusedPane: vi.fn(),
    noteBell: vi.fn(),
    markTabSeen: vi.fn(),
  };
  return fixtureWorkspace({ controller, client: { close: vi.fn() }, uiState });
}

async function mount(workspace: BootstrappedWorkspace): Promise<HTMLDivElement> {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<App bootstrap={async () => workspace} />));
  return container;
}

function toggle(container: HTMLElement): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>(
    "[data-testid='rail-inactive-toggle']",
  );
  if (!button) {
    throw new Error("missing [data-testid='rail-inactive-toggle']");
  }
  return button;
}

const row = (container: HTMLElement, id: string) =>
  container.querySelector(`.sidebar-tab[data-tab-id='${id}']`);

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
    .IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  document.body.replaceChildren();
});

describe("App hide inactive", () => {
  it("hides the dead tab's row on click and remembers the choice", async () => {
    const uiState = new UiStateStore();
    const container = await mount(harness(uiState));

    expect(toggle(container).textContent).toBe("Hide inactive (1)");
    expect(row(container, "tab-dead")).not.toBeNull();

    await act(async () => toggle(container).click());

    expect(row(container, "tab-dead")).toBeNull();
    expect(row(container, "tab-live")).not.toBeNull();
    expect(toggle(container).textContent).toBe("Show inactive (1)");
    expect(uiState.getSnapshot().hideInactiveTabs).toBe(true);
  });

  it("starts with the dead row hidden when the stored state says so", async () => {
    const uiState = new UiStateStore({
      initial: { ...DEFAULT_UI_STATE, hideInactiveTabs: true },
    });
    const container = await mount(harness(uiState));

    expect(row(container, "tab-dead")).toBeNull();
    expect(row(container, "tab-live")).not.toBeNull();
    expect(toggle(container).textContent).toBe("Show inactive (1)");
  });
});
