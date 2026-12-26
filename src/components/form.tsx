"use client";

import { useActionState, useState, type ComponentProps, type ReactNode } from "react";
import type { FormState } from "@/lib/form-state";

/** Форма с серверным действием: показывает ошибку или «готово» и не даёт отправить дважды. */
export function Form({ action, submit, tone = "", children, wide = true, after }: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  submit: ReactNode;
  tone?: string;
  wide?: boolean;
  children?: ReactNode;
  after?: ReactNode;
}) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form
      action={run}
      // После ошибки React очищает поля формы, а человеку надо исправить, а не набрать заново.
      onReset={(event) => event.preventDefault()}
    >
      {children}
      {state.error && <p className="err" role="alert">{state.error}</p>}
      {state.done && <p className="st on" role="status">{state.done}</p>}
      <button className={`btn ${wide ? "wide" : ""} ${tone}`} disabled={pending} type="submit">{submit}</button>
      {after}
    </form>
  );
}

export function Field({ label, hint, ...input }: { label: string; hint?: string } & ComponentProps<"input">) {
  return (
    <label className="f">
      <span>{label}</span>
      <input {...input} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** Действие с вопросом «точно?»: раскрывается на месте, без окна браузера. */
export function Confirm({ open, tone = "line", ask, cancel, children }: { open: ReactNode; tone?: string; ask: string; cancel: string; children: ReactNode }) {
  const [shown, show] = useState(false);
  if (!shown) return <button type="button" className={`btn ${tone}`} onClick={() => show(true)}>{open}</button>;
  return (
    <div className="ask grow">
      <p>{ask}</p>
      {children}
      <button type="button" className="btn line" onClick={() => show(false)}>{cancel}</button>
    </div>
  );
}
