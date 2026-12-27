import * as React from "react";

type Props = {
  name: string;
  elementCode: string;
  fallback?: React.ReactNode;
};

export function TrainingDummyThumbnail({ name, elementCode, fallback = null }: Props) {
  const [failed, setFailed] = React.useState<string>();
  if ((name !== "オールド・木人" && name !== "ユーズド・木人") || !/^[1-7]$/.test(elementCode)) {
    return fallback;
  }
  const src = "/images/enemy/training-dummy-" + elementCode + ".png";
  return failed === src ? fallback : (
    <img key={src} className="training-dummy-thumbnail" src={src} alt=""
      width={180} height={126} decoding="async" onError={() => setFailed(src)} />
  );
}
