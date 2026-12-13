/**
 * Names for the status bar's hideable items, shared by the bar's right-click
 * menu and the Bottom bar settings section so the two always say the same
 * thing about the same item.
 */

import { STATUS_BAR_ITEMS, type StatusBarItem } from "../settings/settings";

export const STATUS_BAR_ITEM_LABELS: Readonly<Record<StatusBarItem, string>> = {
  cwd: "Folder path",
  openFolder: "Open folder…",
  model: "AI model",
  ssh: "SSH host",
  profile: "Shell",
  version: "TermX version",
  update: "Update status",
};

/** `hidden` with `item` added or removed, kept in render order. */
export function withItemHidden(
  hidden: readonly StatusBarItem[],
  item: StatusBarItem,
  hide: boolean,
): StatusBarItem[] {
  return STATUS_BAR_ITEMS.filter((each) => (each === item ? hide : hidden.includes(each)));
}
