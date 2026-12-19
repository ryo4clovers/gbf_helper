import type { Payload } from "@/payload";
import { useRef, useLayoutEffect } from "react";
import { artifactThumbnail } from "./af-thumbnail.js";
export function Thumbnail({ item, candidate }: {item:Payload;candidate?:Payload}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = artifactThumbnail(item, candidate);
    ref.current?.append(node);
    return () => node.remove();
  }, [item, candidate]);
  return <span ref={ref} />;
}
