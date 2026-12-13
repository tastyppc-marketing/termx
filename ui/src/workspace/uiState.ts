/**
 * Machine-written UI state (`ui_state_v1.json`): scope paths + recent
 * folders. Distinct from user settings — this file is ours to overwrite, but
 * parsing is still per-field tolerant so a corrupt file degrades to empty
 * state instead of crashing the workspace.
 *
 * CD reports arrive on every shell prompt, so the store deduplicates by
 * reference (pure updaters return the same object for no-ops) and debounces
 * disk writes.
 */

import { DEFAULT_TRAYS, type TrayId } from "../actions/registry";
import {
  DEFAULT_CHAT_DENSITY,
  DEFAULT_CHAT_SHOW_THINKING,
  DEFAULT_CHAT_VIEW_MODE,
  parseChatDensity,
  parseChatShowThinking,
  parseChatViewMode,
} from "../chat/chatDefaults";
import type { SlashCommand } from "../chat/slashCommands";
import type { ChatDensity, ChatViewMode } from "../chat/types";
import type { ViewerGeometry } from "../viewer/viewerState";
import { EMPTY_SCOPE_PATHS, type ScopePathsState } from "./scopePaths";

export const RECENT_FOLDERS_CAP = 50;

/**
 * A pane's chat view state (chat-view spec §1), keyed by host session id.
 * Machine-written like the rest of this file, and deliberately NOT part of
 * `layout_v2` — flipping a pane into chat is not a layout change.
 */
/**
 * The conversation a pane was last known to be running (auto-reveal spec §5).
 *
 * Persisted so the Chat button cannot vanish: live linkage re-derives itself
 * from a directory scan on every store update, and one failed derivation used
 * to leave the pane looking like it had never had a conversation at all. A
 * remembered link is the fallback. A stored `filePath` that no longer exists
 * surfaces as the chat's ordinary "transcript could not be read" state — a
 * visible dead end beats a button that disappeared.
 */
export interface ChatPaneLink {
  readonly provider: "claude" | "codex";
  readonly id: string;
  readonly filePath: string;
  readonly title: string;
}

export interface ChatPaneState {
  mode: ChatViewMode;
  density: ChatDensity;
  /** Reasoning rows start open. Independent of `density`, which is tools-only. */
  showThinking: boolean;
  /** Absent for every pane that has never resolved a conversation. */
  link?: ChatPaneLink;
}

/**
 * One tracked ssh pane (ssh-sessions spec §2), keyed by host session id: which
 * config alias it is connected to, plus the conversation its remote watcher
 * last reported. Only TermX-launched connections are tracked, so a pane without
 * an entry here is an ordinary local pane — including one where the user typed
 * `ssh` by hand.
 */
export interface SshPaneState {
  /** `~/.ssh/config` alias; the config itself stays the source of truth. */
  host: string;
  capturedProvider?: "claude" | "codex";
  capturedId?: string;
}

