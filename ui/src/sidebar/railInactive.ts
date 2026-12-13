/**
 * Hide inactive: which rows of the rail the "Hide inactive" button takes away.
 * Pure module.
 *
 * After a reboot most tabs are still listed but have no running terminal
 * (greyed out, badged "Exited") until they are resumed. Hiding them is a view
 * filter only: nothing is closed, and the rail keeps every row's true position
 * so drag and drop still works while they are hidden.
 *
 * The tab on screen never hides, even when it has exited, or the pane in view
 * would have no row in the rail. A group hides once every one of its children
 * is hidden; a group that was already empty stays, so a freshly made group is
 * still visible. Collapsed state plays no part. The input is never mutated.
 */

import type { SidebarItemModel, SidebarTabModel } from "../workspace/WorkspaceController";

/** A tab with no running terminal: the rows the rail greys out and badges "Exited". */
export function isInactiveTab(tab: SidebarTabModel): boolean {
  return tab.status === "dead" || tab.status === "missing";
}

export interface InactiveRail {
  /** Every inactive tab except the active one. Its size is the number on the button. */
  readonly hiddenTabIds: ReadonlySet<string>;
  /** Groups left with nothing to show: at least one child, and every child hidden. */
  readonly hiddenGroupIds: ReadonlySet<string>;
}

export function inactiveRail(
  items: readonly SidebarItemModel[],
  activeTabId: string | null,
): InactiveRail {
  const hiddenTabIds = new Set<string>();
  const hiddenGroupIds = new Set<string>();

  const hides = (item: SidebarItemModel): boolean => {
    if (item.kind === "tab") {
      if (item.tab.id !== activeTabId && isInactiveTab(item.tab)) {
        hiddenTabIds.add(item.tab.id);
        return true;
      }
      return false;
    }
    // Every child is walked (no short-circuit) so hidden tabs deeper down are
    // still counted even when an earlier sibling keeps the group visible.
    let allHidden = true;
    for (const child of item.group.items) {
      if (!hides(child)) {
        allHidden = false;
      }
    }
    if (item.group.items.length > 0 && allHidden) {
      hiddenGroupIds.add(item.group.id);
      return true;
    }
    return false;
  };

  for (const item of items) {
    hides(item);
  }
  return { hiddenTabIds, hiddenGroupIds };
}
