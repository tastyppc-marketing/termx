/**
 * The window's bottom bar: a taskbar row of minimized panes over the status
 * bar (Michael: "make that window bar permanent, with me being able to
 * right-click it and hide it").
 *
 * Everything about how it looks lives in settings, and every switch is one
 * right-click away on the bar itself: hide the item under the pointer, turn
 * any row or item back on, flip auto-hide. Auto-hide slides the bar off the
 * bottom edge when it is left alone and brings it back OVER the terminal when
 * the pointer reaches the edge or the wheel scrolls down there, so the
 * terminal never reflows each time the bar comes and goes.
 */

import {
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  STATUS_BAR_ITEMS,
  type StatusBarItem,
  type TermxSettings,
} from "../settings/settings";
import { ContextMenu, type MenuPoint } from "../sidebar/ContextMenu";
import { paneActivityLabel, type PaneActivityModel } from "../workspace/paneActivity";
import { StatusBar, type StatusBarProps } from "./StatusBar";
import { STATUS_BAR_ITEM_LABELS, withItemHidden } from "./statusBarItems";
import "./BottomBar.css";

/** How close to the window's bottom edge the pointer must come to reveal the bar. */
export const REVEAL_EDGE_PX = 6;
/** How far up from the bottom edge a scroll down still reveals the bar. */
export const REVEAL_SCROLL_ZONE_PX = 96;

export interface TaskbarChip {
  tabId: string;
  sessionId: number;
  /** The pane's own name, as its header shows it. */
  label: string;
  /** The tab it lives in, shown before the label when the taskbar lists every tab. */
  tabTitle: string | null;
  activity: PaneActivityModel | undefined;
}

export type BottomBarSettings = Pick<
  TermxSettings,
  | "bottomBar"
  | "bottomBarHideDelay"
  | "bottomBarRevealEdge"
  | "bottomBarRevealScroll"
  | "taskbar"
  | "statusBar"
  | "statusBarHiddenItems"
>;

export interface BottomBarProps {
  settings: BottomBarSettings;
  onChange(patch: Partial<TermxSettings>): void;
  onOpenSettings(): void;
  chips: readonly TaskbarChip[];
  onRestore(chip: TaskbarChip): void;
  /**
   * Bumped each time the bar should show itself for a moment: a pane was just
   * minimized, and an auto-hidden bar shows where it went.
   */
  peekSeq?: number;
  /** Everything the status bar row shows; its hidden items come from `settings`. */
  status: Omit<StatusBarProps, "hiddenItems">;
}

type MenuTarget = StatusBarItem | "taskbar" | null;

