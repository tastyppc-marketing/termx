/**
 * The rail's search box: type a name, the rail narrows to what matches, and
 * Enter jumps there — into the exact pane when the hit was one pane of a split.
 *
 * Matching itself is `railSearch.test.ts`; this file is the rail around it:
 * the box, the filtered rows, the pane lines, the keyboard, and the shortcut.
 */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Layout } from "../../state/layout";
import type {
  SidebarGroupModel,
  SidebarItemModel,
  SidebarTabModel,
  WorkspaceSnapshot,
} from "../../workspace/WorkspaceController";
import { Sidebar, type SidebarActions, type SidebarProps } from "../Sidebar";
import { RAIL_SEARCH_EVENT } from "../RailSearchBox";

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

function tabModel(id: string, overrides: Partial<SidebarTabModel> = {}): SidebarTabModel {
  return {
    id,
    groupId: null,
    title: id,
    color: "blue",
    fill: "off",
    primarySessionId: 1,
    sessionIds: [1],
    status: "live",
    activity: "idle",
    profile: "powershell",
    cwd: null,
    ...overrides,
  };
}

/**
 * Marketing (collapsed) › seller-site (lone pane 1)
 * "TermX + deploy" at the root, split: 2 "powershell · ui", 3 "seller-site deploy"
 * Notes at the root, lone pane 7, active.
 */
function workspace(): WorkspaceSnapshot {
  const seller = tabModel("tab-seller", {
    title: "seller-site",
    groupId: "g-marketing",
    primarySessionId: 1,
    sessionIds: [1],
  });
  const split = tabModel("tab-termx", {
    title: "TermX + deploy",
    primarySessionId: 2,
    sessionIds: [2, 3],
  });
  const notes = tabModel("tab-notes", { title: "Notes", primarySessionId: 7, sessionIds: [7] });
  const marketing: SidebarGroupModel = {
    id: "g-marketing",
    parentGroupId: null,
    name: "Marketing",
    collapsed: true,
    color: null,
    depth: 1,
    items: [{ kind: "tab", tab: seller }],
    tabs: [seller],
  };
  const layout: Layout = {
    version: 3,
    auxWindows: {},
    windowNames: {},
    groups: {
      "g-marketing": {
        id: "g-marketing",
        name: "Marketing",
        collapsed: true,
        color: null,
        items: [{ kind: "tab", id: "tab-seller" }],
      },
    },
    rootItems: [
      { kind: "group", id: "g-marketing" },
      { kind: "tab", id: "tab-termx" },
      { kind: "tab", id: "tab-notes" },
    ],
    tabs: {
      "tab-seller": {
        id: "tab-seller",
        title: "seller-site",
        color: "blue",
        fill: "off",
        split: { kind: "pane", sessionId: 1 },
      },
      "tab-termx": {
        id: "tab-termx",
        title: "TermX + deploy",
        color: "blue",
        fill: "off",
        split: {
          kind: "split",
          dir: "row",
          sizes: [0.5, 0.5],
          children: [{ kind: "pane", sessionId: 2 }, { kind: "pane", sessionId: 3 }],
        },
      },
      "tab-notes": {
        id: "tab-notes",
        title: "Notes",
        color: "blue",
        fill: "off",
        split: { kind: "pane", sessionId: 7 },
      },
    },
    activeTabId: "tab-notes",
  };
  const rootItems: SidebarItemModel[] = [
    { kind: "group", group: marketing },
    { kind: "tab", tab: split },
    { kind: "tab", tab: notes },
  ];
  return {
    layout,
    rootItems,
    ungroupedTabs: [split, notes],
    groups: [marketing],
    paneStates: {
      1: { status: "live", exitCode: null },
      2: { status: "live", exitCode: null },
      3: { status: "live", exitCode: null },
      7: { status: "live", exitCode: null },
    },
    activeTabId: "tab-notes",
    activeSessionId: 7,
    persistence: { saving: false, error: null },
    notice: null,
  };
}

const PANE_TITLES: Record<string, Record<number, string>> = {
  "tab-seller": { 1: "seller-site" },
  "tab-termx": { 2: "powershell · ui", 3: "seller-site deploy" },
  "tab-notes": { 7: "Notes" },
};

type Actions = SidebarActions & { focusPane: Mock<(tabId: string, sessionId?: number) => void> };

