/**
 * Rail search (Michael: "search by the name of one of the terminals ... also
 * search through the terminals that have two sessions in one window").
 *
 * The rail is a tree: groups inside groups, tabs inside those, and panes inside
 * a split tab. A name the user remembers can live at any of those levels — the
 * client group, the tab, or one pane of a split — so the search reads all of
 * them, and keeps the path down to a hit so the user can see where it lives.
 */

import { describe, expect, it } from "vitest";
import type {
  SidebarGroupModel,
  SidebarItemModel,
  SidebarTabModel,
} from "../../workspace/WorkspaceController";
import { searchRail } from "../railSearch";

function tab(id: string, title: string, sessionIds: number[] = [1]): SidebarTabModel {
  return {
    id,
    groupId: null,
    title,
    color: "blue",
    fill: "off",
    primarySessionId: sessionIds[0]!,
    sessionIds,
    status: "live",
    activity: "idle",
    profile: "powershell",
    cwd: null,
  };
}

function group(
  id: string,
  name: string,
  items: SidebarItemModel[],
  options: { collapsed?: boolean; depth?: number; parentGroupId?: string | null } = {},
): SidebarItemModel {
  const model: SidebarGroupModel = {
    id,
    parentGroupId: options.parentGroupId ?? null,
    name,
    collapsed: options.collapsed ?? false,
    color: null,
    depth: options.depth ?? 1,
    items,
    tabs: items.flatMap((item) => (item.kind === "tab" ? [item.tab] : [])),
  };
  return { kind: "group", group: model };
}

const t = (model: SidebarTabModel): SidebarItemModel => ({ kind: "tab", tab: model });

/**
 * Marketing › Sound Home Offer › seller-site (lone pane)
 * Marketing › Fetterplace (lone pane)          — collapsed subgroup
 * Dev › "TermX + deploy" split: ui / seller-site deploy
 * Notes (root, lone pane)
 */
function rail(): SidebarItemModel[] {
  return [
    group("g-marketing", "Marketing", [
      group("g-sho", "Sound Home Offer", [t(tab("tab-seller", "seller-site", [1]))], {
        depth: 2,
        parentGroupId: "g-marketing",
      }),
      group("g-fetter", "Fetterplace", [t(tab("tab-fetter", "fetterplace", [2]))], {
        depth: 2,
        parentGroupId: "g-marketing",
        collapsed: true,
      }),
    ]),
    group("g-dev", "Dev", [t(tab("tab-termx", "TermX + deploy", [3, 4]))]),
    t(tab("tab-notes", "Notes", [5])),
  ];
}

const PANES: Record<string, Record<number, string>> = {
  "tab-seller": { 1: "seller-site" },
  "tab-fetter": { 2: "fetterplace" },
  "tab-termx": { 3: "powershell · ui", 4: "seller-site deploy" },
  "tab-notes": { 5: "Notes" },
};

const paneNames = (tabId: string) => PANES[tabId] ?? {};

/** Every tab id left in the filtered tree, top to bottom. */
function shownTabs(items: readonly SidebarItemModel[]): string[] {
  return items.flatMap((item) =>
    item.kind === "tab" ? [item.tab.id] : shownTabs(item.group.items)
  );
}

/** Every group id left in the filtered tree, top to bottom. */
function shownGroups(items: readonly SidebarItemModel[]): string[] {
  return items.flatMap((item) =>
    item.kind === "tab" ? [] : [item.group.id, ...shownGroups(item.group.items)]
  );
}

