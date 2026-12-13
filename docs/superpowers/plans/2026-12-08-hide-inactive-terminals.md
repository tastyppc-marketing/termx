# Hide Inactive Terminals Implementation Plan

> **For agentic workers:** execute task by task, test first. Steps use checkbox (`- [ ]`) syntax for tracking. **There are no commit steps in this plan** — see Global Constraints.

**Goal:** One button at the top of the side rail's Terminals list that hides every tab with no running terminal, and shows them again.

**Architecture:** A pure function (`railInactive.ts`) names the tab and group ids to hide. `Sidebar.tsx` skips those rows at render time while every drawn row keeps its true index among its container's items, so drag-and-drop keeps speaking real positions. The on/off choice is one optional boolean in `ui_state_v1.json`, wired through `App.tsx` exactly like `hostsCollapsed`.

**Tech Stack:** React 19, TypeScript 6, Vitest 4 + jsdom. UI only: no Rust, no host, no protocol change.

**Spec:** `docs/superpowers/specs/2026-12-08-hide-inactive-terminals-design.md` (read it first).

## Global Constraints

- Work tree: `C:\Dev\TermX\.worktrees\try-both`. All paths below are relative to it. Run npm/npx from `ui\`.
- This tree holds other features' uncommitted work (26 staged files, 6 untracked). **Never run** `git add`, `git commit`, `git stash`, `git checkout`, `git restore`, `git reset`, `git clean`, `git apply`. Read-only git (`status`, `diff`, `log`) is fine. Leave this feature's changes unstaged, so `git diff` shows this feature and nothing else.
- Do not run `tauri build`, `cargo`, `npm run build`, `npm ci` or `npm install`. Do not touch `C:\Dev\TermX\dist-portable`, any other worktree, or any running TermX process.
- The machine is short of memory. Run only the narrow vitest commands given in each task, always with `--maxWorkers=2`. Never run the bare full suite.
- "Inactive" is the word, in code and in UI copy. Never "sleep" / "sleeping" (that is `terminal/sleep.ts`, a different feature).
- Exact UI copy: `Hide inactive (N)` and `Show inactive (N)`; with N = 0 the label is `Hide inactive` / `Show inactive` with no parentheses.
- With the new `inactive` prop omitted, `Sidebar` must render and behave exactly as it does today. No existing test may need a change.
- Existing code style: `///` doc comments on values inside components, `/** */` on exports, comments say why, not what. No em dashes needed in new copy.

## Review Focus

Failure modes the spec implies that are most likely to bite. Each has its test in the task that owns the code.

1. Dragging a row while others are hidden: the drop must land beside the visible neighbour. Rows keep TRUE container indices (Task 3, test "keeps true drop indices").
2. A terminal exits while hiding is on: its row leaves and the count rises, with no stale selection or focus pointing at a row that is gone (Task 3, tests "a tab that dies…" and "keyboard focus…").
3. The tab on screen is itself inactive: it stays; moving off it hides it (Task 1 "never hides the active tab", Task 3 "the active tab stays").
4. Searching while hiding: search reaches hidden rows, the button is disabled meanwhile, clearing the search hides them again (Task 3, test "search looks through hidden rows").
5. Groups: all-inactive group hides, even collapsed; an empty group stays; a group holding one live tab stays and its count shows what is visible (Task 1 group tests, Task 3 "group count").

---

### Task 1: The pure filter

**Files:**
- Create: `ui/src/sidebar/railInactive.ts`
- Test: `ui/src/sidebar/__tests__/railInactive.test.ts`

**Interfaces:**
- Consumes: `SidebarItemModel`, `SidebarTabModel` from `ui/src/workspace/WorkspaceController.ts` (type-only import, the way `railSearch.ts` does it).
- Produces:

```ts
/** A tab with no running terminal: the rows the rail greys out and badges "Exited". */
export function isInactiveTab(tab: SidebarTabModel): boolean; // status "dead" | "missing"

export interface InactiveRail {
  /** Every inactive tab except the active one. Its size is the number on the button. */
  readonly hiddenTabIds: ReadonlySet<string>;
  /** Groups left with nothing to show: at least one child, and every child hidden. */
  readonly hiddenGroupIds: ReadonlySet<string>;
}

export function inactiveRail(
  items: readonly SidebarItemModel[],
  activeTabId: string | null,
): InactiveRail;
```

A child is hidden when it is a tab in `hiddenTabIds` or a group in `hiddenGroupIds` (recursive, bottom-up). `collapsed` plays no part. The input is never mutated.

- [ ] **Step 1: Write the failing tests** in `railInactive.test.ts`. Build fixtures with small local `tab(id, status)` / `group(id, items)` helpers (see `railSearch.test.ts` for the model shapes). Cases, each its own `it`:

