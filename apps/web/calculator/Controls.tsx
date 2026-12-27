import { Settings } from "lucide-react";
import { weaponKindIcons } from "../shared/weaponKindIcons";
import * as React from "react";
import { closeEditor } from "./formation";
import { Input } from "@gbf/ui/components/ui/input";

export function WeaponKindIcon({ code }: { code?: string }) {
  const Icon = weaponKindIcons[code ?? ""];
  return Icon ? <Icon size="1em" aria-hidden="true" /> : <>◆</>;
}

// Keep the focused button and its artwork mounted when a slot changes.
export function ChangeHighlight({ value }: { value: string }) {
  const overlay = React.useRef<HTMLSpanElement>(null);
  const previous = React.useRef(value);
  React.useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const animation = overlay.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], {
      duration: 420, easing: "ease-out",
    });
    return () => animation?.cancel();
  }, [value]);
  return <span ref={overlay} className="change-highlight" aria-hidden="true" />;
}

export function Art({ className, src, alt, fallback, children, job = false, ability = false }: {className:string;src?:string;alt?:string;fallback?:React.ReactNode;children?:React.ReactNode;job?:boolean;ability?:boolean}) {
  const [loaded, setLoaded] = React.useState<string|null>(null),
    [failed, setFailed] = React.useState<string|null>(null);
  return (
    <span className={className + (loaded && loaded === src ? " image-loaded" : "")}>
      {children}
      <span
        className={
          job ? "job-art-fallback" : ability ? "ability-art-fallback" : "weapon-symbol equipment-art-fallback"
        }
      >
        {fallback}
      </span>
      {src && failed !== src && (
        <img
          key={src}
          className={job ? "job-thumbnail" : ability ? undefined : "equipment-thumbnail"}
          draggable={false}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(src)}
          onError={() => setFailed(src)}
        />
      )}
    </span>
  );
}

export function NumberField({ label, value, min = 0, max = 999999, onValue, nullable, ...props }: Omit<React.ComponentProps<"input">, "value" | "min" | "max"> & { label:React.ReactNode; value?:number; min?:number; max?:number;  } & ({nullable:true;onValue:(value:number|undefined)=>void} | {nullable?:false;onValue:(value:number)=>void})) {
  const [draft, setDraft] = React.useState<string|null>(null);
  function commit(event: React.FocusEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const next = input.valueAsNumber;
    setDraft(null);
    if (!input.value && nullable && !input.validity.badInput) onValue(undefined);
    else if ((props.step === "any" ? Number.isFinite(next) : Number.isInteger(next)) && next >= min && next <= max && next !== value) onValue(next);
  }
  return (
    <label>
      {label}
      <Input
        type="number"
        step={1}
        min={min}
        max={max}
        placeholder="—"
        value={draft ?? value ?? ""}
        {...props}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

export function EditorDialog({
  id,
  title,
  children,
  action,
  className = "equipment-strengthening",
  ...props
}: Omit<React.ComponentProps<"dialog">, "title"> & {id:string;title:React.ReactNode;action?:React.ReactNode}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useLayoutEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>('input:not(:disabled),select:not(:disabled),[aria-pressed="true"]')?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (previous && "focus" in previous && typeof previous.focus === "function") previous.focus();
    };
  }, []);
  return (
    <dialog
      id={id}
      ref={ref}
      className={"weapon-picker " + className}
      aria-labelledby={id + "-title"}
      onClose={closeEditor}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      {...props}
    >
      <form
        method="dialog"
        className={id === "protagonist-ability-dialog" ? "picker-header" : "settings-header"}
      >
        <h2 id={id + "-title"}>{title}</h2>
        {action}
        <button className="icon-button" aria-label="閉じる">
          ×
        </button>
      </form>
      {children}
    </dialog>
  );
}
export function SlotSettings({ label, open, action = "Lv・強化設定" }: { label: string; open: () => void; action?: string }) {
  return (
    <button type="button" className="slot-settings" aria-haspopup="dialog" onClick={open}
      aria-label={label + "の" + action} title={label + "の" + action}>
      <Settings size={16} />
    </button>
  );
}

let holdTimer: number;
export function settingsEvents(open: (()=>void) | undefined | null | "") {
  if (!open) return {};
  const cancel = () => window.clearTimeout(holdTimer);
  const handle = (e: React.SyntheticEvent) => {
    cancel();
    e.preventDefault();
    open();
  };
  return {
    onTouchStart: (e: React.TouchEvent) => {
      cancel();
      if (e.touches.length !== 1 || (e.target as Element).closest(".ability-slot, .slot-settings")) return;
      const slot = e.currentTarget;
      holdTimer = window.setTimeout(() => { if (slot.isConnected) open(); }, 550);
    },
    onTouchMove: cancel,
    onTouchCancel: cancel,
    onTouchEnd: cancel,
    onContextMenu: handle,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) handle(e);
    },
  };
}