export interface UiStateV1 {
  readonly scopePaths: ScopePathsState;
  readonly recentFolders: readonly string[];
  /**
   * Per-tray chip order (spec §14). Absent — or unparseable — means "use the
   * registry defaults"; a tray missing from the record falls back on its own.
   */
  readonly trayChips?: Partial<Record<TrayId, readonly string[]>>;
  /** Native viewer placement and visibility. Absent means the viewer defaults. */
  readonly viewerGeometry?: ViewerGeometry;
  /**
   * Sidebar width in px (polish P5). Absent — or unusable — means
   * `DEFAULT_SIDEBAR_WIDTH`; stored values are clamped to
   * [`MIN_SIDEBAR_WIDTH`, `MAX_SIDEBAR_WIDTH`] on parse AND on write, so a
   * hand-edited file can never wedge the sidebar off screen.
   */
  readonly sidebarWidth?: number;
  /**
   * Per-pane chat view state, keyed by session id. Absent — or unparseable —
   * means every pane starts on the defaults from `chatDefaults.ts`.
   */
  readonly chatPanes?: Readonly<Record<string, ChatPaneState>>;
  /**
   * Tracked ssh panes, keyed by session id. Absent — or unparseable — means no
   * pane is remembered as an ssh session, which is exactly the state a machine
   * that has never connected to one is in.
   */
  readonly sshPanes?: Readonly<Record<string, SshPaneState>>;
  /**
   * Slash commands learned from claude's own menu (chat v3 spec §2). Absent —
   * or unparseable — means the palette opens on `SEED_COMMANDS`, which is also
   * the state of a machine that has never opened it.
   */
  readonly slashCommands?: readonly SlashCommand[];
  /**
   * Sidebar "Hosts" section folded away. Only `true` is ever stored: expanded
   * is the default AND the shape of a machine that has never touched the
   * header, so "expanded" round-trips as an absent field rather than a stored
   * `false`.
   */
  readonly hostsCollapsed?: boolean;
  /** Side rail "Hide inactive": tabs with no running terminal are hidden. Only `true` is ever stored, like `hostsCollapsed`. */
  readonly hideInactiveTabs?: boolean;
  /**
   * What the updater remembers across launches. Absent — or unparseable —
   * means nothing is snoozed and no host restart is owed, which is the state
   * of a fresh install. Each field is parsed on its own; an empty record is
   * dropped rather than stored.
   */
  readonly updates?: UpdatesState;
  /**
   * Host session ids of the panes left minimized, so they come back minimized
   * after a restart (sessions outlive the window, and so do their ids). Absent
   * means none; ids whose pane is gone are simply never matched.
   */
  readonly minimizedPanes?: readonly number[];
}

export interface UpdatesState {
  /** Epoch ms of the last completed check. */
  readonly lastCheckAt?: number;
  /** The version "Later" was last pressed on; the banner hides it. */
  readonly snoozedVersion?: string;
  /**
   * A host-changing update was installed and the daemon still has to be
   * restarted to finish it. Only `true` is ever stored, like `hostsCollapsed`.
   */
  readonly pendingHostRestart?: boolean;
}

export const MIN_SIDEBAR_WIDTH = 200;
export const MAX_SIDEBAR_WIDTH = 480;
export const DEFAULT_SIDEBAR_WIDTH = 260;

export const DEFAULT_UI_STATE: UiStateV1 = {
  scopePaths: EMPTY_SCOPE_PATHS,
  recentFolders: [],
};

function parsePathRecord(value: unknown): Readonly<Record<string, string>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, path] of Object.entries(value)) {
    if (typeof path === "string" && path.length > 0) {
      result[key] = path;
    }
  }
  return result;
}

/**
 * Tray config is optional: anything that is not an object of known tray ids
 * mapping to string arrays degrades to `undefined` (= registry defaults),
 * and junk entries inside a good array are dropped.
 */
function parseTrayChips(
  value: unknown,
): Partial<Record<TrayId, readonly string[]>> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const result: Partial<Record<TrayId, readonly string[]>> = {};
  let found = false;
  for (const tray of Object.keys(DEFAULT_TRAYS) as TrayId[]) {
    const ids = record[tray];
    if (!Array.isArray(ids)) {
      continue;
    }
    result[tray] = ids.filter(
      (id): id is string => typeof id === "string" && id.length > 0,
    );
    found = true;
  }
  return found ? result : undefined;
}

function parseViewerGeometry(value: unknown): ViewerGeometry | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const dock = record.dock;
  const sizePx = record.sizePx;
  const state = record.state;
  if (
    (dock !== "right" && dock !== "bottom") ||
    typeof sizePx !== "number" ||
    !Number.isFinite(sizePx) ||
    sizePx <= 0 ||
    (state !== "hidden" &&
      state !== "docked" &&
      state !== "overlay" &&
      state !== "tray")
  ) {
    return undefined;
  }
  return { dock, sizePx, state };
}

