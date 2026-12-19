import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { calculateAutomaticAbilityDamage, automaticAbilityCalculationRequestSchema } from "../../../packages/calculator/damage/ability/automaticAbilityDamage.js";
import { generateBattleActions, battleActionGenerationRequestSchema } from "../../../packages/battle/battleActionGenerator.js";
import { calculateNormalAttackFromRequest, normalAttackCalculationRequestSchema } from "../../../packages/calculator/damage/normal/normalAttackCalculationRequest.js";
import { createSelectableJobCatalog } from "../../../packages/calculator/catalog/jobCatalogView.js";
import { createJobFallbackWeaponCatalogView } from "../../../packages/calculator/catalog/jobFallbackWeaponCatalog.js";
import { createSelectableWeaponCatalog } from "../../../packages/calculator/weapon/weaponCatalogView.js";
import { createSelectableSummonCatalog } from "../../../packages/calculator/summon/summonCatalogView.js";

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

export function registerCalculatorTools(server: McpServer): void {
  server.registerTool("calculate_automatic_ability_damage", {
    title: "自動アビリティの単発計算（下書き）",
    description: "ミソロジックアームズ・菓製猛虎・サイス・他化自在の1hit/発動合計の乱数範囲と内訳を計算。減衰ラインと丸めは候補で実測一致は未達。神伝Lv、発動直前の弱体、HP等を入力し、自分が今回付与する弱体は含めない。",
    inputSchema: automaticAbilityCalculationRequestSchema.shape, annotations: READ_ONLY_ANNOTATIONS,
  }, async (request) => {
    const response = calculateAutomaticAbilityDamage(request);
    return { content: [{ type: "text", text: JSON.stringify(response) }], structuredContent: { ...response } };
  });
  server.registerTool(
    "generate_battle_actions",
    {
      title: "編成から行動生成（奥義OFF）",
      description: "編成と初期条件から通常攻撃・自動発動順・単発計算用状態を生成する下書きモデル。ジョブ・武器・前衛・召喚石の対応済み効果を個別適用。前衛はLv80以上の闇シンダラ、サリエル、浴衣イルザで人数・並び順を変更可能。ランサー・オリジンはLv40以上。実効連撃率を指定した再現可能な抽選、または最低/最大連撃シナリオ。automaticAbilityConditionsで自動アビリティの候補ダメージを計算（主人公アビリティは闇ランサー・オリジンに限る）。この一括生成APIは敵HP推移と総ダメージを計算しない。",
      inputSchema: battleActionGenerationRequestSchema.innerType().shape,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (request) => {
      const response = generateBattleActions(request);
      return { content: [{ type: "text", text: JSON.stringify(response) }], structuredContent: { ...response } };
    },
  );
  server.registerTool(
    "list_job_fallback_weapons",
    {
      title: "ジョブ仮メイン武器一覧",
      description:
        "メイン武器未選択時にジョブの得意武器種へ応じて使用される、全10武器種のLv1仮メイン武器を取得する。通常の所持武器カタログとは別の固定カタログ。",
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      const response = createJobFallbackWeaponCatalogView();
      const structuredContent: Record<string, unknown> = { ...response };
      return {
        content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
        structuredContent,
      };
    },
  );

  server.registerTool(
    "list_calculator_jobs",
    {
      title: "計算機対応ジョブ一覧",
      description:
        "主人公ジョブ選択式エディタで利用できるジョブ名、クラス、得意武器、検証状態の一覧を取得する。編成JSONを作る前に利用する。",
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      const response = createSelectableJobCatalog();
      const structuredContent: Record<string, unknown> = { ...response };
      return {
        content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
        structuredContent,
      };
    },
  );

  server.registerTool(
    "list_calculator_summons",
    {
      title: "計算機対応召喚石一覧",
      description:
        "選択式編成エディタとダメージ計算機が現在マスターデータを解決できる召喚石・加護の一覧を取得する。編成JSONを作る前に利用する。",
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      const response = createSelectableSummonCatalog();
      const structuredContent: Record<string, unknown> = { ...response };
      return {
        content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
        structuredContent,
      };
    },
  );

  server.registerTool(
    "list_calculator_weapons",
    {
      title: "計算機対応武器一覧",
      description:
        "選択式編成エディタとダメージ計算機が現在マスターデータを解決できる武器・スキルの一覧を取得する。編成JSONを作る前に利用する。",
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      const response = createSelectableWeaponCatalog();
      const structuredContent: Record<string, unknown> = { ...response };
      return {
        content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
        structuredContent,
      };
    },
  );

  server.registerTool(
    "calculate_normal_attack_damage",
    {
      title: "通常攻撃ダメージ計算",
      description:
        "CalculatorDeckConfig v1、敵属性・防御値、船炉・大事なものと攻撃時点のジョブLv・敵弱体から、主人公またはattackerで指定した前衛キャラの通常攻撃本体・自属性追撃・破壊属性追撃を計算する。闇シンダラ・サリエル・浴衣イルザのアビリティ未使用時を下書き接続。未対応のクリティカルLBはエラー。効果の発動や期限は自動進行しない。",
      inputSchema: normalAttackCalculationRequestSchema.shape,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (request) => {
      const response = calculateNormalAttackFromRequest(request);
      const structuredContent: Record<string, unknown> = { ...response };
      return {
        content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
        structuredContent,
      };
    },
  );
}
