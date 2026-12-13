/**
 * The bottom bar (Michael: "make that window bar permanent, with me being able
 * to right-click it and hide it ... If I'm not using it for a little while,
 * it'll hide ... I scroll down and it pops back up. Then I scroll off of it,
 * and after a second or two, it hides again").
 */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type TermxSettings } from "../../settings/settings";
import {
  BottomBar,
  REVEAL_EDGE_PX,
  type BottomBarProps,
  type BottomBarSettings,
  type TaskbarChip,
} from "../BottomBar";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.replaceChildren();
  vi.useRealTimers();
});

const CHIP: TaskbarChip = {
  tabId: "tab-1",
  sessionId: 7,
  label: "seller-site deploy",
  tabTitle: null,
  activity: { activity: "unread", attentionSince: null },
};

function props(
  settings: Partial<BottomBarSettings> = {},
  overrides: Partial<BottomBarProps> = {},
): BottomBarProps {
  return {
    settings: { ...DEFAULT_SETTINGS, ...settings },
    onChange: vi.fn(),
    onOpenSettings: vi.fn(),
    chips: [],
    onRestore: vi.fn(),
    status: {
      cwd: "C:\\Dev",
      profile: "powershell",
      sshHost: null,
      appVersion: "0.3.0",
      onChangeDirectory: vi.fn(),
      onCheckUpdates: vi.fn(),
      update: { kind: "checked", result: {
        status: "current", currentVersion: "0.3.0", latestVersion: "0.3.0", releaseTag: "v0.3.0",
        forced: false, hostChanged: false, sha256: null, assetName: null, notesUrl: null,
      } },
    },
    ...overrides,
  };
}

async function render(p: BottomBarProps) {
  await act(async () => root.render(<BottomBar {...p} />));
}

const bar = () => container.querySelector<HTMLElement>("[data-testid='bottom-bar']");
const byTestId = (id: string) => container.querySelector<HTMLElement>(`[data-testid='${id}']`);

async function rightClick(element: Element) {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 700 }));
  });
}

function menuItem(label: string): HTMLButtonElement {
  const found = Array.from(document.querySelectorAll<HTMLButtonElement>(".context-menu button"))
    .find((button) => button.textContent?.replace("✓", "").trim() === label);
  expect(found, `menu item ${label}`).toBeDefined();
  return found!;
}

async function choose(label: string) {
  await act(async () => menuItem(label).click());
}