/** Round and pin a width into the resizable range. */
export function clampSidebarWidth(width: number): number {
  return Math.min(
    Math.max(Math.round(width), MIN_SIDEBAR_WIDTH),
    MAX_SIDEBAR_WIDTH,
  );
}

/**
 * Width is optional: anything that is not a finite number degrades to
 * `undefined` (= the default width), and an out-of-range number is clamped
 * rather than dropped — the user did resize, the file is just stale or edited.
 */
function parseSidebarWidth(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return undefined;
  }
  return clampSidebarWidth(value);
}

/** Providers a stored chat link may name (spec §5). */
const CHAT_LINK_PROVIDERS = ["claude", "codex"] as const;

/**
 * A link is all-or-nothing: every field names something the chat will act on
 * (a provider it dispatches by, a file it opens, a title it shows), so a
 * half-written one is dropped rather than half-trusted. Dropping it costs the
 * sticky button on one pane; keeping it would point the feed at nothing.
 */
function parseChatPaneLink(value: unknown): ChatPaneLink | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const provider = CHAT_LINK_PROVIDERS.find(
    (known) => known === record.provider,
  );
  if (provider === undefined) {
    return undefined;
  }
  const { id, filePath, title } = record;
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    typeof filePath !== "string" ||
    filePath.length === 0 ||
    typeof title !== "string" ||
    title.length === 0
  ) {
    return undefined;
  }
  return { provider, id, filePath, title };
}

/**
 * Chat state is optional per pane and per field: a record whose mode or
 * density is junk keeps whichever half parsed, and a pane with nothing at all
 * disappears entirely rather than persisting an empty object. A link counts as
 * something — it is the whole reason a pane keeps its chat button (spec §5) —
 * so a pane carrying only a link survives on the defaults.
 */
function parseChatPanes(
  value: unknown,
): Readonly<Record<string, ChatPaneState>> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const result: Record<string, ChatPaneState> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const mode = parseChatViewMode(record.mode);
    const density = parseChatDensity(record.density);
    const showThinking = parseChatShowThinking(record.showThinking);
    const link = parseChatPaneLink(record.link);
    if (
      mode === undefined &&
      density === undefined &&
      showThinking === undefined &&
      link === undefined
    ) {
      continue;
    }
    result[key] = {
      mode: mode ?? DEFAULT_CHAT_VIEW_MODE,
      density: density ?? DEFAULT_CHAT_DENSITY,
      showThinking: showThinking ?? DEFAULT_CHAT_SHOW_THINKING,
      ...(link !== undefined ? { link } : {}),
    };
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** Providers a stored capture may name (spec §2). */
const SSH_CAPTURE_PROVIDERS = ["claude", "codex"] as const;

/**
 * Ids are bare tokens — the same rule `resumeCommand` enforces, applied here
 * too because this file is machine-written but hand-editable, and a stored id
 * eventually becomes `claude --resume <id>` in a terminal.
 */
const SSH_CAPTURE_ID_PATTERN = /^[A-Za-z0-9-]+$/;

/**
 * SSH panes are optional per pane: an entry without a usable `host` is dropped
 * entirely (a pane whose host is unknown is not a tracked ssh pane), while an
 * untrustworthy capture degrades away and leaves the pane — losing the id costs
 * a pin's conversation, keeping a bad one would type it into a shell.
 */
function parseSshPanes(
  value: unknown,
): Readonly<Record<string, SshPaneState>> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const result: Record<string, SshPaneState> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }
    const record = entry as Record<string, unknown>;
    if (typeof record.host !== "string" || record.host.length === 0) {
      continue;
    }
    const provider = SSH_CAPTURE_PROVIDERS.find(
      (known) => known === record.capturedProvider,
    );
    const id =
      typeof record.capturedId === "string" &&
      SSH_CAPTURE_ID_PATTERN.test(record.capturedId)
        ? record.capturedId
        : undefined;
    result[key] = {
      host: record.host,
      ...(provider !== undefined && id !== undefined
        ? { capturedProvider: provider, capturedId: id }
        : {}),
    };
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * The cache is written from a screen scrape, so the parse trusts shape and
 * nothing else: a name that is not a nonempty, slash-free string is dropped,
 * because a stored name becomes `/name` in the palette and then a keystroke
 * into a live session. The description is only ever drawn, so any string will
 * do — including the empty one claude leaves on a thin menu row. Nothing
 * usable left means no field, which is the same state as never having learned.
 */
