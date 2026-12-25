import { useScreen } from "./screen";
import { profiles } from "./namedProfiles.js";
import * as React from "react";
import { Download, FolderOpen, Pencil, Save, SquarePlus, Trash2, Upload } from "lucide-react";
import { createRef, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@gbf/ui/components/ui/button";
import { Input } from "@gbf/ui/components/ui/input";

type ProfileProps = { kind: "profile" | "setting" };

type ProfileState = {
  name: string;
  names: string[];
  selected: string;
  open: boolean;
  message: string;
  error: boolean;
  ready: boolean;
  reset?: () => void;
  save?: () => void;
  openPicker?: () => void;
  load?: () => void;
  remove?: () => void;
  exportJson?: () => void;
  importJson?: (file?: File) => void;
};
function useProfiles(kind: ProfileProps["kind"]) {
  const { get, set, subscribe } = profiles[kind];
  const state: ProfileState = React.useSyncExternalStore(subscribe, get, get);
  return { state, set };
}
export function ProfileToolbar({ kind }: ProfileProps) {
  const { persistence, persistenceError } = useScreen();
  const file = useRef<HTMLInputElement>(null);
  const { state, set } = useProfiles(kind);
  const party = kind === "profile";
  const label = party ? "編成" : "環境設定";
  return (
    <>
      <div className="section-heading compact">
        <h2>{label}</h2>
        <div className="file-actions">
          <Button
            type="button"
            onClick={state.exportJson}
            disabled={!state.ready}
            id={party ? "save-config" : "export-setting"}
            variant="outline"
            title={label + "をJSONで出力"}
          >
            <Download />
            export
          </Button>
          <Button
            type="button"
            onClick={() => file.current?.click()}
            disabled={!state.ready}
            id={party ? "open-import" : "import-setting"}
            variant="outline"
            title={label + "を取り込む"}
          >
            <Upload />
            import
          </Button>
        </div>
      </div>
      <div className="formation-controls">
        <div className="profile-name-field">
          <Pencil size={16} aria-hidden="true" />
          <Input
            id={kind + "-name"}
            value={state.name}
            onChange={(e) => set({ name: e.target.value })}
            type="text"
            maxLength={80}
            aria-label={label + "名"}
            placeholder={label + "名"}
          />
        </div>
        <Button
          type="button"
          onClick={state.save}
          disabled={!state.ready}
          id={"save-" + kind}
          variant="outline"
          title={label + "名を付けて保存"}
        >
          <Save />
          保存
        </Button>
        <Button
          type="button"
          onClick={state.reset}
          disabled={!state.ready}
          id={party ? "reset-formation" : "reset-setting"}
          variant="outline"
          title={"確認して初期" + label + "に戻す"}
        >
          <SquarePlus />
          新規
        </Button>
        <Button
          type="button"
          onClick={state.openPicker}
          disabled={!state.ready}
          id={"open-" + kind + "s"}
          variant="outline"
          title={"保存済み" + label + "を開く"}
        >
          <FolderOpen />
          呼出
        </Button>
      </div>
      <div className="formation-status">
        <span
          id={kind + "-status"}
          className={state.error ? "supporting-text error-text" : "supporting-text"}
          role="status"
        >
          {state.message}
        </span>
        {party && (
          <span
            id="persistence-status"
            className={persistenceError ? "supporting-text error-text" : "supporting-text"}
            role="status"
          >
            {persistence}
          </span>
        )}
      </div>
      <input
        type="file"
        ref={file}
        onChange={(e) => {
          state.importJson?.(e.target.files?.[0]);
          e.target.value = "";
        }}
        id={party ? "config-file" : "setting-file"}
        accept=".json"
        hidden
      />
    </>
  );
}

export function ProfilePicker({ kind }: ProfileProps) {
  const { state, set } = useProfiles(kind);
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    if (state.open && !el.open) el.showModal();
    else if (!state.open && el.open) el.close();
  }, [state.open]);
  const party = kind === "profile";
  const label = party ? "編成" : "環境設定";
  return (
    <dialog
      ref={dialog}
      onClose={() => set({ open: false })}
      id={kind + "-picker"}
      className="weapon-picker equipment-strengthening"
      aria-labelledby={kind + "-title"}
    >
      <form method="dialog" className="settings-header">
        <h2 id={kind + "-title"}>{label}の呼出</h2>
        <button className="icon-button" aria-label="閉じる">
          ×
        </button>
      </form>
      <div className="profile-controls">
        <select
          id={kind + "-select"}
          aria-label={"保存済み" + label}
          value={state.selected}
          disabled={!state.names.length}
          onChange={(e) => set({ selected: e.target.value })}
        >
          {state.names.length ? (
            state.names.map((name) => <option key={name}>{name}</option>)
          ) : (
            <option value="">保存済みの{label}はありません</option>
          )}
        </select>
        <Button
          type="button"
          variant="outline"
          id={"load-" + kind}
          onClick={state.load}
          disabled={!state.selected}
        >
          <FolderOpen />
          読み込む
        </Button>
        <Button
          type="button"
          variant="outline"
          className="danger-action"
          id={"delete-" + kind}
          onClick={state.remove}
          disabled={!state.selected}
        >
          <Trash2 />
          削除
        </Button>
      </div>
      <span
        id={party ? "picker-status" : "setting-picker-status"}
        className={state.error ? "supporting-text error-text" : "supporting-text"}
        role="status"
      >
        {state.message}
      </span>
    </dialog>
  );
}

type Confirmation = {
  title: string;
  message: string;
  action: string;
  onConfirm: () => void;
};
const confirmation = createRef<(request: Confirmation) => void>();
export function confirmFormationAction(
  title: string,
  message: string,
  action: string,
  onConfirm: () => void,
) {
  confirmation.current?.({ title, message, action, onConfirm });
}

export function ConfirmationDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [request, setRequest] = useState<Confirmation | null>(null);
  useImperativeHandle(confirmation, () => setRequest, []);
  useLayoutEffect(() => {
    if (!request || !dialog.current) return;
    dialog.current.returnValue = "";
    dialog.current.showModal();
    cancel.current?.focus();
  }, [request]);
  return (
    <dialog
      ref={dialog}
      id="formation-confirm"
      className="weapon-picker equipment-strengthening"
      aria-labelledby="formation-confirm-title"
      aria-describedby="formation-confirm-message"
      onClose={(event) => {
        setRequest(null);
        if (event.currentTarget.returnValue === "confirm") request?.onConfirm();
      }}
    >
      <form method="dialog" className="settings-header">
        <h2 id="formation-confirm-title">{request?.title}</h2>
        <button className="icon-button" aria-label="閉じる">
          ×
        </button>
      </form>
      <p id="formation-confirm-message">{request?.message}</p>
      <form method="dialog" className="profile-controls">
        <Button ref={cancel} variant="outline" value="cancel">
          キャンセル
        </Button>
        <Button id="formation-confirm-action" value="confirm">
          {request?.action}
        </Button>
      </form>
    </dialog>
  );
}
