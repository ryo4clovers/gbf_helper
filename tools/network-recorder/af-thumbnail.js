// Asset names and codes from gbf_af's ArtifactThumbnail (develop f7ac72f).
export const elements = [
  ["fire", "火"], ["water", "水"], ["earth", "土"], ["wind", "風"], ["light", "光"], ["dark", "闇"],
];
export const weapons = [
  ["sabre", "剣"], ["dagger", "短剣"], ["spear", "槍"], ["axe", "斧"], ["staff", "杖"],
  ["gun", "銃"], ["melee", "格闘"], ["bow", "弓"], ["harp", "楽器"], ["katana", "刀"],
];

function localImage(file, onError) {
  const image = document.createElement("img");
  image.alt = "";
  image.addEventListener("error", onError, { once: true });
  image.src = "af-assets/" + file;
  return image;
}

function badge(group, entry, unknown) {
  const node = document.createElement("span");
  node.className = "af-badge";
  const label = entry?.[1] ?? unknown;
  node.title = label;
  node.setAttribute("role", "img");
  node.setAttribute("aria-label", label);
  if (entry) {
    node.append(localImage(group + "/" + entry[0] + ".png", () => { node.textContent = label; }));
  } else {
    node.textContent = label;
  }
  return node;
}

export function artifactThumbnail(item) {
  const node = document.createElement("div");
  node.className = "af-thumbnail";
  const placeholder = document.createElement("span");
  placeholder.className = "af-placeholder";
  placeholder.textContent = "AF";
  placeholder.setAttribute("aria-hidden", "true");
  node.append(placeholder);
  if (/^\d{9}$/.test(item.artifactTypeId)) {
    const image = localImage("artifacts/" + item.artifactTypeId + ".png", () => { image.remove(); placeholder.hidden = false; });
    placeholder.hidden = true;
    image.className = "af-art";
    node.append(image);
  }
  const badges = document.createElement("div");
  badges.className = "af-badges";
  badges.append(badge("elements", elements[Number(item.attribute) - 1], "属性?"),
    badge("weapons", weapons[Number(item.kind) - 1], "武器?"));
  node.append(badges);
  return node;
}
