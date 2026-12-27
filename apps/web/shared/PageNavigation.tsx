import { version } from "../../../.codex-plugin/plugin.json";
import { ClipboardList, BookOpen, Calculator, CircleHelp, Gem, ListChecks, Menu, MessageCircle, NotebookText, Swords, X } from "lucide-react";
import * as React from "react";

const groups = [
  {
    label: "計算・検証",
    pages: [
      { href: "/", label: "編成・計算", icon: Calculator },
      { href: "/battle.html", label: "戦闘シミュレート", icon: Swords },
      { href: "/actions.html", label: "行動ルールの詳細検証", icon: ListChecks },
    ],
  },
  {
    label: "データ",
    pages: [
      { href: "/progress.html", label: "計算機カタログ", icon: BookOpen },
      { href: "/measurements.html", label: "実測データ募集", icon: ClipboardList },
      { href: "/artifacts.html", label: "AFデータ一覧", icon: Gem },
    ],
  },
] as const;

type Page = typeof groups[number]["pages"][number]["href"];

const repository = "https://github.com/ryo4clovers/gbf_helper";
const help: Record<Page, string> = {
  "/": "ジョブ、キャラ、武器、召喚石を選び、敵の条件を設定して「ダメージを計算」を押します。「戦闘シミュレート」を選ぶと、現在の編成を引き継げます。",
  "/battle.html": "「編成・計算」で編成を用意し、「戦闘シミュレート」から開きます。アビリティや攻撃を選び、ターンごとの結果を確認できます。",
  "/actions.html": "行動の条件や発動率を設定して行動を生成し、結果を確認します。下書きの結果は検証用です。",
  "/progress.html": "カテゴリを選び、名前やIDで絞り込みます。表の記号を選択すると、その項目の計算対応状況と理由を確認できます。",
  "/measurements.html": "武器名や本家IDで絞り込み、必要な条件と記録項目を確認します。スキル名からカタログの詳細へ移動できます。",
  "/artifacts.html": "条件を指定してアーティファクトを絞り込み、一覧から選ぶと詳細を確認できます。「カスタムスコア設定」で評価の重みを調整できます。",
};

const contacts = [
  { icon: "discord", href: "https://discord.gg/SCrZAs7CBX", label: "使い方の質問・交流（Discord）" },
  { icon: "github", href: repository + "/issues/new/choose", label: "不具合・改善提案（GitHub）" },
  { icon: "github", href: repository + "/security/advisories/new", label: "脆弱性・情報漏えいの非公開報告（GitHub）" },
  { icon: "x", href: "https://x.com/games_ryo", label: "開発者（X @games_ryo）" },
];

function HeaderSupport({ current }: { current: Page }) {
  const guide = React.useRef<HTMLDialogElement>(null);
  const contact = React.useRef<HTMLDialogElement>(null);
  return (
    <div className="header-support">
      <button type="button" title="ヘルプ" aria-label="ヘルプ" aria-haspopup="dialog" onClick={() => guide.current?.showModal()}>
        <CircleHelp size={20} aria-hidden="true" />
      </button>
      <a className="nav-button" href={repository + "/releases"} target="_blank" rel="noopener noreferrer"
        title="リリースノート（新しいタブ）" aria-label="リリースノート">
        <NotebookText size={20} aria-hidden="true" />
      </a>
      <button type="button" title="問い合わせ先" aria-label="問い合わせ先" aria-haspopup="dialog" onClick={() => contact.current?.showModal()}>
        <MessageCircle size={20} aria-hidden="true" />
      </button>
      <dialog ref={guide} aria-labelledby="guide-title">
        <h2 id="guide-title">この画面の使い方</h2>
        <p>{help[current]}</p>
        <a href={repository + "#readme"} target="_blank" rel="noopener noreferrer">ラジエルの書の利用ガイドを開く</a>
        <button type="button" aria-label="閉じる" onClick={() => guide.current?.close()}>×</button>
      </dialog>
      <dialog ref={contact} aria-labelledby="contact-title">
        <h2 id="contact-title">問い合わせ先</h2>
        <ul className="contact-links">
          {contacts.map(({ icon, href, label }) => (
            <li key={href}>
              <a href={href} target="_blank" rel="noopener noreferrer">
                <img src={`/brand/${icon}.svg`} alt="" width="22" height="22" />
                {label}
              </a>
            </li>
          ))}
        </ul>
        <p>公開の投稿には、アカウント情報や個人情報を含めないでください。</p>
        <button type="button" aria-label="閉じる" onClick={() => contact.current?.close()}>×</button>
      </dialog>
    </div>
  );
}

export function PageNavigation({ current, openBattle }: { current: Page; openBattle?: () => void }) {
  const [open, setOpen] = React.useState(false);
  const menu = React.useRef<HTMLDivElement>(null);
  const toggle = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;
    function closeOutside(event: Event) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    const mobile = window.matchMedia("(max-width: 900px)");
    const close = () => setOpen(false);
    mobile.addEventListener("change", close);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      mobile.removeEventListener("change", close);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);

  return (
    <>
      <div className="page-brand">
        {current === "/" ? (
          <h1 className="brand-wordmark" aria-label="ラジエルの書（GBF Helper）ダメージ計算機" />
        ) : (
          <a className="brand-wordmark" href="/" aria-label="ラジエルの書 — 計算画面へ戻る" />
        )}
        <span className="app-version">v{version}</span>
      </div>
      <div className="page-switcher" ref={menu} onKeyDown={event => {
        if (open && event.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
      }}>
        <button className="page-menu-toggle" type="button" ref={toggle}
          aria-expanded={open} aria-controls="page-links" aria-label="メニュー" onClick={() => setOpen(!open)}>
          {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          <span>メニュー</span>
        </button>
        <nav className="page-navigation" id="page-links" aria-label="ページ移動">
          {groups.map(({ label, pages }) => (
            <div key={label}>
              <p>{label}</p>
              {pages.map(({ href, label, icon: Icon }) => {
                const content = <><Icon size={19} strokeWidth={1.8} aria-hidden="true" />{label}</>;
                if (current === href) return <span key={href} aria-current="page">{content}</span>;
                // Preserve the calculator's party and initial HP setup.
                if (current === "/" && href === "/battle.html") {
                  return (
                    <button key={href} id="open-battle" type="button" disabled={!openBattle}
                      onClick={() => { setOpen(false); openBattle?.(); }}>
                      {content}
                    </button>
                  );
                }
                return <a key={href} className="nav-button" href={href}>{content}</a>;
              })}
            </div>
          ))}
        </nav>
      </div>
      <HeaderSupport current={current} />
    </>
  );
}
