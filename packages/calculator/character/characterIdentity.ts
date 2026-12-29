// Explicit aliases for implemented models. Image IDs alone must not select a combat
// model: alternate styles can share the same image master ID.
const MODEL_ALIASES: Readonly<Record<string, string>> = {
  "wind-ssr-lena-wind": "3040021000",
  "wind-ssr-anila-summer": "3040288000",
  "wind-ssr-grimnir-valentine": "3040261000",
  "wind-ssr-narmaya-grand": "3040335000",
  "dark-ssr-cidala-valentine": "3040512000",
  "dark-ssr-sariel-limited": "3040611000",
  "dark-ssr-ilsa-yukata": "3040456000",
};

export function resolveCharacterModelId(characterId: string): string {
  return Object.hasOwn(MODEL_ALIASES, characterId) ? MODEL_ALIASES[characterId] : characterId;
}

/** Explicitly supported Divine Generals only. Never identify a variant by display name. */
export function receivesDivineStampBook(characterId: string) {
  const id = resolveCharacterModelId(characterId);
  return id === "3040512000" || id === "3040288000";
}

export function divineStampBookEnabled(items?: { items?: Record<string, { enabled?: boolean } | undefined> },
  overrides?: { divineStampBookEnabled?: boolean }) {
  return overrides?.divineStampBookEnabled ?? items?.items?.["9016"]?.enabled;
}
