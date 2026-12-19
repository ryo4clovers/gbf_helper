import * as React from "react";
import { closeEditor } from "./formation";
import { Input } from "./components/ui/input";

export function Art({ className, src, alt, fallback, children, job = false, ability = false }) {
  const [loaded, setLoaded] = React.useState(null),
    [failed, setFailed] = React.useState(null);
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

export function NumberField({ label, value, min = 0, max = 999999, onValue, nullable = false, ...props }) {
  const [draft, setDraft] = React.useState(null);
  function commit(event) {
    const input = event.currentTarget;
    const next = input.valueAsNumber;
    setDraft(null);
    if (!input.value && nullable && !input.validity.badInput) onValue(undefined);
    else if (Number.isInteger(next) && next >= min && next <= max && next !== value) onValue(next);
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
}) {
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('input:not(:disabled),select:not(:disabled),[aria-pressed="true"]')?.focus();
    return () => {
      if (dialog.open) dialog.close();
      previous?.focus?.();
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
export function settingsEvents(open) {
  if (!open) return {};
  const handle = (e) => {
    e.preventDefault();
    open();
  };
  return {
    onContextMenu: handle,
    onKeyDown: (e) => {
      if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) handle(e);
    },
  };
}
