export type PanelView = "af" | "recorder";

export function panelKey(windowId: number) {
  return "connectorPanel:" + windowId;
}
