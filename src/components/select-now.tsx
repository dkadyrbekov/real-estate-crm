"use client";

import { useState, useTransition } from "react";

/** Список, который сохраняет выбор сразу. Не вышло: возвращает прежнее значение и говорит почему. */
export function SelectNow<T extends string>({ label, value: saved, options, names, save }: {
  label: string; value: T; options: readonly T[]; names: Record<T, string>; save: (next: T) => Promise<{ error?: string }>;
}) {
  const [value, setValue] = useState(saved);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <label className="f">
      <span>{label}</span>
      <select
        value={value}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value as T;
          setValue(next);
          start(async () => {
            const result = await save(next);
            setError(result.error);
            if (result.error) setValue(value);
          });
        }}
      >
        {options.map((o) => <option key={o} value={o}>{names[o]}</option>)}
      </select>
      {error && <small className="err" role="alert">{error}</small>}
    </label>
  );
}