function parseSlashCommands(value: unknown): readonly SlashCommand[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const result: SlashCommand[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }
    const { name, description } = entry as Record<string, unknown>;
    if (
      typeof name !== "string" ||
      name.length === 0 ||
      name.includes("/") ||
      typeof description !== "string"
    ) {
      continue;
    }
    result.push({ name, description });
  }
  return result.length > 0 ? result : undefined;
}

/**
 * Only a literal `true` is a collapse. `false` — from an older file or a hand
 * edit — is the default state written out longhand, so it degrades to the
 * absent field that means the same thing.
 */
function parseHostsCollapsed(value: unknown): boolean | undefined {
  return value === true ? true : undefined;
}

/** Same rule as `parseHostsCollapsed`: a stored `false` is the default written longhand. */
function parseHideInactiveTabs(value: unknown): boolean | undefined {
  return value === true ? true : undefined;
}

const MAX_SNOOZED_VERSION_LENGTH = 32;

/**
 * Per field: `lastCheckAt` must be a finite number, `snoozedVersion` a short
 * non-empty string, `pendingHostRestart` a literal `true`. Anything else drops
 * that field, and a record with nothing left drops as a whole.
 */
function parseUpdates(value: unknown): UpdatesState | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const next: { -readonly [K in keyof UpdatesState]: UpdatesState[K] } = {};
  if (typeof record.lastCheckAt === "number" && Number.isFinite(record.lastCheckAt)) {
    next.lastCheckAt = record.lastCheckAt;
  }
  if (
    typeof record.snoozedVersion === "string" &&
    record.snoozedVersion.length > 0 &&
    record.snoozedVersion.length <= MAX_SNOOZED_VERSION_LENGTH
  ) {
    next.snoozedVersion = record.snoozedVersion;
  }
  if (record.pendingHostRestart === true) {
    next.pendingHostRestart = true;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

/** Drop the `updates` record when a mutation emptied it. */
function withUpdates(state: UiStateV1, updates: UpdatesState): UiStateV1 {
  if (Object.keys(updates).length > 0) {
    return { ...state, updates };
  }
  const next: { -readonly [K in keyof UiStateV1]: UiStateV1[K] } = { ...state };
  delete next.updates;
  return next;
}

/** "Later" on an optional update. Same-ref when that version is already snoozed. */
export function setUpdateSnooze(state: UiStateV1, version: string): UiStateV1 {
  if (state.updates?.snoozedVersion === version) {
    return state;
  }
  return withUpdates(state, { ...state.updates, snoozedVersion: version });
}

/**
 * Mark (or clear) the daemon restart a host-changing install leaves behind.
 * Clearing DELETES the field, the same shape as a machine that never owed one.
 */
export function setPendingHostRestart(state: UiStateV1, pending: boolean): UiStateV1 {
  const current = state.updates?.pendingHostRestart === true;
  if (current === pending) {
    return state;
  }
  const updates: { -readonly [K in keyof UpdatesState]: UpdatesState[K] } = { ...state.updates };
  if (pending) {
    updates.pendingHostRestart = true;
  } else {
    delete updates.pendingHostRestart;
  }
  return withUpdates(state, updates);
}

/**
 * Fold the Hosts section away, or open it again. Expanding DELETES the field
 * rather than storing `false`: both mean the same thing, and the shorter one
 * is the state a fresh machine is in. Same-ref return when nothing changed —
 * the header is a toggle, and re-reporting what is already stored must not
 * schedule a disk write.
 */
export function setHostsCollapsed(
  state: UiStateV1,
  collapsed: boolean,
): UiStateV1 {
  if (!collapsed) {
    if (state.hostsCollapsed === undefined) {
      return state;
    }
    // Spread-then-delete keeps any unrelated fields this state may carry.
    const next: { -readonly [K in keyof UiStateV1]: UiStateV1[K] } = { ...state };
    delete next.hostsCollapsed;
    return next;
  }
  if (state.hostsCollapsed === true) {
    return state;
  }
  return { ...state, hostsCollapsed: true };
}

/**
 * Hide the rail's inactive tabs, or show them again. Same-ref when nothing
 * changed; turning it off DELETES the field, exactly like `setHostsCollapsed`.
 */
export function setHideInactiveTabs(state: UiStateV1, hide: boolean): UiStateV1 {
  if (!hide) {
    if (state.hideInactiveTabs === undefined) {
      return state;
    }
    const next: { -readonly [K in keyof UiStateV1]: UiStateV1[K] } = { ...state };
    delete next.hideInactiveTabs;
    return next;
  }
  if (state.hideInactiveTabs === true) {
    return state;
  }
  return { ...state, hideInactiveTabs: true };
}

/**
 * Store the learned command cache. Compared FIELD-WISE: every learn rebuilds
 * these objects from a fresh parse, so a reference check would schedule a disk
 * write on every sample while the palette is open. An empty list drops the
 * field — that is the "never learned" state, and it round-trips as an absent
 * field. Growing the cache is `mergeCommands`' job; this only stores.
 */
export function setSlashCommands(
  state: UiStateV1,
  commands: readonly SlashCommand[],
): UiStateV1 {
  const current = state.slashCommands;
  if (commands.length === 0) {
    if (current === undefined) {
      return state;
    }
    // Spread-then-delete keeps any unrelated fields this state may carry.
    const next: { -readonly [K in keyof UiStateV1]: UiStateV1[K] } = { ...state };
    delete next.slashCommands;
    return next;
  }
  if (
    current !== undefined &&
    current.length === commands.length &&
    current.every(
      (entry, index) =>
        entry.name === commands[index]?.name &&
        entry.description === commands[index]?.description,
    )
  ) {
    return state;
  }
  return { ...state, slashCommands: [...commands] };
}

/**
 * Store one ssh pane. `null` is the reset sentinel — the pane stopped being an
 * ssh pane (its session is gone) — and the whole field disappears once no pane
 * is tracked. Same-ref return when nothing changed: a capture is re-reported on
 * every agent launch and an unchanged write must not schedule a save.
 */
export function setSshPaneState(
  state: UiStateV1,
  sessionId: string,
  pane: SshPaneState | null,
): UiStateV1 {
  const current = state.sshPanes?.[sessionId];
  if (pane === null) {
    if (current === undefined) {
      return state;
    }
    const rest: Record<string, SshPaneState> = {};
    for (const [key, value] of Object.entries(state.sshPanes ?? {})) {
      if (key !== sessionId) {
        rest[key] = value;
      }
    }
    if (Object.keys(rest).length > 0) {
      return { ...state, sshPanes: rest };
    }
    // Spread-then-delete keeps any unrelated fields this state may carry.
    const next: { -readonly [K in keyof UiStateV1]: UiStateV1[K] } = { ...state };
    delete next.sshPanes;
    return next;
  }
  if (
    current?.host === pane.host &&
    current.capturedProvider === pane.capturedProvider &&
    current.capturedId === pane.capturedId
  ) {
    return state;
  }
  return { ...state, sshPanes: { ...state.sshPanes, [sessionId]: pane } };
}

/**
 * Store one pane's chat state. `null` is the reset sentinel — it drops the
 * pane's key so it falls back on the defaults, and the whole field disappears
 * once no pane is configured. Same-ref return when nothing changed: the pane
 * writes on every flip and an unchanged write must not schedule a save.
 */
export function setChatPaneState(
  state: UiStateV1,
  sessionId: string,
  chat: ChatPaneState | null,
): UiStateV1 {
  const current = state.chatPanes?.[sessionId];
  if (chat === null) {
    if (current === undefined) {
      return state;
    }
    const rest: Record<string, ChatPaneState> = {};
    for (const [key, value] of Object.entries(state.chatPanes ?? {})) {
      if (key !== sessionId) {
        rest[key] = value;
      }
    }
    if (Object.keys(rest).length > 0) {
      return { ...state, chatPanes: rest };
    }
    // Spread-then-delete keeps any unrelated fields this state may carry.
    const next: { -readonly [K in keyof UiStateV1]: UiStateV1[K] } = { ...state };
    delete next.chatPanes;
    return next;
  }
  if (
    current?.mode === chat.mode &&
    current.density === chat.density &&
    current.showThinking === chat.showThinking &&
    sameChatPaneLink(current.link, chat.link)
  ) {
    return state;
  }
  return { ...state, chatPanes: { ...state.chatPanes, [sessionId]: chat } };
}

/**
 * Links are compared FIELD-WISE, never by reference: they are rebuilt from the
 * conversations store on every scan, so a reference check would report a
 * change on every tick — and, worse, a same-ref check on the pane state as a
 * whole would swallow a real handoff to a new transcript (spec §4/§5).
 */
function sameChatPaneLink(
  left: ChatPaneLink | undefined,
  right: ChatPaneLink | undefined,
): boolean {
  if (left === undefined || right === undefined) {
    return left === right;
  }
  return (
    left.provider === right.provider &&
    left.id === right.id &&
    left.filePath === right.filePath &&
    left.title === right.title
  );
}

function parseMinimizedPanes(value: unknown): readonly number[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const ids = normalizeSessionIds(
    value.filter((entry): entry is number => Number.isSafeInteger(entry) && entry >= 0),
  );
  return ids.length > 0 ? ids : undefined;
}

function normalizeSessionIds(ids: readonly number[]): number[] {
  return [...new Set(ids)].sort((left, right) => left - right);
}

/**
 * Remember which panes are minimized. Order-insensitive and same-ref when the
 * set is unchanged, so re-reporting it never schedules a write; an empty set
 * drops the field.
 */
export function setMinimizedPanes(state: UiStateV1, ids: readonly number[]): UiStateV1 {
  const next = normalizeSessionIds(ids);
  const current = state.minimizedPanes ?? [];
  if (next.length === current.length && next.every((id, index) => id === current[index])) {
    return state;
  }
  if (next.length === 0) {
    const copy: { -readonly [K in keyof UiStateV1]: UiStateV1[K] } = { ...state };
    delete copy.minimizedPanes;
    return copy;
  }
  return { ...state, minimizedPanes: next };
}

/** Parse ui-state text (null = missing file). Never throws. */
export function parseUiState(text: string | null): UiStateV1 {
  if (text === null) {
    return DEFAULT_UI_STATE;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return DEFAULT_UI_STATE;
  }
  if (typeof raw !== "object" || raw === null) {
    return DEFAULT_UI_STATE;
  }
  const record = raw as Record<string, unknown>;
  const scopePathsRaw =
    typeof record.scopePaths === "object" && record.scopePaths !== null
      ? (record.scopePaths as Record<string, unknown>)
      : {};
  const recents = Array.isArray(record.recentFolders)
    ? record.recentFolders
        .filter((entry): entry is string => typeof entry === "string" && entry.length > 0)
        .slice(0, RECENT_FOLDERS_CAP)
    : [];
  const trayChips = parseTrayChips(record.trayChips);
  const viewerGeometry = parseViewerGeometry(record.viewerGeometry);
  const sidebarWidth = parseSidebarWidth(record.sidebarWidth);
  const chatPanes = parseChatPanes(record.chatPanes);
  const sshPanes = parseSshPanes(record.sshPanes);
  const slashCommands = parseSlashCommands(record.slashCommands);
  const hostsCollapsed = parseHostsCollapsed(record.hostsCollapsed);
  const hideInactiveTabs = parseHideInactiveTabs(record.hideInactiveTabs);
  const updates = parseUpdates(record.updates);
  const minimizedPanes = parseMinimizedPanes(record.minimizedPanes);
  return {
    scopePaths: {
      seeds: parsePathRecord(scopePathsRaw.seeds),
      active: parsePathRecord(scopePathsRaw.active),
    },
    recentFolders: recents,
    ...(trayChips ? { trayChips } : {}),
    ...(viewerGeometry ? { viewerGeometry } : {}),
    ...(sidebarWidth !== undefined ? { sidebarWidth } : {}),
    ...(chatPanes ? { chatPanes } : {}),
    ...(sshPanes ? { sshPanes } : {}),
    ...(slashCommands ? { slashCommands } : {}),
    ...(hostsCollapsed ? { hostsCollapsed } : {}),
    ...(hideInactiveTabs ? { hideInactiveTabs } : {}),
    ...(updates ? { updates } : {}),
    ...(minimizedPanes ? { minimizedPanes } : {}),
  };
}

export function serializeUiState(state: UiStateV1): string {
  return `${JSON.stringify({ version: 1, ...state }, null, 2)}\n`;
}

/** Move a folder to the front of the MRU. Same-ref when already at head. */
export function touchRecentFolder(state: UiStateV1, path: string): UiStateV1 {
  if (path.length === 0) {
    return state;
  }
  const normalized = path.toLowerCase();
  if (state.recentFolders[0]?.toLowerCase() === normalized) {
    return state;
  }
  const rest = state.recentFolders.filter(
    (entry) => entry.toLowerCase() !== normalized,
  );
  return {
    ...state,
    recentFolders: [path, ...rest].slice(0, RECENT_FOLDERS_CAP),
  };
}

export function updateScopePaths(
  state: UiStateV1,
  update: (paths: ScopePathsState) => ScopePathsState,
): UiStateV1 {
  const next = update(state.scopePaths);
  return next === state.scopePaths ? state : { ...state, scopePaths: next };
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length && left.every((id, index) => id === right[index])
  );
}

