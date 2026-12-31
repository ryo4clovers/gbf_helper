import * as React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Calculator } from "./Calculator";
import "@gbf/ui/theme.css";
import "../shared/autoSwitches.css";
import "../shared/pageNavigation.css";

// Mount before DOMContentLoaded so the shared theme script can find its toggle.
export function mountCalculator() {
  const root = createRoot(document.getElementById("calculator")!);
  flushSync(() => root.render(<Calculator />));
}
