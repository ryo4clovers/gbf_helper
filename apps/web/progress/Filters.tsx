import type { Payload } from "@gbf/ui/payload";
import { useMemo } from "react";
import { Input } from "@gbf/ui/components/ui/input";
import { connectionLabels, facetLabels, categoryFacetKeys, facetOptions } from "./catalogProgressFilter.js";
import * as React from "react";
import { elementLabels } from "./labels";

export function Filters({
  category,
  filters,
  change,
}: {
  category: Payload;
  filters: Record<string, string | boolean>;
  change: (key: string, value: string | boolean) => void;
}) {
  type FilterOption = [string, string, { value: string; label: string }[] | null];
  const options = useMemo<FilterOption[]>(() => {
    const distinct = (key: string) =>
      [...new Set<string>(category.items.map((item: Payload) => item[key]))].sort();
    const fields: FilterOption[] = [];
    if (category.id === "weapon-skills") {
      fields.push(["element", "武器属性", Object.entries(elementLabels).map(([value, label]) => ({ value, label }))]);
    } else if (category.id !== "jobs") {
      fields.push(
        ["rarity", "レアリティ", distinct("rarity").map(value => ({ value, label: value }))],
        ["element", "属性", distinct("elementCode").map(value => ({ value, label: elementLabels[value] ?? "属性不明" }))],
      );
    }
    for (const key of categoryFacetKeys(category.id)) {
      fields.push([key, facetLabels[key as keyof typeof facetLabels], key === "skills" ? null : facetOptions(category.items, key)]);
    }
    if (category.id !== "jobs") {
      fields.push(["connection", "登録効果の接続", Object.entries(connectionLabels).map(([value, label]) => ({ value, label }))]);
    }
    fields.push(["verification", "登録情報の検証", ["検証済み", "下書き", "未着手"].map(value => ({ value, label: value }))]);
    return fields;
  }, [category]);
  return (
    <>
      {options.map(([key, label, values]) => {
        const props = {
          id: "filter-" + key,
          value: String(filters[key] ?? ""),
          onChange: (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => change(key, e.target.value),
        };
        return (
          <label key={key} className="filter-field">
            {label}
            {values ? (
              <select {...props}>
                <option value="">すべて</option>
                {values.map((o: Payload) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <>
                （部分一致）
                <Input type="search" placeholder="例: 神威 / 守護" {...props} />
              </>
            )}
          </label>
        );
      })}
      {category.stateCounts.missing != null && [
        ["missing", "欠損あり"],
        ["unknown", "未確認事項あり"],
      ].map(([key, label]) => (
        <label key={key} className="filter-check">
          <input
            id={"filter-" + key}
            type="checkbox"
            checked={!!filters[key]}
            onChange={(e) => change(key, e.target.checked)}
          />
          {label}
        </label>
      ))}
    </>
  );
}
