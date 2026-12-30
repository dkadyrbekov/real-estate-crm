"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import type { Dict } from "@/i18n";
import { parseVcard, toContact, type PickedContact } from "@/lib/contact";
import { parsePhone } from "@/lib/phone";
import { Icon } from "./icons";
import { Note } from "./ui";

type Contacts = { select: (properties: string[]) => Promise<{ name?: string[]; tel?: string[] }[]> };
const contacts = () => (navigator as Navigator & { contacts?: Contacts }).contacts;

/** picker: браузер сам открывает контакты. iphone, android: телефон, но браузер этого не умеет. */
function support(): "picker" | "iphone" | "android" | "none" {
  if (typeof contacts()?.select === "function") return "picker";
  // iPad представляется компьютером Mac, но у Mac нет сенсорного экрана.
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return "iphone";
  return /Android/.test(navigator.userAgent) ? "android" : "none";
}
const noop = () => () => {};

/** Имя и номер из контактов телефона. На компьютере кнопки нет: контактов там нет. */
export function ContactPicker({ t, onPick }: { t: Dict; onPick: (contact: PickedContact) => void }) {
  const x = t.people.contact;
  const can = useSyncExternalStore(noop, support, () => "none" as const);
  const [help, setHelp] = useState(false);
  const [problem, setProblem] = useState<string>();
  const file = useRef<HTMLInputElement>(null);
  if (can === "none") return null;

  function done(contact: PickedContact) {
    setHelp(false);
    setProblem(!contact.phone ? x.noPhone : parsePhone(contact.phone) ? undefined : x.badPhone);
    onPick(contact);
  }
  async function open() {
    setProblem(undefined);
    if (can !== "picker") return setHelp(!help);
    try {
      const [picked] = await contacts()!.select(["name", "tel"]);
      // Закрыли, никого не выбрав.
      if (picked) done(toContact(picked.name?.[0] ?? "", picked.tel ?? []));
    } catch {
      setProblem(x.failed);
    }
  }
  async function read(chosen: File | undefined) {
    if (!chosen) return;
    // В карточке бывает фото, но не на мегабайты.
    const contact = chosen.size < 5_000_000 ? parseVcard(await chosen.text().catch(() => "")) : null;
    if (contact) done(contact);
    else setProblem(x.badFile);
  }

  return (
    <div className="stack" style={{ gap: 10 }}>
      <button type="button" className="btn line sm" style={{ alignSelf: "flex-start" }} aria-expanded={can === "picker" ? undefined : help} onClick={() => void open()}><Icon name="user" />{x.pick}</button>
      {help && can === "android" && <Note icon="user"><p>{x.android}</p></Note>}
      {help && can === "iphone" && (
        <Note icon="user">
          <p className="strong">{x.iphoneTitle}</p>
          <p>{x.iphone}</p>
          <p className="strong">{x.fileTitle}</p>
          <p>{x.fileText}</p>
          <button type="button" className="btn line sm" style={{ alignSelf: "flex-start" }} onClick={() => file.current?.click()}><Icon name="doc" />{x.file}</button>
          <input ref={file} type="file" accept=".vcf,text/vcard,text/x-vcard" hidden aria-label={x.file} onChange={(event) => { void read(event.target.files?.[0]); event.target.value = ""; }} />
        </Note>
      )}
      {problem && <p className="err" role="alert">{problem}</p>}
    </div>
  );
}
