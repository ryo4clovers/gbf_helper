import * as React from "react";
import type { CalculatorDeckCharacterConfig as Member } from "@gbf/calculator/types/index.js";
import type { Payload } from "@gbf/ui/payload";
import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import { CHARACTER_STAT_PROFILES } from "@gbf/calculator/character/characterDisplayedStats.js";
import { characterStatNames, statModeLabel } from "./Characters";
import { elementMeta, useFormation } from "./formation";
import { useScreen } from "./screen";
import { currentTargetRequest, formatDamage } from "./damageView";
import { postJson } from "./services/http";

export function ResultTabs({ members, activeSlot, onSelect }: {
  members: Member[]; activeSlot: number; onSelect: (key: string) => void;
}) {
  const tabs = [
    { slot: 0, label: "主人公", key: "", name: "主人公" },
    ...members.map(c => ({
      slot: c.slot, key: c.slot + ":" + c.characterId, name: c.nameHint,
      label: c.position === "front" ? "キャラ" + c.slot : "サブ" + (c.slot - 3),
    })),
  ];
  return (
    <div className="actor-tabs" role="tablist" aria-label="計算結果の対象">
      {tabs.map(({ slot, key, label, name }, index) => (
        <button key={key} type="button" role="tab" id={"actor-tab-" + slot}
          aria-selected={activeSlot === slot} aria-controls="actor-results" title={name}
          tabIndex={activeSlot === slot ? 0 : -1} onClick={() => onSelect(key)}
          onKeyDown={event => {
            const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
              Home: 0, End: tabs.length - 1 }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            onSelect(tabs[next].key);
            document.getElementById("actor-tab-" + tabs[next].slot)?.focus();
          }}>{label}</button>
      ))}
    </div>
  );
}

function CharacterDamage({ member }: { member: Member }) {
  const { calculatedRequest, busy, error } = useScreen();
  const [answer, setAnswer] = React.useState<{ request: typeof calculatedRequest; result?: Payload; message?: string }>();
  const model = resolveCharacterModelId(member.characterId);
  const supported = member.position === "front" && Object.hasOwn(CHARACTER_STAT_PROFILES, model)
    && member.attackOverride != null && member.elementCode === calculatedRequest?.deckConfig.protagonist.elementCode;
  const slot = member.slot;
  React.useEffect(() => {
    if (!supported || !calculatedRequest || busy || error) return;
    let live = true;
    const attacker = { characterSlot: slot, currentHpPercent: 100,
      ...(model === "3040512000" ? { coupledConfectionActive: false } : {}) };
    void postJson("/api/calculate", { ...currentTargetRequest(calculatedRequest), attacker })
      .then(({ result }) => { if (live) setAnswer({ request: calculatedRequest, result }); })
      .catch(e => { if (live) setAnswer({ request: calculatedRequest, message: e.message }); });
    return () => { live = false; };
  }, [supported, calculatedRequest, slot, model, busy, error]);
  if (!supported || error) return null;
  if (busy || !answer || answer.request !== calculatedRequest) return <small>通常攻撃を計算中…</small>;
  if (!answer.result) return <small>{answer.message}</small>;
  const { criticalBodyDamage: critical, bodyDamageDistribution: body, guaranteedCriticalBodyDamageDistribution } = answer.result;
  const guaranteed = critical?.weaponSkillCriticalRatePercent >= 100;
  const distribution = guaranteed ? critical.damageDistribution : guaranteedCriticalBodyDamageDistribution ?? body;
  return (
    <section className="surface result-group">
      <h2>通常攻撃 <small>HP100%・アビリティ未使用</small></h2>
      <strong data-character-damage>{formatDamage(distribution.minimumDamage)} 〜 {formatDamage(distribution.maximumDamage)}</strong>
      <small>本体1hit・追撃を除く{guaranteed ? "・武器技巧発動" : "・武器技巧未発動"}
        {member.limitBonuses?.criticalLevels?.some(n => n > 0) && "・キャラのクリティカルLBは未発動"}</small>
    </section>
  );
}

export function CharacterResults({ member }: { member: Member }) {
  const { stats, battleHp, actions } = useFormation();
  const { busy, error } = useScreen();
  const master = actions?.catalogCharacter(member.characterId);
  const display = stats.find(c => c.slot === member.slot);
  const hp = battleHp.find(c => c.slot === member.slot)?.result;
  const breakdown = display?.breakdown;
  const label = master?.name ?? member.nameHint ?? member.characterId;
  if (busy || error) return busy ? <p>計算中…</p> : null;
  return (
    <>
      <section className="surface result-group" data-character-result={member.slot}>
        <div className="section-heading compact">
          <h2>{label}</h2>
          <small>{elementMeta[member.elementCode ?? ""]?.name} Lv{member.level ?? "—"}</small>
        </div>
        <div className="metric-grid prediction-grid">
          <div className="metric-card prediction-card">
            <p>表示攻撃力</p><strong>{formatDamage(member.attackOverride ?? NaN)}</strong>
            <small>{statModeLabel(member.displayedStatMode)}</small>
          </div>
          <div className="metric-card advantage-card">
            <p>戦闘最大HP</p><strong>{formatDamage(hp?.hp)}</strong>
            <small>表示HP {formatDamage(member.hpOverride ?? NaN)}</small>
          </div>
        </div>
        {display?.issues?.map((issue: string) => <small key={issue}>{issue}</small>)}
        {member.attackOverride == null && !display?.issues?.length && <small>キャラの強化設定から表示値を入力してください。</small>}
      </section>
      <CharacterDamage member={member} />
      {breakdown && <section className="surface result-group">
        <h2>表示ステータス内訳</h2>
        <table className="character-breakdown">
          <thead><tr><th>項目</th><th>攻撃力</th><th>HP</th></tr></thead>
          <tbody>{Object.entries(characterStatNames).map(([key, name]) =>
            (breakdown.attack[key] || breakdown.hp[key]) ? <tr key={key}>
              <th scope="row">{name}</th><td>{formatDamage(breakdown.attack[key])}</td><td>{formatDamage(breakdown.hp[key])}</td>
            </tr> : null)}</tbody>
          <tfoot><tr><th scope="row">合計</th><td>{formatDamage(display.attack)}</td><td>{formatDamage(display.hp)}</td></tr></tfoot>
        </table>
      </section>}
    </>
  );
}
