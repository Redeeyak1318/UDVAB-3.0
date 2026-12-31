"use client";

import { useId, useState } from "react";

type Props = {
  name: string;
  label: string;
  /** Local wall time, YYYY-MM-DDTHH:mm[:ss], already in the dashboard timezone. */
  initial?: string;
  error?: string;
  onValueChange?: (value: string) => void;
};

function split(value: string) {
  const hours = Number(value.slice(11, 13));
  return {
    day: value.slice(0, 10),
    hour: value ? String(hours % 12 || 12).padStart(2, "0") : "",
    minute: value.slice(14, 16),
    period: !value ? "" : hours >= 12 ? "PM" : "AM",
  };
}

export function dateTimeCaption(value: string) {
  const { day, hour, minute, period } = split(value);
  return day + " " + hour + ":" + minute + " " + period;
}

function combine({ day, hour, minute, period }: ReturnType<typeof split>) {
  if (!day || !period || !/^(0?[1-9]|1[0-2])$/.test(hour) || !/^[0-5]?[0-9]$/.test(minute)) return "";
  const hours = Number(hour) % 12 + (period === "PM" ? 12 : 0);
  return day + "T" + String(hours).padStart(2, "0") + ":" + minute.padStart(2, "0");
}

export function DateTimeInput({ name, label, initial = "", error, onValueChange }: Props) {
  const id = useId();
  const [parts, setParts] = useState(() => split(initial));
  const [edited, setEdited] = useState(false);
  const required = Boolean(parts.day || parts.hour || parts.minute || parts.period);
  function update(change: Partial<typeof parts>) {
    const next = { ...parts, ...change };
    setParts(next);
    setEdited(true);
    onValueChange?.(combine(next));
  }
  const attrs = { required, "aria-invalid": !!error, "aria-describedby": error ? id : undefined };
  return <div className="grid min-w-0 gap-2" role="group" aria-label={label} data-date-time>
    <input type="hidden" name={name} value={edited ? combine(parts) : initial} />
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <label className="font-semibold" htmlFor={id + "-date"}>{label}</label>
      <button type="button" className="min-h-11 text-sm underline" aria-label={"Clear " + label}
        onClick={() => update(split(""))}>Clear</button>
    </div>
    <div className="field">
      <input {...attrs} id={id + "-date"} type="date" value={parts.day}
        onChange={e => update({ day: e.target.value })} />
    </div>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)] gap-2 text-sm">
      {(["hour", "minute"] as const).map(key => <label key={key} className="field">
        {key === "hour" ? "Hour" : "Minute"}
        <input {...attrs} type="text" inputMode="numeric" maxLength={2} value={parts[key]}
          placeholder={key === "hour" ? "01" : "00"}
          pattern={key === "hour" ? "0?[1-9]|1[0-2]" : "[0-5]?[0-9]"}
          title={key === "hour" ? "Enter 01–12" : "Enter 00–59"}
          onChange={e => update({ [key]: e.target.value })}
          onBlur={() => {
            if (/^[0-9]$/.test(parts[key])) update({ [key]: "0" + parts[key] });
          }} />
      </label>)}
      <label className="field">AM/PM
        <select {...attrs} value={parts.period} onChange={e => update({ period: e.target.value })}>
          <option value="">—</option>
          <option>AM</option><option>PM</option>
        </select>
      </label>
    </div>
    {error && <small id={id} role="alert">{error}</small>}
  </div>;
}

export function validateDateTimes(form: HTMLFormElement) {
  for (const input of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-date-time] :is(input,select)")) {
    if (!input.reportValidity()) return false;
  }
  return true;
}
