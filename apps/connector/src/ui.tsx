import type { Payload } from "@/payload";
import { createRoot } from "react-dom/client";
import "@/theme.css";
export { Button } from "@/components/ui/button";
export { Input } from "@/components/ui/input";
export function mount(component: React.ReactNode) {
  createRoot(document.getElementById("root")!).render(component);
}
export async function send(message: Payload) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw Error(response?.error || "拡張機能に接続できませんでした。");
  return response;
}