| Test name | Rail | Expect |
|---|---|---|
| hides dead and missing tabs, keeps live and attach_error | root: a(dead) b(missing) c(live) d(attach_error), active c | `hiddenTabIds` = {a, b}; `hiddenGroupIds` empty |
| never hides the active tab | root: a(dead) b(dead), active a | `hiddenTabIds` = {b} |
| hides a group whose tabs are all inactive | G[a(dead), b(missing)], c(live), active c | tabs {a, b}; groups {G} |
| keeps a group that holds a live tab | G[a(dead), b(live)], active null | tabs {a}; groups empty |
| keeps a group that holds the active tab even when it is inactive | G[a(dead)], active a | tabs empty; groups empty |
| keeps a group that was already empty | G[] , a(dead), active null | tabs {a}; groups empty |
| hides nested groups bottom-up | Outer[Inner[a(dead)]], active null | groups {Outer, Inner} |
| keeps a parent whose other subgroup is merely empty | Outer[Inner[a(dead)], Empty[]], active null | groups {Inner} only |
| ignores collapsed state | G(collapsed)[a(dead)], H(collapsed)[b(live)], active null | groups {G} |
| returns empty sets for an empty rail and leaves the input untouched | [] ; and a deep-frozen copy of the first fixture | both sets empty; no throw on the frozen input |
| isInactiveTab reads only status | one tab per status | true for dead and missing, false for live and attach_error |

- [ ] **Step 2: Run** `npx vitest run src/sidebar/__tests__/railInactive.test.ts --maxWorkers=2` — expect FAIL (module not found).
- [ ] **Step 3: Implement** `railInactive.ts`: one recursive walk returning whether each item is hidden. File header comment in the style of `railSearch.ts` (what it is for, the active-tab and empty-group rules, "pure module").
- [ ] **Step 4: Run** the same command — expect PASS (11 tests).

### Task 2: Remember the choice