/**
 * Write one tray's chip list (spec §14). This is the only correct way to
 * apply a `Tray`/`FeaturesDock` `onConfigure` callback: `null` is the reset
 * sentinel — it deletes that tray's key so `trayChipIds` falls back on
 * `DEFAULT_TRAYS`, and the whole `trayChips` field disappears once no tray is
 * configured (a full "Reset layout" round-trips as an absent field). An empty
 * array is a real configuration ("user emptied this tray"), not a reset.
 * Same-ref return when the stored config already matches.
 */
export function applyTrayConfigure(
  state: UiStateV1,
  tray: TrayId,
  ids: readonly string[] | null,
): UiStateV1 {
  const current = state.trayChips?.[tray];

  if (ids === null) {
    if (current === undefined) {
      return state;
    }
    const rest: Partial<Record<TrayId, readonly string[]>> = {};
    for (const key of Object.keys(state.trayChips ?? {}) as TrayId[]) {
      const value = state.trayChips?.[key];
      if (key !== tray && value !== undefined) {
        rest[key] = value;
      }
    }
    if (Object.keys(rest).length > 0) {
      return { ...state, trayChips: rest };
    }
    // Spread-then-delete keeps any unrelated fields this state may carry.
    const next: { -readonly [K in keyof UiStateV1]: UiStateV1[K] } = { ...state };
    delete next.trayChips;
    return next;
  }

  if (current !== undefined && sameIds(current, ids)) {
    return state;
  }
  return { ...state, trayChips: { ...state.trayChips, [tray]: [...ids] } };
}

