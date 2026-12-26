"use client";

import { useState, useTransition } from "react";
import { STATUSES, type Deal, type Status } from "@/lib/object";
import { setStatus } from "../actions";

export function StatusSelect({ id, status, label, names }: { id: number; deal: Deal; status: Status; label: string; names: Record<Status, string> }) {
  const [value, setValue] = useState(status);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <label className="f">
      <span>{label}</span>
      <select
        value={value}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value as Status;
          setValue(next);
          start(async () => {
            const result = await setStatus(id, next);
            setError(result.error);
            if (result.error) setValue(value);
          });
        }}
      >
        {STATUSES.map((s) => <option key={s} value={s}>{names[s]}</option>)}
      </select>
      {error && <small className="err" role="alert">{error}</small>}
    </label>
  );
}
