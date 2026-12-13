/**
 * "Hide inactive" in the rail (hide-inactive design): one button over the
 * terminals that hides every tab with no running terminal, and brings them
 * back. Which ids hide is `railInactive.test.ts`; this file is the rail around
 * it: the button, the rows left out, the drop indices the rows still carry,
 * keyboard focus, and how it composes with rail search.
 */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Layout } from "../../state/layout";
import type { SavedSession } from "../../saved/types";
import type {
  SidebarGroupModel,
  SidebarItemModel,
  SidebarTabModel,
  WorkspaceSnapshot,
} from "../../workspace/WorkspaceController";
import { Sidebar, type SidebarActions, type SidebarProps } from "../Sidebar";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
    .IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

type Status = SidebarTabModel["status"];

function tabModel(
  id: string,
  status: Status,
  sessionId: number,
  groupId: string | null = null,
): SidebarTabModel {
  return {
    id,
    groupId,
    title: id,
    color: "blue",
    fill: "off",
    primarySessionId: sessionId,
    sessionIds: [sessionId],
    status,
    activity: "idle",
    profile: "powershell",
    cwd: null,
  };
}

function groupModel(
  id: string,
  tabs: SidebarTabModel[],
  collapsed = false,
): SidebarGroupModel {
  return {
    id,
    parentGroupId: null,
    name: id,
    collapsed,
    color: null,
    depth: 1,
    items: tabs.map((tab) => ({ kind: "tab", tab })),
    tabs,
  };
}

interface Fixture {
  activeTabId?: string;
  /** Status overrides by tab id. */
  status?: Record<string, Status>;
}

/**
 * Root, in order:
 *   tab-old (dead)
 *   g-client [tab-c-dead (missing), tab-c-live (live)]
 *   g-gone (collapsed) [tab-g1 (dead), tab-g2 (dead)]
 *   g-empty []
 *   tab-live (live, active)
 *   tab-old2 (dead)
 */
function workspace(fixture: Fixture = {}): WorkspaceSnapshot {
  const status = (id: string, fallback: Status): Status => fixture.status?.[id] ?? fallback;
  const old = tabModel("tab-old", status("tab-old", "dead"), 1);
  const cDead = tabModel("tab-c-dead", status("tab-c-dead", "missing"), 2, "g-client");
  const cLive = tabModel("tab-c-live", status("tab-c-live", "live"), 3, "g-client");
  const g1 = tabModel("tab-g1", status("tab-g1", "dead"), 4, "g-gone");
  const g2 = tabModel("tab-g2", status("tab-g2", "dead"), 5, "g-gone");
  const live = tabModel("tab-live", status("tab-live", "live"), 6);
  const old2 = tabModel("tab-old2", status("tab-old2", "dead"), 7);
  const client = groupModel("g-client", [cDead, cLive]);
  const gone = groupModel("g-gone", [g1, g2], true);
  const empty = groupModel("g-empty", []);
  const allTabs = [old, cDead, cLive, g1, g2, live, old2];
  const activeTabId = fixture.activeTabId ?? "tab-live";

  const layout: Layout = {
    version: 3,
    auxWindows: {},
    windowNames: {},
    groups: Object.fromEntries(
      [client, gone, empty].map((group) => [
        group.id,
        {
          id: group.id,
          name: group.name,
          collapsed: group.collapsed,
          color: null,
          items: group.tabs.map((tab) => ({ kind: "tab" as const, id: tab.id })),
        },
      ]),
    ),
    rootItems: [
      { kind: "tab", id: "tab-old" },
      { kind: "group", id: "g-client" },
      { kind: "group", id: "g-gone" },
      { kind: "group", id: "g-empty" },
      { kind: "tab", id: "tab-live" },
      { kind: "tab", id: "tab-old2" },
    ],
    tabs: Object.fromEntries(
      allTabs.map((tab) => [
        tab.id,
        {
          id: tab.id,
          title: tab.title,
          color: "blue",
          fill: "off",
          split: { kind: "pane", sessionId: tab.primarySessionId },
        },
      ]),
    ),
    activeTabId,
  };
  const rootItems: SidebarItemModel[] = [
    { kind: "tab", tab: old },
    { kind: "group", group: client },
    { kind: "group", group: gone },
    { kind: "group", group: empty },
    { kind: "tab", tab: live },
    { kind: "tab", tab: old2 },
  ];
  const active = allTabs.find((tab) => tab.id === activeTabId)!;
  return {
    layout,
    rootItems,
    ungroupedTabs: [old, live, old2],
    groups: [client, gone, empty],
    paneStates: Object.fromEntries(
      allTabs.map((tab) => [
        tab.primarySessionId,
        { status: tab.status === "live" ? "live" : "dead", exitCode: null },
      ]),
    ),
    activeTabId,
    activeSessionId: active.primarySessionId,
    persistence: { saving: false, error: null },
    notice: null,
  };
}