describe("BottomBar", () => {
  it("keeps the taskbar on screen even with nothing minimized", async () => {
    await render(props());

    expect(byTestId("taskbar")?.textContent).toContain("Nothing minimized");
    expect(byTestId("status-bar")).not.toBeNull();
  });

  it("lists minimized panes and restores one on click", async () => {
    const p = props({}, { chips: [CHIP, { ...CHIP, sessionId: 8, label: "logs", tabTitle: "API" }] });
    await render(p);

    expect(byTestId("taskbar-chip-7")?.textContent).toContain("seller-site deploy");
    expect(byTestId("taskbar-chip-8")?.textContent).toContain("API ›");
    await act(async () => byTestId("taskbar-chip-7")!.click());

    expect(p.onRestore).toHaveBeenCalledWith(CHIP);
  });

  it("draws nothing when hidden, or when both of its rows are off", async () => {
    await render(props({ bottomBar: "hidden" }));
    expect(bar()).toBeNull();

    await render(props({ taskbar: false, statusBar: false }));
    expect(bar()).toBeNull();
  });

  it("hides the status bar item that was right-clicked", async () => {
    const p = props({ statusBarHiddenItems: ["version"] });
    await render(p);

    await rightClick(byTestId("status-bar-change-directory")!);
    await choose("Hide “Open folder…”");

    expect(p.onChange).toHaveBeenCalledWith({ statusBarHiddenItems: ["openFolder", "version"] });
  });

  it("drops a hidden item from the status bar row", async () => {
    await render(props({ statusBarHiddenItems: ["openFolder", "update"] }));

    expect(byTestId("status-bar-change-directory")).toBeNull();
    expect(byTestId("status-bar-update")).toBeNull();
    expect(byTestId("status-bar-profile")).not.toBeNull();
  });

  it("hides the taskbar from a right-click on it", async () => {
    const p = props();
    await render(p);

    await rightClick(byTestId("taskbar")!);
    await choose("Hide the taskbar");

    expect(p.onChange).toHaveBeenCalledWith({ taskbar: false });
  });

  it("brings a hidden item back from the same menu", async () => {
    const p = props({ statusBarHiddenItems: ["profile"] });
    await render(p);

    await rightClick(byTestId("status-bar")!);
    expect(menuItem("Shell").getAttribute("aria-checked")).toBe("false");
    await choose("Shell");

    expect(p.onChange).toHaveBeenCalledWith({ statusBar: true, statusBarHiddenItems: [] });
  });

  it("turns auto-hide on, hides the whole bar, and opens its settings from the menu", async () => {
    const p = props();
    await render(p);

    await rightClick(byTestId("status-bar")!);
    await choose("Auto-hide");
    expect(p.onChange).toHaveBeenLastCalledWith({ bottomBar: "auto" });

    await rightClick(byTestId("status-bar")!);
    await choose("Hide the bottom bar");
    expect(p.onChange).toHaveBeenLastCalledWith({ bottomBar: "hidden" });

    await rightClick(byTestId("status-bar")!);
    await choose("Bottom bar settings…");
    expect(p.onOpenSettings).toHaveBeenCalledOnce();
  });

  describe("auto-hide", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    async function wait(ms: number) {
      await act(async () => {
        vi.advanceTimersByTime(ms);
      });
    }

    const away = () => bar()?.hasAttribute("data-away") ?? false;

    it("slides away after the delay and leaves an edge to bring it back", async () => {
      await render(props({ bottomBar: "auto", bottomBarHideDelay: 2 }));
      expect(away()).toBe(false);

      await wait(1900);
      expect(away()).toBe(false);
      await wait(200);

      expect(away()).toBe(true);
      expect(bar()?.hasAttribute("inert")).toBe(true);
      expect(byTestId("bottom-bar-edge")).not.toBeNull();
    });

    it("comes back when the pointer reaches the bottom edge, then hides again", async () => {
      await render(props({ bottomBar: "auto", bottomBarHideDelay: 1 }));
      await wait(1000);
      expect(away()).toBe(true);

      await act(async () => {
        window.dispatchEvent(new MouseEvent("pointermove", { clientY: window.innerHeight - REVEAL_EDGE_PX + 2 }));
      });
      expect(away()).toBe(false);

      await wait(1000);
      expect(away()).toBe(true);
    });

    it("ignores the pointer higher up the window", async () => {
      await render(props({ bottomBar: "auto", bottomBarHideDelay: 1 }));
      await wait(1000);

      await act(async () => {
        window.dispatchEvent(new MouseEvent("pointermove", { clientY: window.innerHeight / 2 }));
      });

      expect(away()).toBe(true);
    });

    it("comes back on a scroll down near the bottom, unless that is turned off", async () => {
      await render(props({ bottomBar: "auto", bottomBarHideDelay: 1 }));
      await wait(1000);

      await act(async () => {
        window.dispatchEvent(new WheelEvent("wheel", { deltaY: 40, clientY: window.innerHeight - 20 }));
      });
      expect(away()).toBe(false);

      await render(props({ bottomBar: "auto", bottomBarHideDelay: 1, bottomBarRevealScroll: false }));
      await wait(1000);
      await act(async () => {
        window.dispatchEvent(new WheelEvent("wheel", { deltaY: 40, clientY: window.innerHeight - 20 }));
      });
      expect(away()).toBe(true);
    });

    it("stays up while the pointer is on it", async () => {
      await render(props({ bottomBar: "auto", bottomBarHideDelay: 1 }));

      await act(async () => {
        bar()!.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
      });
      await wait(3000);
      expect(away()).toBe(false);

      await act(async () => {
        bar()!.dispatchEvent(new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body }));
      });
      await wait(1000);
      expect(away()).toBe(true);
    });

    it("shows itself for a moment when a pane is minimized", async () => {
      const settings: Partial<TermxSettings> = { bottomBar: "auto", bottomBarHideDelay: 1 };
      await render(props(settings, { peekSeq: 0 }));
      await wait(1000);
      expect(away()).toBe(true);

      await render(props(settings, { peekSeq: 1 }));
      expect(away()).toBe(false);

      await wait(1000);
      expect(away()).toBe(true);
    });

    it("never hides while it is set to always show", async () => {
      await render(props({ bottomBar: "always" }));
      await wait(10_000);

      expect(away()).toBe(false);
      expect(bar()?.classList.contains("bottom-bar--auto")).toBe(false);
    });
  });
});
