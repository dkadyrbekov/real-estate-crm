"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ContactPicker } from "@/components/contact-picker";
import { Icon } from "@/components/icons";
import { Note, Private, Section } from "@/components/ui";
import { getDict, type Dict, type Lang } from "@/i18n";
import type { PickedContact } from "@/lib/contact";
import { applyHeard, type Heard } from "@/lib/dictation";
import { CHOICES, groups, leaks, LISTS, money, parseObject, REQUIRED, type ChoiceField, type Deal, type Field, type FieldErrors, type ListField, type TextField, type Values } from "@/lib/object";
import { formatPhone, parsePhone } from "@/lib/phone";
import type { PhotoRef } from "@/lib/photo-url";
import type { Extra } from "@/lib/extras";
import type { OwnerValues } from "@/lib/person";
import { findOwner, saveObject, type FoundOwner } from "./actions";
import { Dictation } from "./dictation";
import { DocsEditor, fromExtra, linkItem, saveExtras, VideoEditor, type ExtraItem, type LinkDraft, type Stored } from "./extras-editor";
import { fromSaved, PhotoEditor, savePhotos, type PhotoItem } from "./photo-editor";

type Props = {
  lang: Lang; id: number | null; initial: Values; photos: PhotoRef[]; extras?: Extra[];
  /** Объект, которому принадлежат фото: он сам или тот, с которого копируем. */
  source?: number;
  copied?: boolean; shared?: boolean;
  /** Агент объекта: его хозяева привязываются, чужие только подсказываются. */
  agent: string;
  /** Уже записанные хозяева этого агента: подсказка под полем телефона. */
  owners: OwnerValues[];
  draftKey: string;
  /** Объект изменили после черновика: черновик устарел. */
  version?: string;
};

const noop = () => () => {};

/** Черновик лежит в браузере, поэтому форма оживает только после загрузки страницы. */
export function ObjectForm(props: Props) {
  const ready = useSyncExternalStore(noop, () => true, () => false);
  return <Editor key={String(ready)} {...props} ready={ready} />;
}

function readDraft(key: string, version: string | undefined, initial: Values): Values | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    return saved && saved.version === version ? { ...initial, ...saved.values } : null;
  } catch {
    return null;
  }
}

const USEFUL: Record<Deal, TextField[]> = {
  sale: ["area", "floor", "landmark", "year", "renovation", "housing_class", "description"],
  rent: ["area", "floor", "landmark", "furniture", "deposit", "description"],
};
const OWNER = ["owner_first_name", "owner_last_name", "owner_phone2"] as const;
const MONEY: TextField[] = ["price", "final_price", "deposit"];

