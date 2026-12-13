/**
 * Hide inactive (hide-inactive design): which rail rows the "Hide inactive"
 * button takes away. A tab with no running terminal hides, unless it is the
 * tab on screen; a group hides once it has children and every one of them is
 * hidden.
 */

import { describe, expect, it } from "vitest";
import type {
  SidebarGroupModel,
  SidebarItemModel,
  SidebarTabModel,
} from "../../workspace/WorkspaceController";
import { inactiveRail, isInactiveTab } from "../railInactive";

type Status = SidebarTabModel["status"];

function tabModel(id: string, status: Status): SidebarTabModel {
  return {
    id,
    groupId: null,
    title: id,
    color: "blue",
    fill: "off",
    primarySessionId: 1,
    sessionIds: [1],
    status,
    activity: "idle",
    profile: "powershell",
    cwd: null,
  };
}

const tab = (id: string, status: Status): SidebarItemModel => ({
  kind: "tab",
  tab: tabModel(id, status),
});

function group(
  id: string,
  items: SidebarItemModel[],
  options: { collapsed?: boolean } = {},
): SidebarItemModel {
  const model: SidebarGroupModel = {
    id,
    parentGroupId: null,
    name: id,
    collapsed: options.collapsed ?? false,
    color: null,
    depth: 1,
    items,
    tabs: items.flatMap((item) => (item.kind === "tab" ? [item.tab] : [])),
  };
  return { kind: "group", group: model };
}

const sorted = (set: ReadonlySet<string>) => [...set].sort();

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as object)) {
      deepFreeze(child);
    }
  }
  return value;
}

function firstRail(): SidebarItemModel[] {
  return [tab("a", "dead"), tab("b", "missing"), tab("c", "live"), tab("d", "attach_error")];
}

describe("inactiveRail", () => {
  it("hides dead and missing tabs, keeps live and attach_error", () => {
    const view = inactiveRail(firstRail(), "c");
    expect(sorted(view.hiddenTabIds)).toEqual(["a", "b"]);
    expect(view.hiddenGroupIds.size).toBe(0);
  });

  it("never hides the active tab", () => {
    const view = inactiveRail([tab("a", "dead"), tab("b", "dead")], "a");
    expect(sorted(view.hiddenTabIds)).toEqual(["b"]);
  });

  it("hides a group whose tabs are all inactive", () => {
    const view = inactiveRail(
      [group("G", [tab("a", "dead"), tab("b", "missing")]), tab("c", "live")],
      "c",
    );
    expect(sorted(view.hiddenTabIds)).toEqual(["a", "b"]);
    expect(sorted(view.hiddenGroupIds)).toEqual(["G"]);
  });

  it("keeps a group that holds a live tab", () => {
    const view = inactiveRail([group("G", [tab("a", "dead"), tab("b", "live")])], null);
    expect(sorted(view.hiddenTabIds)).toEqual(["a"]);
    expect(view.hiddenGroupIds.size).toBe(0);
  });

  it("keeps a group that holds the active tab even when it is inactive", () => {
    const view = inactiveRail([group("G", [tab("a", "dead")])], "a");
    expect(view.hiddenTabIds.size).toBe(0);
    expect(view.hiddenGroupIds.size).toBe(0);
  });

  it("keeps a group that was already empty", () => {
    const view = inactiveRail([group("G", []), tab("a", "dead")], null);
    expect(sorted(view.hiddenTabIds)).toEqual(["a"]);
    expect(view.hiddenGroupIds.size).toBe(0);
  });

  it("hides nested groups bottom-up", () => {
    const view = inactiveRail([group("Outer", [group("Inner", [tab("a", "dead")])])], null);
    expect(sorted(view.hiddenGroupIds)).toEqual(["Inner", "Outer"]);
  });

  it("keeps a parent whose other subgroup is merely empty", () => {
    const view = inactiveRail(
      [group("Outer", [group("Inner", [tab("a", "dead")]), group("Empty", [])])],
      null,
    );
    expect(sorted(view.hiddenGroupIds)).toEqual(["Inner"]);
  });

  it("ignores collapsed state", () => {
    const view = inactiveRail(
      [
        group("G", [tab("a", "dead")], { collapsed: true }),
        group("H", [tab("b", "live")], { collapsed: true }),
      ],
      null,
    );
    expect(sorted(view.hiddenGroupIds)).toEqual(["G"]);
  });

  it("returns empty sets for an empty rail and leaves the input untouched", () => {
    const empty = inactiveRail([], null);
    expect(empty.hiddenTabIds.size).toBe(0);
    expect(empty.hiddenGroupIds.size).toBe(0);

    const frozen = deepFreeze(firstRail());
    expect(() => inactiveRail(frozen, "c")).not.toThrow();
    expect(frozen).toEqual(firstRail());
  });

  it("isInactiveTab reads only status", () => {
    expect(isInactiveTab(tabModel("a", "dead"))).toBe(true);
    expect(isInactiveTab(tabModel("b", "missing"))).toBe(true);
    expect(isInactiveTab(tabModel("c", "live"))).toBe(false);
    expect(isInactiveTab(tabModel("d", "attach_error"))).toBe(false);
  });
});
