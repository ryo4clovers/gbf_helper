import type { Payload } from "@gbf/ui/payload";
import { createRoot } from "react-dom/client";
import "@gbf/ui/theme.css";
export { Button } from "@gbf/ui/components/ui/button";
export { Input } from "@gbf/ui/components/ui/input";
export function mount(component: React.ReactNode) {
  createRoot(document.getElementById("root")!).render(component);
}
export async function send(message: Payload) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw Error(response?.error || "拡張機能に接続できませんでした。");
  return response;
}
