/** View state shared by sidebar attention and minimized-pane restore chips. */
export interface PaneActivityModel {
  activity: "idle" | "active" | "unread" | "attention";
  attentionSince: number | null;
}

/** What a minimized pane's restore chip says about it, for its tooltip and label. */
export function paneActivityLabel(state: PaneActivityModel | undefined): string {
  if (state?.activity === "attention") {
    const at = state.attentionSince;
    if (at !== null && Number.isFinite(at)) {
      const when = new Date(at);
      const clock = `${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}`;
      return `Finished at ${clock} — needs a look`;
    }
    return "Finished — needs a look";
  }
  if (state?.activity === "unread") return "Unread output";
  if (state?.activity === "active") return "Terminal active";
  return "No recent output";
}