describe("searchRail", () => {
  it("is off for an empty or blank query", () => {
    expect(searchRail(rail(), "", paneNames)).toBeNull();
    expect(searchRail(rail(), "   ", paneNames)).toBeNull();
  });

  it("finds a tab by its name, case-insensitively, keeping the groups above it", () => {
    const result = searchRail(rail(), "SELLER-SITE", paneNames)!;

    expect(shownTabs(result.items)).toContain("tab-seller");
    expect(shownGroups(result.items)).toEqual(
      expect.arrayContaining(["g-marketing", "g-sho"]),
    );
    expect(result.targets[0]).toEqual({ tabId: "tab-seller", sessionId: null });
  });

  it("finds a pane inside a split, and names that pane as the target", () => {
    const result = searchRail(rail(), "deploy seller", paneNames)!;

    // The split tab's own name has "deploy" but not "seller": the tab row is
    // not itself a hit, its pane is.
    expect(shownTabs(result.items)).toEqual(["tab-termx"]);
    expect(result.tabHits.has("tab-termx")).toBe(false);
    expect(result.paneHits.get("tab-termx")).toEqual([
      { sessionId: 4, name: "seller-site deploy" },
    ]);
    expect(result.targets).toEqual([{ tabId: "tab-termx", sessionId: 4 }]);
  });

  it("lists both the tab and its split pane when both match, tab first", () => {
    const result = searchRail(rail(), "seller", paneNames)!;

    expect(result.targets).toEqual([
      { tabId: "tab-seller", sessionId: null },
      { tabId: "tab-termx", sessionId: 4 },
    ]);
  });

  it("does not repeat a lone pane that is called exactly what its tab is", () => {
    const result = searchRail(rail(), "notes", paneNames)!;

    expect(result.tabHits.has("tab-notes")).toBe(true);
    expect(result.paneHits.get("tab-notes") ?? []).toEqual([]);
    expect(result.targets).toEqual([{ tabId: "tab-notes", sessionId: null }]);
  });

  it("still lists a split pane that shares its tab's name", () => {
    // The tab row lands wherever the tab last had focus — maybe the OTHER
    // pane — so the pane line is the only way to reach the one that matched.
    const items = [t(tab("tab-be", "Backend", [8, 9]))];
    const names = () => ({ 8: "Backend", 9: "Logs" });

    const result = searchRail(items, "backend", names)!;

    expect(result.targets).toEqual([
      { tabId: "tab-be", sessionId: null },
      { tabId: "tab-be", sessionId: 8 },
    ]);
  });

  it("shows everything in a group when the group's name is typed", () => {
    const result = searchRail(rail(), "marketing", paneNames)!;

    expect(shownTabs(result.items)).toEqual(["tab-seller", "tab-fetter"]);
    expect(shownGroups(result.items)).toEqual(["g-marketing", "g-sho", "g-fetter"]);
  });

  it("lets words match across levels: a group word plus a tab word", () => {
    const result = searchRail(rail(), "marketing fetter", paneNames)!;

    expect(shownTabs(result.items)).toEqual(["tab-fetter"]);
  });

  it("requires every word to match", () => {
    expect(shownTabs(searchRail(rail(), "seller zebra", paneNames)!.items)).toEqual([]);
  });

  it("opens collapsed groups in the result without touching the rail's own state", () => {
    const original = rail();
    const result = searchRail(original, "fetter", paneNames)!;

    const fetter = result.items[0]!;
    expect(fetter.kind).toBe("group");
    const sub = fetter.kind === "group" ? fetter.group.items[0]! : null;
    expect(sub?.kind === "group" && sub.group.collapsed).toBe(false);
    // The input tree is untouched: clearing the search restores the rail.
    const marketing = original[0]!;
    const originalSub = marketing.kind === "group" ? marketing.group.items[1]! : null;
    expect(originalSub?.kind === "group" && originalSub.group.collapsed).toBe(true);
  });

  it("keeps a filtered group's own-tab list in step with what it shows", () => {
    const result = searchRail(rail(), "seller", paneNames)!;
    const dev = result.items.find((item) => item.kind === "group" && item.group.id === "g-dev");

    expect(dev?.kind === "group" && dev.group.tabs.map((row) => row.id)).toEqual(["tab-termx"]);
  });

  it("drops groups with nothing matching inside them", () => {
    const result = searchRail(rail(), "notes", paneNames)!;

    expect(shownGroups(result.items)).toEqual([]);
    expect(shownTabs(result.items)).toEqual(["tab-notes"]);
  });

  it("falls back to the tab's name for a pane the title source does not cover", () => {
    // The same fallback the hover preview uses: a pane with no reported name
    // is called what its tab is called.
    const result = searchRail(rail(), "deploy", () => ({}))!;

    expect(result.targets).toEqual([{ tabId: "tab-termx", sessionId: null }]);
  });

  it("searches tab names alone when no pane names are wired", () => {
    const result = searchRail(rail(), "fetterplace")!;

    expect(shownTabs(result.items)).toEqual(["tab-fetter"]);
  });
});