function actions(): SidebarActions {
  return {
    activateTab: vi.fn(),
    focusPane: vi.fn(),
    renameTab: vi.fn(),
    recolorTab: vi.fn(),
    setTabFill: vi.fn(),
    recolorGroup: vi.fn(),
    moveItem: vi.fn(() => true),
    createGroup: vi.fn(() => "new-group"),
    renameGroup: vi.fn(),
    toggleGroup: vi.fn(),
    createTab: vi.fn(async () => undefined),
    mergeTabs: vi.fn(),
    duplicateTab: vi.fn(async () => undefined),
    openFolderHere: vi.fn(async () => undefined),
    closeLiveTab: vi.fn(async () => undefined),
    deleteGroup: vi.fn(async () => undefined),
    dismissDeadTab: vi.fn(async () => undefined),
  };
}

const sidebarActions = actions();

async function renderSidebar(props: Partial<SidebarProps> = {}, fixture: Fixture = {}) {
  await act(async () =>
    root.render(
      <Sidebar snapshot={workspace(fixture)} actions={sidebarActions} {...props} />,
    )
  );
}

function inactiveProp(hidden: boolean, onToggle = vi.fn<(hidden: boolean) => void>()) {
  return { hidden, onToggle };
}

function toggle(): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>("[data-testid='rail-inactive-toggle']");
}

const tabRow = (id: string) => container.querySelector<HTMLElement>(`[data-tab-id='${id}']`);
const groupRow = (id: string) =>
  container.querySelector<HTMLElement>(`section[data-group-id='${id}']`);

