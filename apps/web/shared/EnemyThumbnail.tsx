import * as React from "react";
import { trialImageId } from "./trialPresets";
import { findEnemyPreset } from "./enemyPresets";

type Props = {
  name: string;
  elementCode: string;
  fallback?: React.ReactNode;
};

export function EnemyThumbnail({ name, elementCode, fallback = null }: Props) {
  const [failed, setFailed] = React.useState<string>();
  const imageId = trialImageId(name, elementCode) ?? findEnemyPreset(name, elementCode)?.imageId;
  if (!imageId) return fallback;
  const src = "/images/enemy/" + imageId + ".png";
  return failed === src ? fallback : (
    <img key={src} className="enemy-thumbnail" src={src} alt=""
      width={180} height={126} decoding="async" onError={() => setFailed(src)} />
  );
}