function Editor({ lang, id: savedId, initial, photos, extras = [], source, copied, shared, agent, owners: known, draftKey, version, ready }: Props & { ready: boolean }) {
  const t = getDict(lang);
  const x = t.object;
  const router = useRouter();
  const [draft] = useState(() => (ready ? readDraft(draftKey, version, initial) : null));
  const [restored, setRestored] = useState(draft !== null);
  const [v, setValues] = useState<Values>(draft ?? initial);
  const [id, setId] = useState(savedId);
  const [items, setItems] = useState<PhotoItem[]>(() => (source ? photos.map((p) => fromSaved(source, p)) : []));
  const [files, setFiles] = useState<ExtraItem[]>(() => extras.map(fromExtra));
  const [link, setLink] = useState<LinkDraft>();
  /** Что уже лежит у объекта, с учётом неудачных попыток сохранить: отсюда видно, что человек убрал. */
  const stored = useRef<{ photos: string[]; extras: Stored[] }>({ photos: source === savedId ? photos.map((p) => p.id) : [], extras });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [owners, setOwners] = useState<FoundOwner[]>([]);
  const [checkedPhone, setCheckedPhone] = useState<string | null>(null);
  const [second, setSecond] = useState<FoundOwner[]>([]);
  /** Что заполнено с голоса и что из этого проверить, за все записи. Поправленное руками отсюда уходит. */
  const [said, setSaid] = useState<{ texts: string[]; filled: Field[]; check: Field[]; empty: boolean }>();

  /** Чьи имя и второй телефон сейчас в форме. filled: их подставила форма, а не набрал человек. */
  const shown = useRef({ phone: parsePhone(v.owner_phone), checked: false, filled: savedId === null && initial.owner_phone !== "" });
  const dirty = v !== initial;
  useEffect(() => {
    if (dirty && id === savedId) localStorage.setItem(draftKey, JSON.stringify({ version, values: v }));
  }, [draftKey, version, dirty, id, savedId, v]);

  const set = (patch: Partial<Values>) => {
    setValues((now) => ({ ...now, ...patch }));
    setErrors((now) => Object.fromEntries(Object.entries(now).filter(([key]) => !(key in patch))));
    const kept = (key: Field) => !(key in patch) || patch[key] === v[key];
    setSaid((now) => now && { ...now, filled: now.filled.filter(kept), check: now.check.filter(kept) });
  };

  /** Имя и второй телефон идут за телефоном хозяина: сменился номер, показываем то, что записано за новым. dictated: сказано вместе с номером, это не стираем. Возвращает, что поменялось в форме. */
  async function checkOwner(dictated: Partial<Values> = {}): Promise<Partial<Values>> {
    const phone = parsePhone(dictated.owner_phone ?? v.owner_phone);
    if (!phone || (phone === shown.current.phone && shown.current.checked)) return {};
    const changed = phone !== shown.current.phone;
    const previous = shown.current;
    const { filled } = previous;
    shown.current = { phone, checked: true, filled: false };
    const patch: Partial<Values> = { owner_phone: formatPhone(phone) };
    const own = phone === parsePhone(initial.owner_phone);
    if (own && changed) for (const key of OWNER) patch[key] = dictated[key] || initial[key];
    const found = own && savedId !== null ? [] : await findOwner(phone).catch((error) => {
      // Связь пропала: сохранение спросит ещё раз.
      shown.current = previous;
      throw error;
    });
    setOwners(found);
    setCheckedPhone(phone);
    const known = found.find((o) => o.agent.id === agent && o.visible);
    if (known && (!own || savedId === null)) {
      // Чего у хозяина ещё не записано, то можно дополнить отсюда.
      const typed = (key: (typeof OWNER)[number]) => dictated[key] ?? (own ? v[key] : "");
      patch.owner_first_name = known.first_name || typed("owner_first_name");
      patch.owner_last_name = known.last_name || typed("owner_last_name");
      patch.owner_phone2 = known.phone2 ? formatPhone(known.phone2) : typed("owner_phone2");
      shown.current.filled = true;
    } else if (!own && filled) {
      // Подставленное от прежнего хозяина новому не достаётся.
      for (const key of OWNER) patch[key] = dictated[key] ?? "";
    }
    set(patch);
    return patch;
  }

  /** Второй телефон только предупреждает: привязка идёт по основному. */
  async function checkSecond(value = v.owner_phone2) {
    const phone = parsePhone(value);
    setSecond(phone && phone !== parsePhone(initial.owner_phone2) ? await findOwner(phone) : []);
  }

  async function hear(text: string, heard: Heard) {
    const { patch, filled, check } = applyHeard(v, heard, savedId === null && !copied);
    // Данные записанного хозяина меняют в его карточке: сказанное имя относится к нему, только если назван другой номер.
    if (!patch.owner_phone || parsePhone(patch.owner_phone) === parsePhone(v.owner_phone)) for (const key of OWNER) if (linked?.[key]) delete patch[key];
    // Названы другой номер и другое имя: неназванное от прежнего хозяина новому не достаётся.
    const before = parsePhone(v.owner_phone);
    const otherName = (["owner_first_name", "owner_last_name"] as const).some((key) => patch[key] && v[key].trim() && patch[key].toLowerCase() !== v[key].trim().toLowerCase());
    if (before && patch.owner_phone && parsePhone(patch.owner_phone) !== before && otherName) for (const key of OWNER) patch[key] ??= "";
    set(patch);
    let owner: Partial<Values> = {};
    try {
      if (patch.owner_phone) owner = await checkOwner(patch);
      if (patch.owner_phone2) await checkSecond(patch.owner_phone2);
    } catch {
      // Связь пропала: заполненное остаётся, хозяина сверит сохранение.
    }
    const fromVoice = (key: Field) => key in patch && (key === "owner_phone" || !(key in owner) || owner[key] === patch[key]);
    const fresh = filled.filter(fromVoice);
    // Сомнительное из прошлых записей остаётся отмеченным, пока его не поправят или не назовут заново.
    const older = (keys: Field[] = []) => keys.filter((key) => !fresh.includes(key));
    setSaid((now) => ({ texts: [...(now?.texts ?? []), text], filled: [...older(now?.filled), ...fresh], check: [...older(now?.check), ...check.filter(fromVoice)], empty: Object.keys(patch).length === 0 }));
  }

  /** Контакт заменяет хозяина целиком. Номер тот же: пустым и чужим именем записанное не затираем. */
  async function pick(contact: PickedContact) {
    const patch: Partial<Values> = { owner_phone: contact.phone, owner_phone2: contact.phone2, owner_first_name: contact.first_name, owner_last_name: contact.last_name };
    const phone = parsePhone(contact.phone);
    if (phone && phone === parsePhone(v.owner_phone)) for (const key of OWNER) if (!patch[key] || linked?.[key]) delete patch[key];
    set(patch);
    try {
      await checkOwner(patch);
      await checkSecond(patch.owner_phone2);
    } catch {
      // Связь пропала: заполненное остаётся, хозяина сверит сохранение.
    }
  }

  function fail(message: string, fields: FieldErrors = {}) {
    setBusy(undefined);
    setError(message);
    setErrors(fields);
    const first = Object.keys(fields)[0];
    if (first) requestAnimationFrame(() => document.querySelector<HTMLElement>(`form [name="${first}"]`)?.focus());
  }

  async function submit() {
    setError(undefined);
    const check = parseObject(v);
    if (Object.keys(check.errors).length) return fail(x.err.check, check.errors);
    // Ссылку ввели, но «Добавить» не нажали: добавляем сами или показываем, что в ней не так.
    let list = files;
    if (link?.url.trim()) {
      const item = linkItem(link);
      if (!item) {
        setLink({ ...link, bad: true });
        fail(x.err.check);
        requestAnimationFrame(() => document.querySelector<HTMLElement>('form [name="link"]')?.focus());
        return;
      }
      list = [...files, item];
      setFiles(list);
      setLink(undefined);
    }
    setBusy(x.form.saving);
    try {
      // Enter в поле телефона: форма ещё не успела подставить хозяина.
      const saved = await saveObject(id, { ...v, ...(await checkOwner()) });
      if ("error" in saved) return fail(saved.error, saved.fields);
      // Дальше повторное нажатие правит этот же объект, а не создаёт второй.
      setId(saved.id);
      localStorage.removeItem(draftKey);
      const result = await savePhotos(saved.id, items, stored.current.photos, (n, all) => setBusy(x.form.uploading(n, all)));
      setItems(result.items);
      stored.current.photos = [...new Set([...(result.error ? stored.current.photos : []), ...result.items.flatMap((i) => (i.saved && i.object === saved.id ? [i.saved.id] : []))])];
      const more = await saveExtras(saved.id, list, stored.current.extras, (n, all, percent) => setBusy(x.extras.uploading(n, all, percent)));
      setFiles(more.items);
      stored.current.extras = more.stored;
      if (result.failed) return fail(x.form.photosFailed(result.failed));
      if (more.failed) return fail([x.extras.failed(more.failed), more.error].filter(Boolean).join(" "));
      if (result.error !== undefined || more.error !== undefined) return fail(result.error || more.error || t.errors.failed);
      router.push(`/crm/objects/${saved.id}`);
    } catch {
      fail(t.errors.failed);
    }
  }

  const label = (key: TextField) => (key === "price" && v.deal === "rent" ? x.f.rent : x.f[key]);
  const hint = (key: TextField, extra?: string) => (errors[key] ? x.err[errors[key]] : said?.check.includes(key) ? x.voice.unsure : extra);
  const mark = (key: TextField) => `f ${said?.filled.includes(key) ? "voice" : ""} ${errors[key] || said?.check.includes(key) ? "check" : ""}`;
  const input = (key: TextField, props: { hint?: string; type?: string; mode?: "numeric" | "decimal" | "tel"; onBlur?: () => void; warn?: boolean; list?: string; readOnly?: boolean } = {}) => (
    <label className={mark(key)}>
      <span>{label(key)}</span>
      <input
        name={key} value={v[key]} type={props.type ?? "text"} inputMode={props.mode} list={props.list} readOnly={props.readOnly} autoComplete="off" aria-invalid={Boolean(errors[key])}
        onChange={(event) => set({ [key]: event.target.value })}
        onBlur={() => {
          const digits = v[key].replace(/[\s₸]/g, "");
          if (MONEY.includes(key) && /^\d+$/.test(digits)) set({ [key]: groups(Number(digits)) });
          props.onBlur?.();
        }}
      />
      {hint(key, props.hint) && <small>{hint(key, props.hint)}</small>}
      {props.warn && <small className="err">{x.form.leak}</small>}
    </label>
  );
  const select = (key: ChoiceField) => (
    <label className={mark(key)}>
      <span>{x.f[key]}</span>
      <select name={key} value={v[key]} aria-invalid={Boolean(errors[key])} onChange={(event) => set({ [key]: event.target.value })}>
        <option value="">{x.form.none}</option>
        {CHOICES[key].map((o) => <option key={o} value={o}>{(x.opt[key] as Record<string, string>)[o]}</option>)}
      </select>
      {hint(key) && <small>{hint(key)}</small>}
    </label>
  );
  const area = (key: "description" | "note", warn = false) => (
    <label className={mark(key)}>
      <span>{x.f[key]}</span>
      <textarea name={key} value={v[key]} aria-invalid={Boolean(errors[key])} rows={4} onChange={(event) => set({ [key]: event.target.value })} />
      {hint(key) && <small>{hint(key)}</small>}
      {warn && <small className="err">{x.form.leak}</small>}
    </label>
  );
  const chips = (key: ListField) => (
    <div className={`stack said ${said?.filled.includes(key) ? "voice" : ""}`}>
    <div className="chips" role="group" aria-label={x.f[key]}>
      {LISTS[key].map((o) => {
        const on = v[key].includes(o);
        return <button key={o} type="button" className="chip" aria-pressed={on} onClick={() => set({ [key]: on ? v[key].filter((y) => y !== o) : [...v[key], o] })}>{(x.list[key] as Record<string, string>)[o]}</button>;
      })}
    </div>
    {said?.check.includes(key) && <small>{x.voice.unsure}</small>}
    </div>
  );

  const closedTo = shared ? x.privateShared : x.privateAdmin;
  const sale = v.deal === "sale";
  const parsed = parseObject(v).data;
  const perMeter = sale && Number(parsed.price) > 0 && Number(parsed.area) > 0 ? x.perMeter(money(Number(parsed.price) / Number(parsed.area))) : undefined;
  const missing = REQUIRED.filter((key) => !v[key].trim());
  const useful = USEFUL[v.deal].filter((key) => !v[key].trim());
  const others = [...new Map([...owners, ...second].filter((o) => o.agent.id !== agent).map((o) => [o.agent.id, o])).values()];
  // Объект привяжется к уже записанному хозяину: его данные меняют в его карточке, отсюда база их не возьмёт.
  const phone = parsePhone(v.owner_phone);
  const same = savedId !== null && phone === parsePhone(initial.owner_phone);
  const mine = owners.find((o) => o.agent.id === agent && o.visible);
  const linked: Partial<OwnerValues> | undefined = same || !phone ? undefined
    : known.find((o) => o.owner_phone === formatPhone(phone))
      ?? (mine && phone === checkedPhone ? { owner_first_name: mine.first_name ?? "", owner_last_name: mine.last_name ?? "", owner_phone2: mine.phone2 ?? "" } : undefined);
  const own = (key: (typeof OWNER)[number]) => ({ readOnly: Boolean(linked?.[key]) });

  return (
    <>
      <div className="top">
        <Link href={savedId ? `/crm/objects/${savedId}` : "/crm/objects"} className="btn icon soft" aria-label={t.common.back}><Icon name="back" /></Link>
        <h1>{savedId ? x.form.editing(savedId) : said ? x.voice.check : x.form.new}</h1>
      </div>
      {copied && source && <Note icon="copy"><p>{x.form.copied(source)}</p></Note>}
      {restored && (
        <Note icon="edit">
          <p>{x.form.restored}</p>
          <button type="button" className="btn line sm" style={{ alignSelf: "flex-start" }} onClick={() => {
            localStorage.removeItem(draftKey);
            setValues(initial);
            shown.current = { phone: parsePhone(initial.owner_phone), checked: false, filled: savedId === null && initial.owner_phone !== "" };
            setErrors({});
            setOwners([]);
            setSecond([]);
            setRestored(false);
          }}>{x.form.discard}</button>
        </Note>
      )}
      <Note icon="mic">
        {said ? (
          <div role="status" className="stack" style={{ gap: 6 }}>
            {said.empty && <p className="strong">{x.voice.nothing}</p>}
            {said.filled.length > 0 && <p className="strong">{x.voice.filled(said.filled.length)}{said.check.length > 0 && `. ${x.voice.doubtful(said.check.length)}`}</p>}
            {said.texts.map((text, i) => <p key={i}>«{text}»</p>)}
          </div>
        ) : <p><span className="strong">{x.voice.lead}</span> {savedId ? x.voice.editText : x.voice.text}</p>}
        <Dictation t={x.voice} deal={v.deal} again={said !== undefined} disabled={!ready || busy !== undefined} onHeard={hear} />
      </Note>
      <form onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate>
        <fieldset className="plain" disabled={!ready || busy !== undefined}>
          <div className="two">
            <div className="stack" style={{ gap: 28 }}>
              {savedId === null && !copied && (
                <Section title={x.form.dealTitle}>
                  <div className="seg" style={{ maxWidth: 360 }}>
                    {(["sale", "rent"] as const).map((d) => <button key={d} type="button" aria-pressed={v.deal === d} onClick={() => set({ deal: d })}>{x.form.deal[d]}</button>)}
                  </div>
                </Section>
              )}
              <Section title={x.form.owner}>
                <Private label={closedTo}>
                  <ContactPicker t={t} onPick={(contact) => void pick(contact)} />
                  <div className="g2 one">{input("owner_phone", { type: "tel", list: "owners", hint: known.length ? x.form.ownerPick : undefined, onBlur: () => void checkOwner() })}{input("owner_phone2", { type: "tel", onBlur: () => void checkSecond(), ...own("owner_phone2") })}{input("owner_first_name", own("owner_first_name"))}{input("owner_last_name", own("owner_last_name"))}</div>
                  <datalist id="owners">{known.map((o) => <option key={o.owner_phone} value={o.owner_phone}>{[o.owner_first_name, o.owner_last_name].filter(Boolean).join(" ")}</option>)}</datalist>
                </Private>
                {linked && <Note icon="user"><p>{x.form.ownerMine}</p></Note>}
                {others.map((o) => (
                  <Note key={o.agent.id} icon="warn" tone="warn">
                    <p className="strong">{(o.agent.dismissed ? x.form.ownerGone : x.form.ownerOther)(o.agent.name)}</p>
                    <p>{o.agent.dismissed ? x.form.ownerGoneText : x.form.ownerOtherText}</p>
                    {o.agent.phone && <a className="btn line sm" style={{ alignSelf: "flex-start" }} href={`tel:${o.agent.phone}`}><Icon name="phone" />{x.call}</a>}
                  </Note>
                ))}
              </Section>
              <Section title={x.form.address}>
                <div className="g2 one">
                  {select("district")}
                  {input("street", { warn: leaks(v.street, true) })}
                  {input("complex", { warn: leaks(v.complex) })}
                  {input("landmark", { warn: leaks(v.landmark) })}
                </div>
                <Private label={closedTo}><div className="g3">{input("house")}{input("entrance")}{input("flat")}</div></Private>
              </Section>
              <Section title={x.form.flat}>
                <div className="g4">
                  {input("rooms", { mode: "numeric" })}{input("area", { mode: "decimal" })}{input("floor", { mode: "numeric" })}{input("floors", { mode: "numeric" })}
                  {input("kitchen_area", { mode: "decimal" })}{input("year", { mode: "numeric" })}{sale && input("ceiling", { mode: "decimal" })}{select("bathroom")}{select("lift")}
                </div>
                {sale && <div className="g2 one">{select("housing_class")}{select("building")}</div>}
              </Section>
              <Section title={sale ? x.form.price : x.form.rent}>
                <div className="g2 one">
                  {input("price", { mode: "numeric", hint: perMeter })}
                  {sale ? select("exchange") : <>{input("deposit", { mode: "numeric" })}{select("utilities")}{input("available_from", { type: "date" })}</>}
                </div>
                {sale && <Private label={closedTo}><div className="g2 one">{input("final_price", { mode: "numeric", hint: x.finalHint })}</div></Private>}
              </Section>
              <Section title={x.form.state}>
                <div className="g2 one">{select("renovation")}{select("furniture")}</div>
                {sale ? chips("features") : <><h3>{x.form.appliances}</h3>{chips("appliances")}<h3>{x.form.tenants}</h3>{chips("tenants")}</>}
              </Section>
              <Section title={x.extras.media}><PhotoEditor items={items} onChange={setItems} t={t} /><VideoEditor items={files} onChange={setFiles} t={t} /></Section>
              <Section title={x.form.text}>{area("description", leaks(v.description))}</Section>
              <Section id="papers" title={x.extras.papersAndNote}><Private label={closedTo}><DocsEditor items={files} onChange={setFiles} t={t} link={link} setLink={setLink} />{area("note")}</Private></Section>
            </div>
            <Summary t={t} missing={missing.map(label)} useful={[...useful.map(label), ...(items.length ? [] : [x.form.photos])]}>
              {error && <p className="err" role="alert">{error}</p>}
              <button type="submit" className="btn wide">{busy ?? x.form.save}</button>
              <p className="small muted">{x.form.draft}</p>
            </Summary>
          </div>
        </fieldset>
      </form>
    </>
  );
}

function Summary({ t, missing, useful, children }: { t: Dict; missing: string[]; useful: string[]; children: ReactNode }) {
  const { form } = t.object;
  const list = (names: string[]) => <ul className="stack" style={{ gap: 6 }}>{names.map((name) => <li key={name}>{name}</li>)}</ul>;
  return (
    <aside className="stack formside">
      {missing.length ? <><h3>{form.need}</h3>{list(missing)}</> : <><h3>{form.ready}</h3><p>{form.readyText}</p></>}
      {!missing.length && useful.length > 0 && <><p className="strong">{form.useful}</p>{list(useful)}</>}
      {children}
    </aside>
  );
}
