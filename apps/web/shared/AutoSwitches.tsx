import { useSyncExternalStore } from "react";
import { autoEnabled, setAutoEnabled, subscribeAuto, type AutoSlot } from "./fullAuto.js";

function Switch({ slot, owner, disabled }: { slot: AutoSlot; owner: string; disabled?: boolean }) {
  const checked = useSyncExternalStore(subscribeAuto, () => autoEnabled(slot), () => slot.configurable);
  const note = !slot.supported ? slot.configurable ? "設定のみ" : "未対応" : !slot.configurable ? "対象外" : slot.category;
  return <label className="auto-ability" data-category={slot.category}>
    <span>{slot.name}</span>
    <small>{note}</small>
    <input type="checkbox" role="switch" aria-label={owner + "の" + slot.name + "をフルオートで使用"}
      data-auto-key={slot.key} checked={checked} disabled={disabled || !slot.configurable}
      onChange={event => setAutoEnabled(slot, event.currentTarget.checked)} />
  </label>;
}

export function AutoSwitches({ owner, slots, disabled }: { owner: string; slots: AutoSlot[]; disabled?: boolean }) {
  return <div className="auto-abilities">
    {slots.map(slot => <Switch key={slot.key} {...{ owner, slot, disabled }} />)}
    {!slots.length && <small>対応アビリティなし</small>}
  </div>;
}