/**
 * Store the viewer's placement (spec §12). Same-ref when nothing actually
 * moved: the viewer reports geometry on every surface change, and an
 * unchanged report must not schedule a disk write.
 */
export function setViewerGeometry(
  state: UiStateV1,
  geometry: ViewerGeometry,
): UiStateV1 {
  const current = state.viewerGeometry;
  if (
    current !== undefined &&
    current.dock === geometry.dock &&
    current.sizePx === geometry.sizePx &&
    current.state === geometry.state
  ) {
    return state;
  }
  return { ...state, viewerGeometry: geometry };
}

/**
 * Store the sidebar width (polish P5). `null` is the reset sentinel — the
 * double-click on the drag handle — and deletes the field so the sidebar falls
 * back on `DEFAULT_SIDEBAR_WIDTH`; a number is clamped before it is stored, so
 * the store never holds a width the sidebar would not honour. Same-ref return
 * when nothing changes: a drag reports on every pointer move and an unchanged
 * report must not schedule a disk write. Junk (NaN/Infinity) is ignored rather
 * than treated as a reset — it must never destroy a stored width.
 */
export function setSidebarWidth(
  state: UiStateV1,
  width: number | null,
): UiStateV1 {
  if (width === null) {
    if (state.sidebarWidth === undefined) {
      return state;
    }
    // Spread-then-delete keeps any unrelated fields this state may carry.
    const next: { -readonly [K in keyof UiStateV1]: UiStateV1[K] } = { ...state };
    delete next.sidebarWidth;
    return next;
  }
  if (!Number.isFinite(width)) {
    return state;
  }
  const clamped = clampSidebarWidth(width);
  if (state.sidebarWidth === clamped) {
    return state;
  }
  return { ...state, sidebarWidth: clamped };
}

