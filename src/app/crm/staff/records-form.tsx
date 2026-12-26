"use client";

import { useState } from "react";
import { Form } from "@/components/form";
import { getDict, type Dict, type Lang } from "@/i18n";
import { decideRecords } from "./actions";

type Choice = keyof Dict["staff"]["records"]["choice"];

/** Что делать с записями уволенного. state: закрыты от агентов, открыты им или часть так, часть так. */
export function RecordsForm({ lang, id, state, agents }: { lang: Lang; id: string; state: "closed" | "open" | "mixed"; agents: { id: string; full_name: string }[] }) {
  const t = getDict(lang).staff.records;
  const choices: Choice[] = [...(state !== "open" ? ["open" as const] : []), ...(state !== "closed" ? ["close" as const] : []), "transfer"];
  const [choice, choose] = useState<Choice>(choices[0]!);
  // После решения открытое меняется на закрытое и наоборот.
  const now = choices.includes(choice) ? choice : choices[0]!;
  return (
    <Form action={decideRecords.bind(null, id)} submit={t.submit[now]} wide={false}>
      {choices.map((x) => (
        <label key={x} className="opt">
          <input type="radio" name="choice" value={x} checked={now === x} onChange={() => choose(x)} />
          <span><span className="strong">{t.choice[x]}</span>{t.hint[x]}</span>
        </label>
      ))}
      {now === "transfer" && (
        <label className="f">
          <span>{t.to}</span>
          <select name="to" required defaultValue="">
            <option value="" disabled>{t.pick}</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}
          </select>
        </label>
      )}
    </Form>
  );
}
