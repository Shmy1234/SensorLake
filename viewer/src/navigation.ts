import { VIEWS, type View } from "./state";

export function tabId(view: View): string {
  return `tab-${view}`;
}

export function panelId(view: View): string {
  return `panel-${view}`;
}

export function nextTabView(current: View, key: string): View | null {
  const index = VIEWS.indexOf(current);
  if (index < 0) return null;
  if (key === "ArrowRight" || key === "ArrowDown") {
    return VIEWS[(index + 1) % VIEWS.length] ?? null;
  }
  if (key === "ArrowLeft" || key === "ArrowUp") {
    return VIEWS[(index - 1 + VIEWS.length) % VIEWS.length] ?? null;
  }
  if (key === "Home") {
    return VIEWS[0] ?? null;
  }
  if (key === "End") {
    return VIEWS[VIEWS.length - 1] ?? null;
  }
  return null;
}
