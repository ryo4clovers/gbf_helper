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

export const managementLabels = { unclassified: "未分類", favorite: "お気に入り", keep: "キープ", unnecessary: "不要品" };
const marks = { favorite: "🔒", keep: "🔖", unnecessary: "🗑" };

export function artifactThumbnail(item, candidate) {
  const node = document.createElement("span");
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
  const badges = document.createElement("span");
  badges.className = "af-badges";
  badges.append(badge("elements", elements[Number(item.attribute) - 1], "属性?"),
    badge("weapons", weapons[Number(item.kind) - 1], "武器?"));
  node.append(badges);
  if (Object.hasOwn(marks, candidate)) {
    const mark = document.createElement("span");
    mark.className = "af-mark " + candidate;
    mark.title = "管理内の" + managementLabels[candidate];
    mark.setAttribute("role", "img");
    mark.setAttribute("aria-label", mark.title);
    mark.textContent = marks[candidate];
    node.append(mark);
  }
  return node;
}
