/**
 * Rail search: which rows of the rail a typed query reaches. Pure module.
 *
 * A name the user remembers can live at any level of the rail — the client
 * group, the tab, or one pane of a split — so all three are read. The words of
 * a query are matched against a tab's whole ADDRESS (every group above it, the
 * tab's own name, and for a pane that pane's name), so "marketing seller"
 * finds the seller-site tab inside the Marketing group the way a person would
 * describe it.
 *
 * The result is the rail cut down to what matched, with every group on the
 * path to a hit kept and shown open: a hit with no context reads as a name
 * with nowhere to live. The input tree is never mutated — clearing the search
 * gives back the rail exactly as it was, collapsed groups included.
 */

import type {
  SidebarGroupModel,
  SidebarItemModel,
  SidebarTabModel,
} from "../workspace/WorkspaceController";

/** A pane of a split whose own name matched. */
export interface RailPaneHit {
  sessionId: number;
  /** The name this pane wears in its own pane header. */
  name: string;
}

/**
 * Where Enter takes you. `sessionId` null means "the tab itself", which lands
 * in whichever pane of it last had focus.
 */
export interface RailSearchTarget {
  tabId: string;
  sessionId: number | null;
}

export interface RailSearchResult {
  /** The rail cut down to the hits and the groups above them, shown open. */
  items: SidebarItemModel[];
  /** Tabs whose own address matched (not just one of their panes). */
  tabHits: ReadonlySet<string>;
  /** Per tab, the panes whose own name matched, in layout order. */
  paneHits: ReadonlyMap<string, readonly RailPaneHit[]>;
  /** Every hit top to bottom — a tab row, then its pane lines. */
  targets: readonly RailSearchTarget[];
}

/// Keeps one name from running into the next, so no word can match across the
/// seam between, say, a group name and the tab name under it.
const SEAM = "\n";

/**
 * Null when the query is blank: no search is running and the rail draws as it
 * always does. `paneNames` is the controller's `paneTitles` — the same source
 * the pane headers and the hover preview read — and absent searches tab and
 * group names only.
 */
export function searchRail(
  items: readonly SidebarItemModel[],
  query: string,
  paneNames?: (tabId: string) => Readonly<Record<number, string>>,
): RailSearchResult | null {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return null;
  }
  const tabHits = new Set<string>();
  const paneHits = new Map<string, RailPaneHit[]>();
  const targets: RailSearchTarget[] = [];
  const all = (text: string) => words.every((word) => text.includes(word));

  const matchTab = (tab: SidebarTabModel, path: string): boolean => {
    const address = `${path}${SEAM}${tab.title}`.toLowerCase();
    const title = tab.title.toLowerCase();
    const names = paneNames?.(tab.id) ?? {};
    const hit = all(address);
    // A pane earns its own line only when its NAME is part of why it matched.
    // Under a group-name hit every pane matches through the path alone, and
    // listing them all would bury the tab it belongs to. A LONE pane called
    // exactly what its tab is called would just repeat the row above it — but
    // in a split that same name is the one way to reach that pane: the tab row
    // lands wherever the tab last had focus. A pane with no name of its own
    // borrows the tab's, which is no reason to list it.
    const lone = tab.sessionIds.length === 1;
    const panes = tab.sessionIds.flatMap((sessionId): RailPaneHit[] => {
      const own = names[sessionId];
      if (own === undefined) {
        return [];
      }
      const lowered = own.toLowerCase();
      if ((lone && lowered === title) || !words.some((word) => lowered.includes(word))) {
        return [];
      }
      return all(`${address}${SEAM}${lowered}`) ? [{ sessionId, name: own }] : [];
    });
    if (hit) {
      tabHits.add(tab.id);
      targets.push({ tabId: tab.id, sessionId: null });
    }
    if (panes.length > 0) {
      paneHits.set(tab.id, panes);
      for (const pane of panes) {
        targets.push({ tabId: tab.id, sessionId: pane.sessionId });
      }
    }
    return hit || panes.length > 0;
  };

  const walk = (level: readonly SidebarItemModel[], path: string): SidebarItemModel[] => {
    const out: SidebarItemModel[] = [];
    for (const item of level) {
      if (item.kind === "tab") {
        if (matchTab(item.tab, path)) {
          out.push(item);
        }
        continue;
      }
      const groupPath = path ? `${path}${SEAM}${item.group.name}` : item.group.name;
      const children = walk(item.group.items, groupPath);
      // A group whose own name matched stays even when it is empty: it is the
      // thing that was asked for.
      if (children.length > 0 || all(groupPath.toLowerCase())) {
        const group: SidebarGroupModel = {
          ...item.group,
          collapsed: false,
          items: children,
          tabs: children.flatMap((child) => (child.kind === "tab" ? [child.tab] : [])),
        };
        out.push({ kind: "group", group });
      }
    }
    return out;
  };

  return { items: walk(items, ""), tabHits, paneHits, targets };
}
