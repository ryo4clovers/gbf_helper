import type { Payload } from "@gbf/ui/payload";
import { useRef, useLayoutEffect } from "react";
import { loadList, pageSize } from "./store.js";

function scrollPageNumbers(event: WheelEvent) {
  if (!event.deltaY || event.deltaX || event.ctrlKey || event.shiftKey) return;
  const strip = event.currentTarget;
  if (!(strip instanceof HTMLElement)) return;
  const step = event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 16 : strip.clientWidth;
  const before = strip.scrollLeft;
  strip.scrollLeft += event.deltaY * step;
  if (strip.scrollLeft !== before) event.preventDefault();
}

export function Pagination({ page, position }: { page: Payload; position: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const count = Math.ceil(page.total / pageSize);
  useLayoutEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    strip.addEventListener("wheel", scrollPageNumbers, { passive: false });
    return () => strip.removeEventListener("wheel", scrollPageNumbers);
  }, [count]);
  useLayoutEffect(() => {
    const strip = ref.current,
      active = strip?.children[page.page - 1];
    if (active) {
      active.setAttribute("aria-current", "page");
      const item = active.getBoundingClientRect();
      const viewport = strip.getBoundingClientRect();
      if (item.left < viewport.left) strip.scrollLeft += item.left - viewport.left - 4;
      else if (item.right > viewport.right) strip.scrollLeft += item.right - viewport.right + 4;
    }
  }, [page.page, count]);
  if (!count) return null;
  const arrows = [
    ["first", "最初", 1, "<<"],
    ["prev", "前", page.page - 1, "<"],
    ["next", "次", page.page + 1, ">"],
    ["last", "最後", count, ">>"],
  ];
  return (
    <nav className="pagination" aria-label={"一覧" + position + "のページ切り替え"}>
      <div className="page-numbers" ref={ref} role="group" aria-label="ページ番号">
        {Array.from({ length: count }, (_, i) => (
          <button
            key={i}
            aria-label={i + 1 + "ページ目"}
            aria-current={i + 1 === page.page ? "page" : undefined}
            onClick={() => loadList(i + 1)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <div className="page-arrows">
        {arrows.map(([name, label, n, icon]) => (
          <button
            key={name}
            name={name}
            aria-label={label + "のページ"}
            disabled={n < 1 || n > count || n === page.page}
            onClick={() => loadList(n)}
          >
            {icon}
          </button>
        ))}
      </div>
    </nav>
  );
}
