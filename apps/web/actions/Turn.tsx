import type { Payload } from "@gbf/ui/payload";

function ActionRow({ event }: { event: Payload }) {
  let count = "—",
    state = "";
  if (event.kind === "normal") {
    count = `${["", "SA", "DA", "TA"][event.attackCount]}：本体${event.bodyHitCount} + 追撃${event.pursuitHitCount} hit`;
    const effects = event.calculationPatch.battleEffects;
    state = `神伝Lv${event.calculationPatch.mythicalLancerLevel} / 防御DOWN ${effects.enemyDefenseDownPercent}% + 刑死${effects.enemyDefenseDownBeyondCapPercent}% / 敵被ダメ加算${effects.enemySupplementalDamage} / 他化自在${effects.enemyDamageTakenAmplificationPercent}%`;
  } else if (event.kind === "automatic-ability") {
    count = `${event.hitCount} hit`;
    const range = (value: { minimum: number; maximum: number }) =>
      `${value.minimum.toLocaleString("ja-JP")}〜${value.maximum.toLocaleString("ja-JP")}`;
    state = event.damage
      ? `下書き：1hit ${range(event.damage.perHit)} ／ 1発動 ${range(event.damage.total)}`
      : "自動発動・ダメージ量未計算";
  } else {
    state = event.effect === "charge-ready" ? "奥義即時発動可能（奥義OFFを維持）" : `値 ${event.value}`;
  }

  return (
    <tr>
      <td>{event.name}</td>
      <td>{count}</td>
      <td>{state}</td>
    </tr>
  );
}
export function Turn({ turn }: { turn: Payload }) {
  return (
    <details open={turn.turn <= 2}>
      <summary>
        ターン {turn.turn} ／ TA {turn.tripleAttackActions}回 ／ 終了時 神伝Lv
        {turn.endState.mythicalLancerLevel}
      </summary>
      <div className="actions-table-wrap">
        <table>
          <thead>
            <tr>
              <th>行動</th>
              <th>回数</th>
              <th>直前の状態 / ダメージ / 効果</th>
            </tr>
          </thead>
          <tbody>
            {turn.events.map((event: Payload, i: number) => (
              <ActionRow key={i} event={event} />
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
