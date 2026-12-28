import * as React from "react";
import { Button } from "@gbf/ui/components/ui/button";
import type { SelectableCharacterCatalogEntry } from "@gbf/calculator/character/characterCatalogView.js";
import { bonusCharacterId, characterBonusesFor, FAVORITE_BONUS } from "@gbf/calculator/environment/characterBonuses.js";
import { CROSS_FATE_EPISODES, CROSS_FATE_REWARDS } from "@gbf/calculator/environment/crossFate.js";
import { elementMeta, useFormation } from "./formation";
import { changeEnvironment } from "./Environment";

const episodes = Object.entries(CROSS_FATE_EPISODES);
const normalize = (value: string) => value.normalize("NFKC").toLowerCase().trim();

function indexCharacters(catalog: SelectableCharacterCatalogEntry[]) {
  const names = new Map<string, string>();
  const ids = new Map<string, string>();
  for (const entry of catalog) {
    if (!entry.masterId) continue;
    const id = bonusCharacterId({ masterId: entry.masterId, styleId: entry.styleId });
    names.set(id, `${entry.name}（${elementMeta[entry.elementCode]?.name}・${entry.rarity}）`);
    ids.set(entry.characterId, id);
  }
  return { names, ids };
}

function rewardText(id: string) {
  return CROSS_FATE_REWARDS[id].map(reward => reward === "skill" ? "アビ習得"
    : "attack" in reward ? "攻撃力+" + reward.attack : "HP+" + reward.hp).join(" → ");
}

export function CharacterEnvironment() {
  const { catalogs, deck, characterBonuses = {} } = useFormation();
  const [favoriteOpen, setFavoriteOpen] = React.useState(false);
  const [episodesOpen, setEpisodesOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [search, setSearch] = React.useState("");
  const { names, ids } = React.useMemo(() => indexCharacters(catalogs?.character ?? []), [catalogs]);
  const { favoriteCharacterId: favorite, completedCrossFateIds: completed = [] } = characterBonuses;
  const party = new Set(deck.characters.map(c => ids.get(c.characterId) ?? c.characterId));
  const label = (id: string) => names.get(id) ?? id;
  const favoriteFilter = normalize(query);
  const episodeFilter = normalize(search);
  const options = favoriteOpen ? [...names.keys()].filter(id => !favoriteFilter || id === favorite ||
    normalize(label(id) + " " + id).includes(favoriteFilter)) : [];
  const matches = episodesOpen ? episodes.filter(([id, pair]) =>
    !episodeFilter || normalize([id, ...pair, ...pair.map(label)].join(" ")).includes(episodeFilter)) : [];
  const updateEpisodes = (selected: string[]) => changeEnvironment({
    characterBonuses: { ...characterBonuses, completedCrossFateIds: selected.sort() },
  });
  return <>
    <details className="advanced-settings character-environment" onToggle={e => setFavoriteOpen(e.currentTarget.open)}>
      <summary>お気に入りキャラ <small>{favorite ? label(favorite) : "未設定"}</small></summary>
      {favoriteOpen && <>
        <p className="settings-help">選んだ1人の攻撃力＋{FAVORITE_BONUS.attack}・HP＋{FAVORITE_BONUS.hp}。同名の別バージョンには加算しません。表示値を直接入力した場合は補正済みとして扱います。</p>
        <div className="field-grid">
          <input type="search" aria-label="お気に入りキャラを検索" placeholder="キャラ名・IDで検索"
            value={query} onChange={e => setQuery(e.target.value)} />
          <select id="favorite-character" aria-label="お気に入りキャラ" value={favorite ?? ""}
            onChange={e => changeEnvironment({ characterBonuses: { ...characterBonuses, favoriteCharacterId: e.target.value || undefined } })}>
            <option value="">未設定</option>
            {favorite && !names.has(favorite) && <option value={favorite}>{favorite}</option>}
            {[true, false].map(inParty => <optgroup key={String(inParty)} label={inParty ? "編成中" : "その他"}>
              {options.filter(id => party.has(id) === inParty).map(id =>
                <option key={id} value={id}>{label(id)}　{id}</option>)}
            </optgroup>)}
          </select>
        </div>
      </>}
    </details>
    <details className="advanced-settings character-environment" onToggle={e => setEpisodesOpen(e.currentTarget.open)}>
      <summary>クロスフェイトエピソード <small>{completed.length} / {episodes.length}話</small></summary>
      {episodesOpen && <>
        <p className="settings-help">読了した組み合わせを選択してください。各キャラの読了数に応じて左から順に加算します。自動算出と補正前の値に反映し、アビリティ習得は回数のみ数えます。</p>
        <div className="job-completion-toolbar">
          <input type="search" aria-label="クロスフェイトを検索" placeholder="キャラ名・IDで検索"
            value={search} onChange={e => setSearch(e.target.value)} />
          <Button type="button" variant="ghost" disabled={!matches.length}
            onClick={() => updateEpisodes([...new Set([...completed, ...matches.map(([id]) => id)])])}>
            {search ? "検索結果を選択" : "すべて選択"}
          </Button>
          <Button type="button" variant="ghost" disabled={!matches.some(([id]) => completed.includes(id))}
            onClick={() => updateEpisodes(completed.filter(id => !matches.some(([key]) => id === key)))}>
            {search ? "検索結果を解除" : "すべて解除"}
          </Button>
        </div>
        <div className="cross-fate-list">
          {!matches.length && <p>該当するエピソードがありません。</p>}
          {matches.map(([episode, pair]) => <label key={episode}>
            <input type="checkbox" id={"cross-fate-" + episode} checked={completed.includes(episode)}
              onChange={e => updateEpisodes(e.target.checked ? [...completed, episode] : completed.filter(id => id !== episode))} />
            {pair.map(id => {
              const { count, crossFate } = characterBonusesFor(id, characterBonuses);
              return <span key={id} className="crew-support-copy">
                <strong>{label(id)}</strong>
                <small>{rewardText(id)}</small>
                {count > 0 && <small className="cross-fate-total">{count}話読了　攻撃力+{crossFate.attack} / HP+{crossFate.hp}</small>}
              </span>;
            })}
          </label>)}
        </div>
      </>}
    </details>
  </>;
}
