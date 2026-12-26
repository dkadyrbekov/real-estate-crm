"use client";

import { SelectNow } from "@/components/select-now";
import { STATUSES, type Status } from "@/lib/object";
import { setStatus } from "../actions";

export function StatusSelect({ id, status, label, names }: { id: number; status: Status; label: string; names: Record<Status, string> }) {
  return <SelectNow label={label} value={status} options={STATUSES} names={names} save={(next) => setStatus(id, next)} />;
}