**Files:**
- Modify: `ui/src/workspace/uiState.ts` (field next to `hostsCollapsed` in `UiStateV1`; parser next to `parseHostsCollapsed`; setter next to `setHostsCollapsed`; one line each in `parseUiState`'s locals and its return spread)
- Test: `ui/src/workspace/__tests__/uiStateHideInactiveTabs.test.ts`

**Interfaces:**
- Produces:

```ts
// UiStateV1
/** Side rail "Hide inactive": tabs with no running terminal are hidden. Only `true` is ever stored, like `hostsCollapsed`. */
readonly hideInactiveTabs?: boolean;

/** Same-ref when nothing changed; turning it off DELETES the field. */
export function setHideInactiveTabs(state: UiStateV1, hide: boolean): UiStateV1;
```

- [ ] **Step 1: Write the failing tests** by mirroring `ui/src/workspace/__tests__/uiStateHostsCollapsed.test.ts` case for case with `hideInactiveTabs` / `setHideInactiveTabs` (absent by default and after a round-trip; `true` round-trips beside other fields; anything but a literal `true` is dropped; setter is same-ref when unchanged, stores `true`, deletes on `false`, keeps unrelated fields including `hostsCollapsed` and `minimizedPanes`).
- [ ] **Step 2: Run** `npx vitest run src/workspace/__tests__/uiStateHideInactiveTabs.test.ts --maxWorkers=2` — expect FAIL.
- [ ] **Step 3: Implement**, copying the `hostsCollapsed` shape exactly.
- [ ] **Step 4: Run** `npx vitest run src/workspace/__tests__/uiStateHideInactiveTabs.test.ts src/workspace/__tests__/uiStateHostsCollapsed.test.ts src/workspace/__tests__/uiState.test.ts src/workspace/__tests__/uiStateMinimizedPanes.test.ts --maxWorkers=2` — expect PASS.

### Task 3: The rail

**Files:**
- Modify: `ui/src/sidebar/Sidebar.tsx`
- Modify: `ui/src/sidebar/Sidebar.css` (new block directly after the `.rail-search…` rules)
- Test: `ui/src/sidebar/__tests__/SidebarInactive.test.tsx` (model the harness and fixtures on `SidebarSearch.test.tsx`)

**Interfaces:**
- Consumes: `inactiveRail` (Task 1).
- Produces:

```ts
/** "Hide inactive" (hide-inactive design). Omitted = the feature is off: no button, nothing hidden. */
export interface SidebarInactive {
  /** True while tabs with no running terminal are hidden from the rail. */
  hidden: boolean;
  onToggle(hidden: boolean): void;
}
// SidebarProps
inactive?: SidebarInactive;
```

**Behaviour to build in `Sidebar.tsx`:**

- `inactiveView = useMemo(() => inactiveRail(snapshot.rootItems, snapshot.activeTabId), …)`. Hiding applies only when `inactive?.hidden === true && search === null`; otherwise both hidden sets are empty (use one module-level empty set so identities stay stable).
- `renderItems` keeps `items.map((item, index) => …)` and returns `null` for a hidden item. The `index` passed to `renderTab` / `renderGroup` must stay the position in the ORIGINAL `items` array. Do not filter the array first. `data-drop-index={group.items.length}`, `data-drop-tab-count` and the root's `data-drop-index={snapshot.rootItems.length}` stay as they are.
- The `visibleTabs` walk also skips hidden tabs and hidden groups (add the sets to its deps). Selection pruning, the roving tabindex effect and ArrowUp/ArrowDown all read `visibleTabIds`, so they follow.
- Group count badge (`sidebar-group__count`): the number of the group's children that are not hidden.
- Root `data-empty`: `"true"` when no root row is drawn.
- The button: first child of the Terminals-mode fragment, immediately BEFORE `<RailSearchBox … />`, rendered only when the `inactive` prop is present:

```tsx
<div className="rail-inactive">
  <button
    type="button"
    className="rail-inactive__toggle"
    data-testid="rail-inactive-toggle"
    aria-pressed={inactive.hidden}
    disabled={search !== null || (count === 0 && !inactive.hidden)}
    title={…}
    onClick={() => inactive.onToggle(!inactive.hidden)}
  >
    {label}
  </button>
</div>
```

  `count` = `inactiveView.hiddenTabIds.size` (computed whether or not hiding is on). `label` per Global Constraints. `title`: search running → `Search looks through every terminal, hidden ones included`; count 0 and not hidden → `No inactive terminals`; hidden → `Show the terminals that are not running`; otherwise → `Hide the terminals that are not running`.

  Correction after the first build (2026-12-08): the first version of this plan disabled the button whenever the count was 0. With hiding ON that left it pressed and unclickable once every inactive tab had been resumed, so the rule became "disabled at 0 only while hiding is off". Test: `stays clickable while hiding is on even when nothing is inactive`.

**CSS** (reuse the rail's tokens; the pressed state mirrors `.sidebar__mode--active` in `conversations/ConversationsRail.css` so "a filter is on" is visible at a glance):

```css
.rail-inactive { display: flex; flex: 0 0 auto; margin: 6px 8px 0; }
.rail-inactive__toggle {
  min-height: 24px; flex: 1 1 auto; padding: 0 8px;
  color: var(--sidebar-muted); background: transparent;
  border: 1px solid transparent; border-radius: var(--radius);
  cursor: pointer; font: inherit; font-size: 11px; font-weight: 600;
  letter-spacing: 0.03em; text-align: left;
}
.rail-inactive__toggle:hover:not(:disabled) { color: var(--sidebar-text); background: color-mix(in srgb, var(--fg) 4%, transparent); }
.rail-inactive__toggle[aria-pressed="true"] { color: var(--sidebar-text); background: var(--sidebar-raised); border-color: color-mix(in srgb, var(--accent) 20%, transparent); }
.rail-inactive__toggle:disabled { opacity: 0.5; cursor: default; }
```

- [ ] **Step 1: Write the failing tests** in `SidebarInactive.test.tsx`. Shared fixture — root items in this order: `tab-old` (dead), group `g-client` [`tab-c-dead` (missing), `tab-c-live` (live)], group `g-gone` (collapsed) [`tab-g1` (dead), `tab-g2` (dead)], group `g-empty` [], `tab-live` (live, active), `tab-old2` (dead). Row presence is `container.querySelector("[data-tab-id='…']")` / `[data-group-id='…']`. Tests:

| Test name | Do | Assert |
|---|---|---|
| draws no button and hides nothing without the prop | render without `inactive` | no `[data-testid='rail-inactive-toggle']`; the 5 tab rows outside collapsed `g-gone` are all present, as today |
| offers to hide while everything is shown | `inactive={{hidden:false,…}}` | button text `Hide inactive (5)`, `aria-pressed="false"`, enabled; every row still drawn |
| asks the owner to flip, and does not hide by itself | click the button | `onToggle` called once with `true`; rows unchanged (the prop drives it) |
| hides inactive tabs and the groups they emptied | `hidden:true` | text `Show inactive (5)`, `aria-pressed="true"`; absent: `tab-old`, `tab-c-dead`, `tab-old2`, group `g-gone`; present: `tab-c-live`, `tab-live`, groups `g-client`, `g-empty` |
| the active tab stays even when it is inactive | `hidden:true`, `activeTabId: "tab-old"` | `tab-old` row present; text `Show inactive (4)` |
| keeps true drop indices | `hidden:true` | `tab-live` row `data-drop-index="4"`; `g-client` header `data-drop-index="1"`; `tab-c-live` row `data-drop-index="1"`; root container `data-drop-index="6"`; `g-client` tab container `data-drop-index="2"` |
| group count shows what is visible | `hidden:true` then `hidden:false` | `g-client` count text `1`, then `2` |
| a tab that dies while hidden leaves and is counted | `hidden:true`, re-render with `tab-c-live` now `dead` | `tab-c-live` and group `g-client` absent; text `Show inactive (6)` |
| keyboard focus never points at a hidden row | `hidden:false` → focus `tab-old2` row → re-render `hidden:true` | exactly one `[role='tab'][tabindex='0']` exists and it is a drawn row (`tab-live`) |
| search looks through hidden rows | `hidden:true`, type `old` in `[data-testid='rail-search-input']` | `tab-old` and `tab-old2` rows present; button `disabled`; clear the query → both rows absent again, button enabled |
| disables the button when nothing is inactive | all tabs live, `hidden:false` | text `Hide inactive`, `disabled`, title `No inactive terminals` |
| leaves Saved and Hosts alone | `hidden:true` with a `saved` prop holding one entry | the saved row is still drawn |

- [ ] **Step 2: Run** `npx vitest run src/sidebar/__tests__/SidebarInactive.test.tsx --maxWorkers=2` — expect FAIL (prop/button missing).
- [ ] **Step 3: Implement** the behaviour and CSS above.
- [ ] **Step 4: Run** `npx vitest run src/sidebar --maxWorkers=2` — expect every sidebar file to PASS, with zero edits to pre-existing test files.

### Task 4: Wire it into the app

**Files:**
- Modify: `ui/src/App.tsx` (import `setHideInactiveTabs`; a `sidebarInactive` memo beside `sidebarHosts`; one `inactive={sidebarInactive}` prop on `<Sidebar>`)
- Test: `ui/src/__tests__/App.hideInactive.test.tsx` (build on `ui/src/__tests__/fixtureWorkspace.ts` the way `App.sshHosts.test.tsx` / `App.savedSessions.test.tsx` do; pick whichever harness already gives a workspace with a dead tab or lets a session be marked not alive)

**Interfaces:**
- Consumes: `SidebarInactive` (Task 3), `setHideInactiveTabs` and `UiStateV1.hideInactiveTabs` (Task 2).
- Produces: `hidden: uiSnapshot.hideInactiveTabs === true`, `onToggle: (hidden) => uiStateStore.update((current) => setHideInactiveTabs(current, hidden))`, memoised on `[uiSnapshot.hideInactiveTabs, uiStateStore]`.

- [ ] **Step 1: Write the failing tests:** (a) with a workspace holding one live tab (active) and one dead tab, the button reads `Hide inactive (1)`; clicking it removes the dead tab's row, flips the text to `Show inactive (1)`, and the persisted ui state (the store snapshot or the written `ui_state_v1.json`, whichever the harness exposes) has `hideInactiveTabs: true`; (b) booting with a stored ui state of `hideInactiveTabs: true` starts with the dead row absent.
- [ ] **Step 2: Run** `npx vitest run src/__tests__/App.hideInactive.test.tsx --maxWorkers=2` — expect FAIL.
- [ ] **Step 3: Implement** the three edits in `App.tsx`.
- [ ] **Step 4: Run** the same command — expect PASS.

### Task 5: Verify the whole change

- [ ] **Step 1:** `npx tsc --noEmit -p tsconfig.app.json` and `npx tsc --noEmit -p tsconfig.json` (from `ui\`) — both clean.
- [ ] **Step 2:** `npx vitest run src/sidebar src/workspace/__tests__/uiStateHideInactiveTabs.test.ts src/workspace/__tests__/uiStateHostsCollapsed.test.ts src/workspace/__tests__/uiState.test.ts src/__tests__/App.hideInactive.test.tsx src/__tests__/App.workspace.test.tsx src/__tests__/App.savedSessions.test.tsx src/__tests__/App.sshHosts.test.tsx --maxWorkers=2` — all PASS.
- [ ] **Step 3:** `git status --short` and `git diff --stat` from the tree root. Expect unstaged changes in exactly `ui/src/App.tsx`, `ui/src/sidebar/Sidebar.tsx`, `ui/src/sidebar/Sidebar.css`, `ui/src/workspace/uiState.ts` (those four show `MM`), and exactly five new untracked source files: `railInactive.ts` and the four new test files (plus the two docs). The ` M` rows that were already there for `ui/src-tauri/Cargo.toml`, `ui/src-tauri/permissions/autogenerated/*` and the `deriveTokens` snapshot are line-ending phantoms; leave them. Anything else changed is a mistake to undo by hand (never with git).
