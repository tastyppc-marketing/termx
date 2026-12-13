# Hide Inactive Terminals — Design

Approved by Michael 2026-12-08 (chat). Small change, short design.

## Intent

After a reboot or a daemon restart every tab stays in the side rail, greyed
out and badged "Exited", until it is resumed. On Michael's machine that was
27 of 34 rows. He wants one button that hides those rows and one that brings
them back, so the rail shows what is actually running.

His words: "the terminals that are grayed out. I'd really like if I could
just hide those and have a button at the top, maybe under where it says
Terminals and Conversations ... Just the ones that are grayed out that don't
have an active terminal in there."

## What it does

- **Inactive** = a tab with no running terminal: `SidebarTabModel.status` is
  `"dead"` or `"missing"`. These are exactly the rows the rail already draws
  with `sidebar-tab--ended` and the "Exited" badge. A split tab with one pane
  still running is `"live"` and stays.
- **The button** sits at the top of the Terminals list, directly under the
  Terminals / Conversations switch and above the search box. It reads
  `Hide inactive (27)` while everything is shown and `Show inactive (27)`
  while they are hidden. The number is how many rows the button hides.
- **Hiding is a view filter only.** Nothing is closed, dismissed or deleted.
  Showing again puts every row back where it was, and Resume works as before.
- **A group with nothing left to show hides too.** A group that was already
  empty (no items at all) stays, so "New group" still visibly works.
- **The tab you are on never hides**, even when it has exited. Otherwise the
  pane on screen would have no row in the rail.
- **A terminal that exits while hidden** leaves the list and the count goes
  up by one. A hidden tab that is resumed comes back on its own.
- **Search looks through everything**, hidden rows included. Searching is how
  a hidden terminal is pulled back without un-hiding the lot. The button is
  disabled while a search is running, because the search result ignores it.
- **Reordering still works while rows are hidden.** A dragged row lands next
  to the visible row it was dropped beside.
- **The choice is remembered** across restarts (`ui_state_v1.json`). Default
  is "show everything", so nothing changes until the button is pressed.
- **The Saved list, Hosts list and Conversations mode are untouched.**

## Naming

Michael called this a "sleep function". The code and the UI say **inactive**
instead: "sleeping" already means something else in TermX (spec §13, the zZ
badge on a hidden terminal that is still running, `terminal/sleep.ts`).

## Non-goals

- No menubar row, keyboard shortcut or setting for it. One button.
- No change to Ctrl+Tab style tab cycling; it still walks every tab.
- No change to the Conversations mode (Michael wants that reworked
  separately, later).
- Not real hibernation (stopping a running terminal to free memory). That is
  a different, larger feature.

## Approaches considered

1. **Filter at render time, keep true positions (chosen).** A pure function
   works out which tab and group ids are hidden. The rail skips those rows
   but every row that is drawn keeps its real index among its container's
   items. Drag and drop reads those indices, so reordering keeps working.
2. **Build a filtered copy of the tree**, the way rail search does
   (`searchRail`). Simple, but the copy renumbers the rows, so every drop
   index would be wrong. Search gets away with it by switching drag off; a
   filter that may be on all day cannot.
3. **Filter in `WorkspaceController`'s projection.** Every reader of the
   snapshot would lose the hidden tabs (menus, "Move to" lists, the pane
   area), and the controller would need to know a view preference. Wrong
   layer.

## Constraints

- The work is built on the tree the everyday TermX is built from:
  `C:\Dev\TermX\.worktrees\try-both` (main `03132d8` plus the uncommitted
  rail-search, bottom-bar and render-fix work). The filter has to compose
  with rail search, which lives only there.
- Nothing is committed without Michael asking.

## Left to the builder

Component structure inside `Sidebar.tsx`, CSS details beyond the values in
the plan, and test fixture shape. The plan pins names, copy and behaviour.
