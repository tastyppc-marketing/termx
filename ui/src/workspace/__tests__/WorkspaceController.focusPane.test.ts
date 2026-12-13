/**
 * `focusPane` — the rail search's jump: make a tab active AND put the keyboard
 * in one particular pane of it.
 *
 * Activating a tab alone is not enough for a search hit on the second pane of
 * a split: the keyboard would land wherever that tab last had it. So the
 * controller asks App for the pane through the same `focusRequest` a plugin
 * panel uses, and App — which owns DOM focus — grants it.
 */
import { describe, expect, it, vi } from "vitest";
import type { SessionAttachment, SessionAttachmentCallbacks } from "../../host/client";
import type { SessionInfo } from "../../host/protocol";
import { createLayoutStore } from "../../state/store";
import type { Layout } from "../../state/layout";
import {
  WorkspaceController,
  type WorkspaceAttachmentHub,
  type WorkspaceHostClient,
  type WorkspacePersistence,
} from "../WorkspaceController";

function session(id: number): SessionInfo {
  return { id, profile: "powershell", cwd: "C:\\work", cols: 120, rows: 30, alive: true, pid: 1000 + id };
}

/// tab-1 is a lone pane (1) and active; tab-2 splits 2 and 3; tab-9 lives in
/// an aux window this controller does not draw.
function layout(): Layout {
  return {
    version: 3,
    auxWindows: {
      "aux-1": { rootItems: [{ kind: "tab", id: "tab-9" }], activeTabId: "tab-9", bounds: null },
    },
    windowNames: {},
    groups: {},
    rootItems: [{ kind: "tab", id: "tab-1" }, { kind: "tab", id: "tab-2" }],
    tabs: {
      "tab-1": {
        id: "tab-1",
        title: null,
        color: "blue",
        fill: "off",
        split: { kind: "pane", sessionId: 1 },
      },
      "tab-2": {
        id: "tab-2",
        title: null,
        color: "cyan",
        fill: "off",
        split: {
          kind: "split",
          dir: "row",
          sizes: [0.5, 0.5],
          children: [{ kind: "pane", sessionId: 2 }, { kind: "pane", sessionId: 3 }],
        },
      },
      "tab-9": {
        id: "tab-9",
        title: null,
        color: "green",
        fill: "off",
        split: { kind: "pane", sessionId: 9 },
      },
    },
    activeTabId: "tab-1",
  };
}

function harness() {
  const client: WorkspaceHostClient = {
    createSession: vi.fn(async () => session(50)),
    closeSession: vi.fn(async () => undefined),
    onSessionExited: () => () => undefined,
    onSessionClosed: () => () => undefined,
    onError: () => () => undefined,
  };
  const persistence: WorkspacePersistence = {
    getSnapshot: () => ({ saving: false, error: null }),
    subscribe: () => () => undefined,
    record: () => undefined,
    flush: async () => undefined,
    dispose: vi.fn(),
  };
  const attachments: WorkspaceAttachmentHub = {
    sendInput: vi.fn(() => true),
    getSnapshot: () => ({ sessions: {} }),
    subscribe: () => () => undefined,
    attachSession: vi.fn(async () => undefined),
    markExited: vi.fn(),
    forgetSession: vi.fn(),
    attach: vi.fn(async (sessionId: number, _callbacks?: SessionAttachmentCallbacks) => ({
      sessionId,
      nextOffset: 0n,
      sendInput: vi.fn(),
      resize: vi.fn(),
      detach: vi.fn(),
    } satisfies SessionAttachment)),
    noteBell: vi.fn(),
    markSeen: vi.fn(),
    onError: () => () => undefined,
    close: vi.fn(),
  };
  const controller = new WorkspaceController({
    client,
    store: createLayoutStore(layout()),
    persistence,
    attachments,
    sessions: [session(1), session(2), session(3), session(9)],
  });
  return controller;
}

describe("focusPane", () => {
  it("activates the tab and asks App to focus the named pane", () => {
    const controller = harness();

    controller.focusPane("tab-2", 3);

    const snapshot = controller.getSnapshot();
    expect(snapshot.activeTabId).toBe("tab-2");
    expect(snapshot.focusRequest).toEqual({ tabId: "tab-2", sessionId: 3, seq: 1 });
  });

  it("asks again with a fresh seq when the pane is already focused", () => {
    // Enter on the same hit twice must still move the keyboard there — an
    // unchanged request would read to App as one it has already served.
    const controller = harness();

    controller.focusPane("tab-2", 3);
    controller.focusPane("tab-2", 3);

    expect(controller.getSnapshot().focusRequest).toEqual({ tabId: "tab-2", sessionId: 3, seq: 2 });
  });

  it("lands in the pane the tab last had focus in when no pane is named", () => {
    const controller = harness();
    controller.setFocusedPane((tabId) => (tabId === "tab-2" ? 3 : null));

    controller.focusPane("tab-2");

    expect(controller.getSnapshot().focusRequest?.sessionId).toBe(3);
  });

  it("falls back to the first pane with no focus record, or a pane that has gone", () => {
    const controller = harness();

    controller.focusPane("tab-2");
    expect(controller.getSnapshot().focusRequest?.sessionId).toBe(2);

    controller.focusPane("tab-2", 77);
    expect(controller.getSnapshot().focusRequest?.sessionId).toBe(2);
  });

  it("ignores a tab that no longer exists", () => {
    const controller = harness();

    controller.focusPane("tab-gone", 1);

    const snapshot = controller.getSnapshot();
    expect(snapshot.activeTabId).toBe("tab-1");
    expect(snapshot.focusRequest ?? null).toBeNull();
  });

  it("ignores a tab that lives in another window", () => {
    // This window's rail only lists its own tabs, and its App cannot focus a
    // pane it does not draw.
    const controller = harness();

    controller.focusPane("tab-9", 9);

    const snapshot = controller.getSnapshot();
    expect(snapshot.activeTabId).toBe("tab-1");
    expect(snapshot.focusRequest ?? null).toBeNull();
  });
});
