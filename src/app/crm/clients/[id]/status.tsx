"use client";

import { SelectNow } from "@/components/select-now";
import { CLIENT_STATUSES, type ClientStatus } from "@/lib/person";
import { setClientStatus } from "../../people-actions";

export function ClientStatusSelect({ id, status, label, names }: { id: number; status: ClientStatus; label: string; names: Record<ClientStatus, string> }) {
  return <SelectNow label={label} value={status} options={CLIENT_STATUSES} names={names} save={(next) => setClientStatus(id, next)} />;
}