export interface UiStateStoreOptions {
  initial?: UiStateV1;
  save?: (text: string) => Promise<void>;
  onSaveError?: (error: unknown) => void;
  /** Trailing debounce for disk writes; CD reports fire every prompt. */
  debounceMs?: number;
}

export class UiStateStore {
  private current: UiStateV1;
  private readonly save?: (text: string) => Promise<void>;
  private readonly onSaveError?: (error: unknown) => void;
  private readonly debounceMs: number;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saveChain: Promise<void> = Promise.resolve();

  constructor(options: UiStateStoreOptions = {}) {
    this.current = options.initial ?? DEFAULT_UI_STATE;
    if (options.save) {
      this.save = options.save;
    }
    if (options.onSaveError) {
      this.onSaveError = options.onSaveError;
    }
    this.debounceMs = options.debounceMs ?? 800;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): UiStateV1 => this.current;

  update = (mutation: (state: UiStateV1) => UiStateV1): void => {
    const next = mutation(this.current);
    if (next === this.current) {
      return;
    }
    this.current = next;
    for (const listener of [...this.listeners]) {
      listener();
    }
    this.scheduleSave();
  };

  /** Runs any pending save immediately and awaits the chain. */
  flush = async (): Promise<void> => {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
      this.enqueueSave();
    }
    await this.saveChain;
  };

  private scheduleSave(): void {
    if (!this.save) {
      return;
    }
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.enqueueSave();
    }, this.debounceMs);
  }

  private enqueueSave(): void {
    const save = this.save;
    if (!save) {
      return;
    }
    const text = serializeUiState(this.current);
    this.saveChain = this.saveChain
      .then(() => save(text))
      .catch((error) => {
        this.onSaveError?.(error);
      });
  }
}

/** Load persisted ui state; a failed read yields empty state, never a throw. */
export async function loadUiStateStore(options: {
  read: () => Promise<string | null>;
  save?: (text: string) => Promise<void>;
  onSaveError?: (error: unknown) => void;
  debounceMs?: number;
}): Promise<UiStateStore> {
  let text: string | null = null;
  try {
    text = await options.read();
  } catch {
    text = null;
  }
  return new UiStateStore({
    initial: parseUiState(text),
    ...(options.save ? { save: options.save } : {}),
    ...(options.onSaveError ? { onSaveError: options.onSaveError } : {}),
    ...(options.debounceMs !== undefined ? { debounceMs: options.debounceMs } : {}),
  });
}
