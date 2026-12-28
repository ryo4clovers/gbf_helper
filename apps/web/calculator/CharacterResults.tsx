import * as React from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@gbf/ui/components/ui/tabs";
import { Crown, UserRound } from "lucide-react";
import type { CalculatorDeckCharacterConfig as Member } from "@gbf/calculator/types/index.js";
import type { Payload } from "@gbf/ui/payload";
import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import { CHARACTER_STAT_PROFILES } from "@gbf/calculator/character/characterDisplayedStats.js";
import { characterStatNames, statModeLabel } from "./Characters";
import { elementMeta, useFormation } from "./formation";
import { useScreen } from "./screen";
import { currentTargetRequest, formatDamage } from "./damageView";
import { RecalculateButton } from "./Results";
import { postJson } from "./services/http";

export function ResultTabs({ members, activeSlot, onSelect, children }: {
  members: Member[]; activeSlot: number; onSelect: (key: string) => void;
  children: React.ReactNode;
}) {
  const tabs = [
    { slot: 0, label: "主人公", key: "", name: "主人公" },
    ...members.map(c => ({
      slot: c.slot, key: c.slot + ":" + c.characterId, name: c.nameHint,
      label: c.position === "front" ? "キャラ" + c.slot : "サブ" + (c.slot - 3),
    })),
  ];
  return (
    <Tabs className="actor-tabs" value={String(activeSlot)}
      onValueChange={value => onSelect(tabs.find(tab => String(tab.slot) === value)?.key ?? "")}>
      <TabsList variant="browser" aria-label="計算結果の対象">
        {tabs.map(({ slot, key, label, name }) => (
          <TabsTrigger key={key} value={String(slot)} id={"actor-tab-" + slot} title={name}>
            {slot === 0 ? <Crown aria-hidden /> : <UserRound aria-hidden />}
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map(({ slot, key }) => (
        <TabsContent key={key} value={String(slot)} aria-labelledby={"actor-tab-" + slot}>
          {slot === activeSlot && <div id="actor-results">{children}</div>}
        </TabsContent>
      ))}
    </Tabs>
  );
}

function CharacterDamage({ member }: { member: Member }) {
  const { calculatedRequest, busy, error, weapon } = useScreen();
  const [answer, setAnswer] = React.useState<{ request: typeof calculatedRequest; result?: Payload; message?: string }>();
  const model = resolveCharacterModelId(member.characterId);
  const supported = member.position === "front" && Object.hasOwn(CHARACTER_STAT_PROFILES, model)
    && member.attackOverride != null && member.elementCode === calculatedRequest?.deckConfig.protagonist.elementCode;
  const slot = member.slot;
  const currentHpPercent = calculatedRequest?.protagonistCurrentHpPercent ?? 100;
  React.useEffect(() => {
    if (!supported || !calculatedRequest || busy || error) return;
    let live = true;
    const attacker = { characterSlot: slot, currentHpPercent,
      ...(model === "3040512000" ? { coupledConfectionActive: false } : {}) };
    void postJson("/api/calculate", { ...currentTargetRequest(calculatedRequest), attacker })
      .then(({ result }) => { if (live) setAnswer({ request: calculatedRequest, result }); })
      .catch(e => { if (live) setAnswer({ request: calculatedRequest, message: e.message }); });
    return () => { live = false; };
  }, [supported, calculatedRequest, currentHpPercent, slot, model, busy, error]);
  if (!supported || error) return null;
  if (busy || !answer || answer.request !== calculatedRequest) return <small>通常攻撃を計算中…</small>;
  if (!answer.result) return <small>{answer.message}</small>;
  const { criticalBodyDamage: critical, bodyDamageDistribution: body, guaranteedCriticalBodyDamageDistribution } = answer.result;
  const useWeaponCritical = weapon && critical != null;
  const distribution = useWeaponCritical ? critical.damageDistribution : guaranteedCriticalBodyDamageDistribution ?? body;
  return (
    <section className="surface result-group">
      <h2>通常攻撃 <small>HP{currentHpPercent}%・アビリティ未使用</small></h2>
      <strong data-character-damage>{formatDamage(distribution.minimumDamage)} 〜 {formatDamage(distribution.maximumDamage)}</strong>
      <small>本体1hit・追撃を除く{useWeaponCritical ? "・武器技巧発動" : "・武器技巧未発動"}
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
  return (
    <>
      <section className="surface result-group" data-character-result={member.slot}>
        <div className="section-heading compact">
          <div>
            <h2>{label}</h2>
            <small>{elementMeta[member.elementCode ?? ""]?.name} Lv{member.level ?? "—"}</small>
          </div>
          <RecalculateButton />
        </div>
        {!busy && !error && <div className="metric-grid prediction-grid">
          <div className="metric-card prediction-card">
            <p>表示攻撃力</p><strong>{formatDamage(member.attackOverride ?? NaN)}</strong>
            <small>{statModeLabel(member.displayedStatMode)}</small>
          </div>
          <div className="metric-card advantage-card">
            <p>戦闘最大HP</p><strong>{formatDamage(hp?.hp)}</strong>
            <small>表示HP {formatDamage(member.hpOverride ?? NaN)}</small>
          </div>
        </div>}
        {display?.issues?.map((issue: string) => <small key={issue}>{issue}</small>)}
        {member.attackOverride == null && !display?.issues?.length && <small>キャラの強化設定から表示値を入力してください。</small>}
      </section>
      <CharacterDamage member={member} />
      {!busy && !error && breakdown && <section className="surface result-group">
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
