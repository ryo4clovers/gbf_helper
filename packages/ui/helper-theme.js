// Apply before the first paint. Web pages and extension pages have separate origins.
(() => {
  const key = "gbf-helper.color-scheme";
  const root = document.documentElement;
  const moon = "M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z";
  const sun = "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5";
  let button;
  let icon;
  function apply(value) {
    const dark = value === "dark";
    root.dataset.scheme = dark ? "dark" : "light";
    if (!button) return;
    button.title = dark ? "ライトモードに切り替え" : "ダークモードに切り替え";
    button.setAttribute("aria-label", button.title);
    icon.setAttribute("d", dark ? sun : moon);
  }

  try { apply(localStorage.getItem(key)); }
  catch { apply("light"); }
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  document.addEventListener("DOMContentLoaded", () => {
    const header = document.querySelector(".top-app-bar");
    if (header) {
      // Navigation wraps at narrow widths and when the browser zoom changes.
      // Write outside the observer cycle because the workspace can change the scrollbar width.
      function syncHeaderHeight() {
        const height = header.offsetHeight + "px";
        if (root.style.getPropertyValue("--header-height") !== height) {
          root.style.setProperty("--header-height", height);
        }
      }
      syncHeaderHeight();
      new ResizeObserver(() => requestAnimationFrame(syncHeaderHeight)).observe(header);
    }
    button = document.querySelector(".theme-picker");
    if (!button) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    icon = document.createElementNS(svg.namespaceURI, "path");
    svg.append(icon);
    button.append(svg);
    apply(root.dataset.scheme);
    button.addEventListener("click", () => {
      apply(root.dataset.scheme === "dark" ? "light" : "dark");
      try { localStorage.setItem(key, root.dataset.scheme); }
      catch { /* Keep the selection for this page when storage is blocked. */ }
    });
  });
})();
