import { useState } from "react";
import { COMMON_SUPPLEMENTAL_CAP, isPactSkill, PACT_HP_PERCENT, pactPerWeapon } from "@gbf/calculator/weapon/pact.js";
import { SkillAmounts } from "./DetailProfile";
import type { Skill } from "./SkillDirectory";
import { elementLabels, number } from "./labels";

type Effect = Skill["effects"][number];
const cap = number.format(COMMON_SUPPLEMENTAL_CAP);

function formatLimit(value: number) {
  return value % 10_000 === 0 ? value / 10_000 + "万" : number.format(value);
}

function pactInfo(skill: Skill, effect: Effect) {
  const maximum = Number(effect.amounts?.[0]);
  if (!isPactSkill(skill.id) || effect.amounts?.length !== 1 || !Number.isFinite(maximum) || maximum <= 0) return;
  const element = elementLabels[effect.flow?.element ?? skill.weapons[0]?.element];
  return { maximum, element };
}

export function skillExplanation(skill: Skill, effect: Effect) {
  const pact = pactInfo(skill, effect);
  if (pact) {
    return `${pact.element}属性キャラに敵最大HPの${PACT_HP_PERCENT}%（1本あたり最大${formatLimit(pact.maximum)}、枠上限${formatLimit(COMMON_SUPPLEMENTAL_CAP)}）の与ダメージ上昇`;
  }
  return effect.flow?.summary;
}

function PactExample({ maximum }: { maximum: number }) {
  const [hp, setHp] = useState("240000");
  const [copies, setCopies] = useState(2);
  const value = Number(hp);
  const valid = !hp || (/^\d+$/.test(hp) && Number.isSafeInteger(value) && value > 0);
  const each = pactPerWeapon(maximum, hp ? value : undefined);
  const total = each * copies;
  return <div className="pact-example">
    <div className="pact-inputs">
      <strong>計算例<span>（約定のみ）</span></strong>
      <label>敵最大HP
        <input type="text" inputMode="numeric" value={hp} placeholder="未指定" aria-invalid={!valid}
          onChange={event => setHp(event.target.value.normalize("NFKC").replaceAll(",", "").trim())} />
      </label>
      <label>本数
        <select value={copies} onChange={event => setCopies(Number(event.target.value))}>
          {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1}本</option>)}
        </select>
      </label>
    </div>
    <output aria-live="polite">{valid ? <>
      {number.format(each)} × {copies}本 ＝ {number.format(total)}
      {total > COMMON_SUPPLEMENTAL_CAP && " → 共通上限を適用"}
      <strong>与ダメージ ＋{number.format(Math.min(total, COMMON_SUPPLEMENTAL_CAP))}</strong>
    </> : "敵最大HPは1以上の整数で入力してください。"}</output>
  </div>;
}

export function SkillCalculation({ skill, effect }: { skill: Skill; effect: Effect }) {
  const { amounts, scope, flow } = effect;
  const pact = pactInfo(skill, effect);
  if (pact) {
    const { element, maximum } = pact;
    return <>
      <dl className="skill-flow">
        <div><dt>発動条件</dt><dd>{element}属性キャラが対象。メイン・サブどちらでも発動し、SLv・加護に依存しません。</dd></div>
        <div><dt>1本あたり</dt><dd><b>min(切り上げ(敵最大HP × {PACT_HP_PERCENT}%), {number.format(maximum)})</b>
          <small>敵最大HPが未指定なら1本につき{number.format(maximum)}。端数の切り上げは暫定です。</small></dd></div>
        <div><dt>合算</dt><dd><b>min(1本の加算量 × 本数 ＋ 同枠の他の加算量, {cap})</b></dd></div>
        <div><dt>適用単位</dt><dd>通常攻撃・追撃・多段アビリティは各hit、奥義本体は1回。チェインバーストは減衰後に1回加算。
          <small>{skill.id === "1788" ? "火属性の3・4チェインで2本分の＋10万を確認しました。" : "加算順は火属性の3・4チェインの実測に基づく推定です。"}</small></dd></div>
      </dl>
      <PactExample maximum={maximum} />
    </>;
  }
  const conditions = [
    flow?.enemyElement && `敵が${elementLabels[flow.enemyElement]}属性`,
    flow?.incomingElement && `${elementLabels[flow.incomingElement]}属性の被ダメージ`,
    flow?.conditions,
  ].filter(Boolean).join(" ／ ");
  const hasFlow = flow && (conditions || flow.formula || flow.stacking);
  return <>
    {!!amounts?.length && <SkillAmounts amounts={amounts} />}
    {hasFlow ? <>
      <dl className="skill-flow">
        {conditions && <div><dt>発動条件</dt><dd>{conditions}</dd></div>}
        {flow.formula && <div><dt>計算方法</dt><dd><b>{flow.formula}</b>{flow.variables && <small>{flow.variables}</small>}</dd></div>}
        {flow.stacking && <div><dt>重複・上限</dt><dd>{flow.stacking}</dd></div>}
      </dl>
      <p className="evidence">{scope}</p>
    </> : <p>{scope}</p>}
  </>;
}
