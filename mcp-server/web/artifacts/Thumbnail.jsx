import { useRef, useLayoutEffect } from "react";
import { artifactThumbnail } from "../../../tools/network-recorder/af-thumbnail.js";
export function Thumbnail({ item, candidate }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const node = artifactThumbnail(item, candidate);
    ref.current.append(node);
    return () => node.remove();
  }, [item, candidate]);
  return <span ref={ref} />;
}
