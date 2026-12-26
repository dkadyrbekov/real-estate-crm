"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import type { FormState } from "@/lib/form-state";

type Texts = { title: string; label: string; hint: string; whatsapp: string; copy: string; copied: string; open: string };

/** Временный пароль виден один раз: он живёт только в ответе на действие. */
export function SecretForm({ action, texts, submit, children }: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  texts: Texts;
  submit: string;
  children?: ReactNode;
}) {
  const [state, run, pending] = useActionState(action, {});
  const [copied, setCopied] = useState(false);
  const { secret } = state;
  if (secret) {
    return (
      <div className="stack" role="status">
        <h2>{texts.title}</h2>
        <div className="note"><div className="stack" style={{ gap: 6 }}><p>{texts.label}</p><p className="secret">{secret.password}</p><p>{texts.hint}</p></div></div>
        <a className="btn wide" href={secret.whatsapp} target="_blank" rel="noreferrer">{texts.whatsapp}</a>
        <button type="button" className="btn line wide" onClick={() => navigator.clipboard.writeText(secret.message).then(() => setCopied(true))}>
          {copied ? texts.copied : texts.copy}
        </button>
        <Link className="btn soft wide" href={secret.href as "/crm/staff"}>{texts.open}</Link>
      </div>
    );
  }
  return (
    <form action={run} onReset={(event) => event.preventDefault()}>
      {children}
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <button className="btn wide" disabled={pending}>{submit}</button>
    </form>
  );
}