function actions(): Actions {
  return {
    activateTab: vi.fn(),
    focusPane: vi.fn<(tabId: string, sessionId?: number) => void>(),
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

async function renderSidebar(
  props: Partial<SidebarProps> = {},
  sidebarActions: SidebarActions = actions(),
) {
  await act(async () =>
    root.render(
      <Sidebar
        snapshot={workspace()}
        actions={sidebarActions}
        paneTitles={(tabId) => PANE_TITLES[tabId] ?? {}}
        {...props}
      />,
    )
  );
  return sidebarActions as Actions;
}

function searchBox(): HTMLInputElement {
  return container.querySelector<HTMLInputElement>("[data-testid='rail-search-input']")!;
}

async function type(value: string) {
  const input = searchBox();
  await act(async () => {
    // React tracks the input's value; going through the native setter is what
    // makes it see a change, exactly as a keystroke would.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function key(target: Element, init: KeyboardEventInit) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  });
}

function shownTabIds(): string[] {
  return [...container.querySelectorAll<HTMLElement>(".sidebar-tab[data-tab-id]")].map(
    (row) => row.dataset.tabId!,
  );
}

function paneLines(): string[] {
  return [...container.querySelectorAll(".sidebar-search-pane")].map(
    (line) => line.querySelector(".sidebar-search-pane__name")?.textContent ?? "",
  );
}

function status(): string {
  return container.querySelector("[data-testid='rail-search-status']")?.textContent ?? "";
}

describe("rail search", () => {
  it("draws a search box over the terminals, and the full rail while it is empty", async () => {
    await renderSidebar();

    expect(searchBox()).not.toBeNull();
    expect(searchBox().getAttribute("aria-label")).toBe("Search terminals");
    // Marketing is collapsed, so only the two root tabs are rows.
    expect(shownTabIds()).toEqual(["tab-termx", "tab-notes"]);
    expect(status()).toBe("");
  });

  it("narrows the rail to matches, opening the collapsed group a hit lives in", async () => {
    const sidebarActions = await renderSidebar();

    await type("seller");

    expect(shownTabIds()).toEqual(["tab-seller", "tab-termx"]);
    expect(paneLines()).toEqual(["seller-site deploy"]);
    expect(status()).toBe("2 matches · Esc to clear");
    // Shown open for the search only: the group's own state is not touched.
    expect(sidebarActions.toggleGroup).not.toHaveBeenCalled();
  });

  it("locks the collapse toggle of a group the search opened", async () => {
    // Marketing is shown open but is still collapsed in the layout: a toggle
    // during the search would flip that saved state with nothing to show for it.
    const sidebarActions = await renderSidebar();
    await type("seller");

    const toggle = container.querySelector<HTMLButtonElement>(
      "[data-group-id='g-marketing'] .sidebar-group__toggle",
    )!;
    expect(toggle.disabled).toBe(true);
    await act(async () => toggle.click());
    expect(sidebarActions.toggleGroup).not.toHaveBeenCalled();
  });

  it("says so when nothing matches", async () => {
    await renderSidebar();

    await type("zebra");

    expect(shownTabIds()).toEqual([]);
    expect(status()).toBe("No terminals match “zebra”");
  });

  it("Enter jumps to the first hit and clears the search", async () => {
    const sidebarActions = await renderSidebar();
    await type("seller");

    await key(searchBox(), { key: "Enter" });

    expect(sidebarActions.focusPane).toHaveBeenCalledWith("tab-seller", undefined);
    expect(searchBox().value).toBe("");
    expect(shownTabIds()).toEqual(["tab-termx", "tab-notes"]);
  });

  it("arrow keys walk the hits, and Enter on a pane line lands in that pane", async () => {
    const sidebarActions = await renderSidebar();
    await type("seller");

    await key(searchBox(), { key: "ArrowDown" });
    expect(container.querySelector(".sidebar-search-pane--cursor")).not.toBeNull();
    await key(searchBox(), { key: "Enter" });

    expect(sidebarActions.focusPane).toHaveBeenCalledWith("tab-termx", 3);
  });

  it("ArrowUp from the first hit wraps to the last", async () => {
    const sidebarActions = await renderSidebar();
    await type("seller");

    await key(searchBox(), { key: "ArrowUp" });
    await key(searchBox(), { key: "Enter" });

    expect(sidebarActions.focusPane).toHaveBeenCalledWith("tab-termx", 3);
  });

  it("clicking a pane line jumps into that pane", async () => {
    const sidebarActions = await renderSidebar();
    await type("deploy");

    const line = container.querySelector<HTMLElement>(".sidebar-search-pane")!;
    await act(async () => line.click());

    expect(sidebarActions.focusPane).toHaveBeenCalledWith("tab-termx", 3);
    expect(searchBox().value).toBe("");
  });

  it("clicking a tab row while searching jumps to it and clears the search", async () => {
    const sidebarActions = await renderSidebar();
    await type("seller");

    const row = container.querySelector<HTMLElement>("[data-tab-id='tab-seller']")!;
    await act(async () => row.click());

    expect(sidebarActions.focusPane).toHaveBeenCalledWith("tab-seller", undefined);
    expect(searchBox().value).toBe("");
  });

  it("falls back to activating the tab when the pane jump is not wired", async () => {
    const { focusPane: _unused, ...rest } = actions();
    const sidebarActions = await renderSidebar({}, rest);
    await type("deploy");

    await key(searchBox(), { key: "Enter" });

    expect(sidebarActions.activateTab).toHaveBeenCalledWith("tab-termx");
  });

  it("Esc clears the search; a second Esc goes back to the terminal", async () => {
    const sidebarActions = await renderSidebar();
    await type("seller");

    await key(searchBox(), { key: "Escape" });
    expect(searchBox().value).toBe("");
    expect(sidebarActions.focusPane).not.toHaveBeenCalled();

    await key(searchBox(), { key: "Escape" });
    expect(sidebarActions.focusPane).toHaveBeenCalledWith("tab-notes");
  });

  it("Ctrl+Shift+F puts the keyboard in the search box from anywhere", async () => {
    await renderSidebar();
    const elsewhere = document.createElement("textarea");
    elsewhere.className = "xterm-helper-textarea";
    document.body.append(elsewhere);
    elsewhere.focus();

    await key(elsewhere, { key: "F", ctrlKey: true, shiftKey: true });

    expect(document.activeElement).toBe(searchBox());
  });

  it("the menubar's request event focuses the search box too", async () => {
    await renderSidebar();

    await act(async () => {
      window.dispatchEvent(new CustomEvent(RAIL_SEARCH_EVENT));
    });

    expect(document.activeElement).toBe(searchBox());
  });

  it("hides the saved-sessions section while a search is running", async () => {
    await renderSidebar({
      saved: {
        enabled: true,
        entries: [],
        onResume: vi.fn(),
        onRename: vi.fn(),
        onDelete: vi.fn(),
        onDescribe: vi.fn(),
      },
    });
    const savedSection = () => container.querySelector(".sidebar-saved");
    const before = savedSection();

    await type("seller");

    expect(savedSection()).toBeNull();
    // Only meaningful if the section was there to begin with.
    expect(before).not.toBeNull();
  });
});