async function type(value: string) {
  const input = container.querySelector<HTMLInputElement>("[data-testid='rail-search-input']")!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("hide inactive", () => {
  it("draws no button and hides nothing without the prop", async () => {
    await renderSidebar();

    expect(toggle()).toBeNull();
    for (const id of ["tab-old", "tab-c-dead", "tab-c-live", "tab-live", "tab-old2"]) {
      expect(tabRow(id)).not.toBeNull();
    }
  });

  it("offers to hide while everything is shown", async () => {
    await renderSidebar({ inactive: inactiveProp(false) });

    expect(toggle()!.textContent).toBe("Hide inactive (5)");
    expect(toggle()!.getAttribute("aria-pressed")).toBe("false");
    expect(toggle()!.disabled).toBe(false);
    for (const id of ["tab-old", "tab-c-dead", "tab-c-live", "tab-live", "tab-old2"]) {
      expect(tabRow(id)).not.toBeNull();
    }
    for (const id of ["g-client", "g-gone", "g-empty"]) {
      expect(groupRow(id)).not.toBeNull();
    }
  });

  it("asks the owner to flip, and does not hide by itself", async () => {
    const onToggle = vi.fn<(hidden: boolean) => void>();
    await renderSidebar({ inactive: inactiveProp(false, onToggle) });

    await act(async () => toggle()!.click());

    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(tabRow("tab-old")).not.toBeNull();
    expect(tabRow("tab-old2")).not.toBeNull();
    expect(groupRow("g-gone")).not.toBeNull();
  });

  it("hides inactive tabs and the groups they emptied", async () => {
    await renderSidebar({ inactive: inactiveProp(true) });

    expect(toggle()!.textContent).toBe("Show inactive (5)");
    expect(toggle()!.getAttribute("aria-pressed")).toBe("true");
    for (const id of ["tab-old", "tab-c-dead", "tab-old2"]) {
      expect(tabRow(id)).toBeNull();
    }
    expect(groupRow("g-gone")).toBeNull();
    expect(tabRow("tab-c-live")).not.toBeNull();
    expect(tabRow("tab-live")).not.toBeNull();
    expect(groupRow("g-client")).not.toBeNull();
    expect(groupRow("g-empty")).not.toBeNull();
  });

  it("the active tab stays even when it is inactive", async () => {
    await renderSidebar({ inactive: inactiveProp(true) }, { activeTabId: "tab-old" });

    expect(tabRow("tab-old")).not.toBeNull();
    expect(toggle()!.textContent).toBe("Show inactive (4)");
  });

  it("keeps true drop indices", async () => {
    await renderSidebar({ inactive: inactiveProp(true) });

    expect(tabRow("tab-live")!.dataset.dropIndex).toBe("4");
    expect(
      container.querySelector<HTMLElement>(
        "section[data-group-id='g-client'] > .sidebar-group__header",
      )!.dataset.dropIndex,
    ).toBe("1");
    expect(tabRow("tab-c-live")!.dataset.dropIndex).toBe("1");
    expect(container.querySelector<HTMLElement>(".sidebar__root")!.dataset.dropIndex).toBe("6");
    expect(
      container.querySelector<HTMLElement>(
        "section[data-group-id='g-client'] > .sidebar-group__tabs",
      )!.dataset.dropIndex,
    ).toBe("2");
  });

  it("group count shows what is visible", async () => {
    const count = () =>
      container.querySelector("section[data-group-id='g-client'] .sidebar-group__count")!
        .textContent;

    await renderSidebar({ inactive: inactiveProp(true) });
    expect(count()).toBe("1");

    await renderSidebar({ inactive: inactiveProp(false) });
    expect(count()).toBe("2");
  });

  it("a tab that dies while hidden leaves and is counted", async () => {
    await renderSidebar({ inactive: inactiveProp(true) });
    expect(tabRow("tab-c-live")).not.toBeNull();

    await renderSidebar({ inactive: inactiveProp(true) }, { status: { "tab-c-live": "dead" } });

    expect(tabRow("tab-c-live")).toBeNull();
    expect(groupRow("g-client")).toBeNull();
    expect(toggle()!.textContent).toBe("Show inactive (6)");
  });

  it("keyboard focus never points at a hidden row", async () => {
    await renderSidebar({ inactive: inactiveProp(false) });
    await act(async () => tabRow("tab-old2")!.focus());
    expect(tabRow("tab-old2")!.getAttribute("tabindex")).toBe("0");

    await renderSidebar({ inactive: inactiveProp(true) });

    const focusable = container.querySelectorAll<HTMLElement>("[role='tab'][tabindex='0']");
    expect(focusable).toHaveLength(1);
    expect(focusable[0]!.dataset.tabId).toBe("tab-live");
  });

  it("search looks through hidden rows", async () => {
    await renderSidebar({ inactive: inactiveProp(true) });
    expect(tabRow("tab-old")).toBeNull();

    await type("old");

    expect(tabRow("tab-old")).not.toBeNull();
    expect(tabRow("tab-old2")).not.toBeNull();
    expect(toggle()!.disabled).toBe(true);

    await type("");

    expect(tabRow("tab-old")).toBeNull();
    expect(tabRow("tab-old2")).toBeNull();
    expect(toggle()!.disabled).toBe(false);
  });

  it("disables the button when nothing is inactive", async () => {
    await renderSidebar(
      { inactive: inactiveProp(false) },
      {
        status: {
          "tab-old": "live",
          "tab-c-dead": "live",
          "tab-g1": "live",
          "tab-g2": "live",
          "tab-old2": "live",
        },
      },
    );

    expect(toggle()!.textContent).toBe("Hide inactive");
    expect(toggle()!.disabled).toBe(true);
    expect(toggle()!.title).toBe("No inactive terminals");
  });

  it("stays clickable while hiding is on even when nothing is inactive", async () => {
    const onToggle = vi.fn<(hidden: boolean) => void>();
    await renderSidebar(
      { inactive: inactiveProp(true, onToggle) },
      {
        status: {
          "tab-old": "live",
          "tab-c-dead": "live",
          "tab-g1": "live",
          "tab-g2": "live",
          "tab-old2": "live",
        },
      },
    );

    expect(toggle()!.textContent).toBe("Show inactive");
    expect(toggle()!.getAttribute("aria-pressed")).toBe("true");
    expect(toggle()!.disabled).toBe(false);
    expect(toggle()!.title).toBe("Show the terminals that are not running");

    await act(async () => toggle()!.click());

    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it("leaves Saved and Hosts alone", async () => {
    const entry: SavedSession = {
      id: "saved-1",
      name: "Old project",
      cwd: "C:\\Dev\\old",
      createdAtMs: 1,
      updatedAtMs: 1,
    };
    await renderSidebar({
      inactive: inactiveProp(true),
      saved: {
        enabled: true,
        entries: [entry],
        onResume: vi.fn(),
        onRename: vi.fn(),
        onDescribe: vi.fn(),
        onDelete: vi.fn(),
      },
    });

    expect(container.querySelector("[data-saved-id='saved-1']")).not.toBeNull();
  });
});