export function BottomBar({
  settings,
  onChange,
  onOpenSettings,
  chips,
  onRestore,
  peekSeq,
  status,
}: BottomBarProps) {
  const auto = settings.bottomBar === "auto";
  const delayMs = settings.bottomBarHideDelay * 1000;
  const [away, setAway] = useState(false);
  const [menu, setMenu] = useState<{ point: MenuPoint; target: MenuTarget } | null>(null);
  // What is keeping an auto-hiding bar up right now. Refs, not state: they
  // only decide whether the next timer starts, never what renders.
  const holdRef = useRef({ pointer: false, focus: false, menu: false });
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const scheduleHide = useCallback(() => {
    clearTimer();
    const hold = holdRef.current;
    if (!auto || hold.pointer || hold.focus || hold.menu) {
      return;
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setAway(true);
    }, delayMs);
  }, [auto, delayMs]);

  const reveal = useCallback(() => {
    setAway(false);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => {
    if (!auto) {
      clearTimer();
      setAway(false);
      return;
    }
    scheduleHide();
    return clearTimer;
  }, [auto, scheduleHide]);

  const firstPeekRef = useRef(peekSeq);
  useEffect(() => {
    if (peekSeq === undefined || peekSeq === firstPeekRef.current) {
      return;
    }
    firstPeekRef.current = peekSeq;
    if (auto) {
      reveal();
    }
    // Only a NEW peek shows the bar; a settings change re-running this must not.
  }, [peekSeq]);

  useEffect(() => {
    if (!auto || !away) {
      return;
    }
    // Window capture: a terminal under the pointer never gets to swallow these.
    const onMove = (event: PointerEvent) => {
      if (settings.bottomBarRevealEdge && event.clientY >= window.innerHeight - REVEAL_EDGE_PX) {
        reveal();
      }
    };
    const onWheel = (event: WheelEvent) => {
      if (
        settings.bottomBarRevealScroll &&
        event.deltaY > 0 &&
        event.clientY >= window.innerHeight - REVEAL_SCROLL_ZONE_PX
      ) {
        reveal();
      }
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("wheel", onWheel, { capture: true, passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("wheel", onWheel, true);
    };
  }, [auto, away, reveal, settings.bottomBarRevealEdge, settings.bottomBarRevealScroll]);

  if (settings.bottomBar === "hidden" || (!settings.taskbar && !settings.statusBar)) {
    return null;
  }

  const hidden = auto && away;
  const hold = (key: "pointer" | "focus" | "menu", on: boolean) => {
    holdRef.current[key] = on;
    if (on) {
      clearTimer();
    } else {
      scheduleHide();
    }
  };

  const openMenu = (event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
    const element = event.target instanceof Element ? event.target : null;
    const item = element?.closest<HTMLElement>("[data-status-item]")?.dataset.statusItem;
    const target: MenuTarget = isStatusBarItem(item)
      ? item
      : element?.closest("[data-bar-part='taskbar']")
        ? "taskbar"
        : null;
    hold("menu", true);
    setMenu({ point: { x: event.clientX, y: event.clientY }, target });
  };

  const closeMenu = () => {
    setMenu(null);
    hold("menu", false);
  };

  const run = (patch: Partial<TermxSettings>) => {
    closeMenu();
    onChange(patch);
  };

  const hiddenItems = settings.statusBarHiddenItems;
  const itemShown = (item: StatusBarItem) => settings.statusBar && !hiddenItems.includes(item);

  return (
    <>
      <div
        className={`bottom-bar${auto ? " bottom-bar--auto" : ""}${hidden ? " bottom-bar--away" : ""}`}
        data-testid="bottom-bar"
        data-away={hidden || undefined}
        aria-hidden={hidden || undefined}
        inert={hidden}
        onContextMenu={openMenu}
        onPointerEnter={() => hold("pointer", true)}
        onPointerLeave={() => hold("pointer", false)}
        onFocus={() => hold("focus", true)}
        onBlur={(event: ReactFocusEvent<HTMLDivElement>) => {
          if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
            hold("focus", false);
          }
        }}
      >
        {settings.taskbar ? (
          <div
            className="taskbar"
            role="toolbar"
            aria-label="Minimized panes"
            data-bar-part="taskbar"
            data-testid="taskbar"
          >
            <span className="taskbar__label">Minimized</span>
            {chips.length === 0 ? (
              <span className="taskbar__empty">
                Nothing minimized. The − on a split pane&apos;s header parks it here.
              </span>
            ) : (
              chips.map((chip) => {
                const state = paneActivityLabel(chip.activity);
                const name = chip.tabTitle ? `${chip.tabTitle} › ${chip.label}` : chip.label;
                return (
                  <button
                    key={chip.sessionId}
                    type="button"
                    className="taskbar__chip"
                    data-testid={`taskbar-chip-${chip.sessionId}`}
                    aria-label={`Restore ${name} — ${state}`}
                    title={`Restore ${name} — ${state}`}
                    onClick={() => onRestore(chip)}
                  >
                    <span
                      className="taskbar__activity"
                      data-activity={chip.activity?.activity ?? "idle"}
                      aria-hidden="true"
                    />
                    {chip.tabTitle ? <span className="taskbar__tab">{chip.tabTitle} ›</span> : null}
                    <span className="taskbar__name">{chip.label}</span>
                    {chip.activity?.activity === "attention" ? (
                      <span className="taskbar__finished">{state.replace(" — needs a look", "")}</span>
                    ) : null}
                    <span aria-hidden="true">↗</span>
                  </button>
                );
              })
            )}
          </div>
        ) : null}
        {settings.statusBar ? <StatusBar {...status} hiddenItems={hiddenItems} /> : null}
      </div>
      {hidden ? (
        <div
          className="bottom-bar__edge"
          data-testid="bottom-bar-edge"
          aria-hidden="true"
          onPointerEnter={() => {
            if (settings.bottomBarRevealEdge) reveal();
          }}
        />
      ) : null}
      {menu ? (
        <ContextMenu label="Bottom bar" point={menu.point} onClose={closeMenu}>
          {menu.target === "taskbar" ? (
            <button type="button" role="menuitem" onClick={() => run({ taskbar: false })}>
              Hide the taskbar
            </button>
          ) : menu.target !== null ? (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                run({ statusBarHiddenItems: withItemHidden(hiddenItems, menu.target as StatusBarItem, true) })}
            >
              Hide “{STATUS_BAR_ITEM_LABELS[menu.target]}”
            </button>
          ) : null}
          {menu.target !== null ? <div className="context-menu__separator" role="separator" /> : null}
          <CheckItem label="Taskbar" on={settings.taskbar} onToggle={() => run({ taskbar: !settings.taskbar })} />
          <CheckItem label="Status bar" on={settings.statusBar} onToggle={() => run({ statusBar: !settings.statusBar })} />
          <div className="context-menu__separator" role="separator" />
          {STATUS_BAR_ITEMS.map((item) => (
            <CheckItem
              key={item}
              label={STATUS_BAR_ITEM_LABELS[item]}
              on={itemShown(item)}
              onToggle={() =>
                run(
                  itemShown(item)
                    ? { statusBarHiddenItems: withItemHidden(hiddenItems, item, true) }
                    // Showing an item on a hidden status bar shows the bar too:
                    // the click has to visibly do what it says.
                    : { statusBar: true, statusBarHiddenItems: withItemHidden(hiddenItems, item, false) },
                )}
            />
          ))}
          <div className="context-menu__separator" role="separator" />
          <CheckItem
            label="Auto-hide"
            on={auto}
            onToggle={() => run({ bottomBar: auto ? "always" : "auto" })}
          />
          <button type="button" role="menuitem" onClick={() => run({ bottomBar: "hidden" })}>
            Hide the bottom bar
          </button>
          <div className="context-menu__separator" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              closeMenu();
              onOpenSettings();
            }}
          >
            Bottom bar settings…
          </button>
        </ContextMenu>
      ) : null}
    </>
  );
}

function CheckItem({ label, on, onToggle }: { label: string; on: boolean; onToggle(): void }) {
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={on} onClick={onToggle}>
      <span className="context-menu__check" aria-hidden="true">{on ? "✓" : ""}</span>
      {label}
    </button>
  );
}

function isStatusBarItem(value: string | undefined): value is StatusBarItem {
  return (STATUS_BAR_ITEMS as readonly (string | undefined)[]).includes(value);
}
