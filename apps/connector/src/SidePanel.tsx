import { useEffect, useState } from "react";
import { FileJson, Gem } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@gbf/ui/components/ui/tabs";
import { ArtifactPanel } from "./artifacts/Panel";
import { RecorderPanel } from "./RecorderPanel";
import { panelKey, type PanelView } from "./shared/panel";
import { mount } from "./shared/ui";

function SidePanel() {
  const [key, setKey] = useState("");
  const [view, setView] = useState<PanelView>();
  const [error, fail] = useState("");

  useEffect(() => {
    let disposed = false;
    let currentKey = "";
    let changed = false;
    function select(value: unknown) {
      setView(value === "recorder" ? "recorder" : "af");
    }
    function onChange(changes: Record<string, chrome.storage.StorageChange>) {
      if (!changes[currentKey]) return;
      changed = true;
      select(changes[currentKey].newValue);
    }
    chrome.windows.getCurrent().then(async ({ id }) => {
      if (disposed) return;
      if (id == null) throw Error("ウィンドウを確認できませんでした。");
      currentKey = panelKey(id);
      setKey(currentKey);
      chrome.storage.session.onChanged.addListener(onChange);
      const stored = await chrome.storage.session.get(currentKey);
      if (!disposed && !changed) select(stored[currentKey]);
    }).catch((e) => fail(e.message));
    return () => {
      disposed = true;
      chrome.storage.session.onChanged.removeListener(onChange);
    };
  }, []);

  function switchTo(next: PanelView) {
    fail("");
    chrome.storage.session.set({ [key]: next }).catch((e) => fail(e.message));
  }

  return (
    <>
      {error && <div className="panel-error" role="alert">{error}</div>}
      {view && (
        <Tabs value={view} onValueChange={switchTo} className="panel-tabs">
          <TabsList variant="browser" aria-label="機能切り替え">
            <TabsTrigger value="af"><Gem aria-hidden />AF管理</TabsTrigger>
            <TabsTrigger value="recorder"><FileJson aria-hidden />レコーダー</TabsTrigger>
          </TabsList>
          <TabsContent value="af"><ArtifactPanel /></TabsContent>
          <TabsContent value="recorder"><RecorderPanel /></TabsContent>
        </Tabs>
      )}
    </>
  );
}
mount(<SidePanel />);
