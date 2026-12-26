"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import type { Dict } from "@/i18n";
import { cleanLink, FILE_TYPES, fileExt, linkName, MAX_COUNT, MAX_SIZE, type Extra, type ExtraKind, type FileKind } from "@/lib/extras";
import { stripLocation } from "@/lib/strip-location";
import { addLink, attachFile, extrasSaved, prepareUpload, removeExtras } from "./extra-actions";

/** saved: уже у объекта. Остальное добавлено сейчас и сохранится вместе с объектом. */
export type ExtraItem = { key: string; kind: ExtraKind; name: string; url?: string; file?: File; ext?: string; saved?: boolean };

export const fromExtra = (x: Extra): ExtraItem => ({ key: x.id, kind: x.kind, name: x.name ?? "", url: x.url ?? undefined, ext: x.ext ?? undefined, saved: true });

type Progress = (n: number, all: number, percent: number) => void;

/** Что могло остаться на сервере: записанное и то, что пробовали загрузить. */
export type Stored = Pick<Extra, "id" | "kind" | "ext">;

/** Убирает удалённое, добавляет новое. Что не загрузилось, остаётся в списке для повтора. */
export async function saveExtras(object: number, items: ExtraItem[], stored: Stored[], progress: Progress) {
  const kept = new Set(items.map((x) => x.key));
  const removed = stored.filter((x) => !kept.has(x.id));
  const waiting = items.filter((x) => !x.saved);
  if (!removed.length && !waiting.length) return { items, stored, failed: 0 };
  let error = removed.length ? (await removeExtras(object, removed).catch(() => ({ error: "network" }))).error : undefined;
  const left = error === undefined ? stored.filter((x) => kept.has(x.id)) : [...stored];
  let [n, failed] = [0, 0];
  const next: ExtraItem[] = [];
  for (const item of items) {
    if (item.saved) {
      next.push(item);
      continue;
    }
    const at = ++n;
    progress(at, waiting.length, 0);
    if (item.file && !left.some((x) => x.id === item.key)) left.push({ id: item.key, kind: item.kind, ext: item.ext! });
    const result = await (item.file ? sendFile(object, item, (percent) => progress(at, waiting.length, percent)) : sendLink(object, item)).catch(() => ({ error: "" }));
    if ("key" in result) {
      next.push(result);
      if (result.kind === "link") left.push({ id: result.key, kind: "link", ext: null });
    } else {
      failed++;
      error ||= result.error;
      next.push(item);
    }
  }
  await extrasSaved().catch(() => undefined);
  return { items: next, stored: left, failed, error };
}

async function sendLink(object: number, item: ExtraItem): Promise<ExtraItem | { error: string }> {
  const result = await addLink(object, item.url!, item.name);
  return "extra" in result ? { ...item, key: result.extra.id, saved: true } : { error: result.error! };
}

async function sendFile(object: number, item: ExtraItem, percent: (value: number) => void): Promise<ExtraItem | { error: string }> {
  const kind = item.kind as FileKind;
  const ext = item.ext!;
  const target = await prepareUpload(object, item.key, kind, ext);
  if (target.error !== undefined) return { error: target.error };
  if (target.url) await put(target.url, ext === "mp4" || ext === "mov" ? await stripLocation(item.file!) : item.file!, FILE_TYPES[kind][ext]!, percent);
  const { error } = await attachFile(object, item.key, kind, ext, item.name);
  return error === undefined ? { ...item, file: undefined, saved: true } : { error };
}

/** fetch не показывает, сколько уже отправлено, а 50 МБ с телефона уходят минуты. */
const put = (url: string, body: Blob, type: string, percent: (value: number) => void) => new Promise<void>((resolve, reject) => {
  const request = new XMLHttpRequest();
  request.upload.onprogress = ({ loaded, total }) => percent(Math.floor((loaded / total) * 100));
  request.onload = () => (request.status < 300 ? resolve() : reject(new Error(String(request.status))));
  request.onerror = () => reject(new Error("network"));
  request.open("PUT", url);
  request.setRequestHeader("Content-Type", type);
  request.setRequestHeader("Cache-Control", "max-age=31536000");
  request.send(body);
});

type Props = { items: ExtraItem[]; onChange: (change: (items: ExtraItem[]) => ExtraItem[]) => void; t: Dict };

/** Проверка до загрузки: тип, размер и сколько ещё можно. */
function useFiles({ items, onChange, t }: Props, kind: FileKind) {
  const x = t.object.extras;
  const [error, setError] = useState<string>();
  const add = (files: File[]) => {
    const free = MAX_COUNT[kind] - items.filter((i) => i.kind === kind).length;
    let problem = files.length > free ? x.tooMany : undefined;
    const good = files.slice(0, Math.max(0, free)).flatMap((file): ExtraItem[] => {
      const ext = fileExt(kind, file);
      if (!ext) problem = x.bad[kind];
      else if (file.size > MAX_SIZE[kind]) problem = x.big[kind];
      else return [{ key: crypto.randomUUID(), kind, name: file.name.slice(0, 200), file, ext }];
      return [];
    });
    setError(problem);
    if (good.length) onChange((now) => [...now, ...good]);
  };
  const button = (
    <label className="btn line sm pick">
      <Icon name={kind === "video" ? "video" : "doc"} />{x.add[kind]}
      <input
        type="file" multiple aria-label={x.add[kind]} accept={kind === "video" ? "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" : Object.keys(FILE_TYPES.document).map((ext) => `.${ext}`).join(",") + ",image/*"}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          add(files);
        }}
      />
    </label>
  );
  return { button, error: error && <p className="err" role="alert">{error}</p> };
}

function Rows({ items, onChange, t, kinds }: Props & { kinds: ExtraKind[] }) {
  const rows = items.filter((x) => kinds.includes(x.kind));
  if (!rows.length) return null;
  const icons = { video: "video", document: "doc", link: "link" } as const;
  return (
    <ul className="stack files" style={{ gap: 8 }}>
      {rows.map((item) => {
        const name = item.name || (item.url ? linkName(item.url) : t.object.extras.kind[item.kind]);
        return (
          <li key={item.key} className="row">
            <Icon name={icons[item.kind]} />
            <span className="grow">{name}{!item.saved && <small> {t.object.extras.unsaved}</small>}</span>
            <button type="button" className="btn icon soft" aria-label={t.object.extras.remove(name)} onClick={() => onChange((now) => now.filter((x) => x.key !== item.key))}><Icon name="x" /></button>
          </li>
        );
      })}
    </ul>
  );
}

export function VideoEditor(props: Props) {
  const { button, error } = useFiles(props, "video");
  return (
    <div className="stack">
      <Rows {...props} kinds={["video"]} />
      <div>{button}</div>
      {error}
      <p className="muted">{props.t.object.extras.videoHint}</p>
    </div>
  );
}

/** Ссылка, которую вводят прямо сейчас. Живёт в форме: сохранение объекта добавит и её. */
export type LinkDraft = { url: string; name: string; bad?: boolean };

export const linkItem = (draft: LinkDraft): ExtraItem | null => {
  const url = cleanLink(draft.url);
  return url ? { key: crypto.randomUUID(), kind: "link", name: draft.name.trim(), url } : null;
};

export function DocsEditor(props: Props & { link?: LinkDraft; setLink: (link?: LinkDraft) => void }) {
  const { items, onChange, t, link, setLink } = props;
  const x = t.object.extras;
  const { button, error } = useFiles(props, "document");
  const full = items.filter((i) => i.kind === "link").length >= MAX_COUNT.link;
  const bad = link?.bad && (full ? x.tooMany : x.linkBad);
  const add = () => {
    const item = full ? null : linkItem(link!);
    if (!item) return setLink({ ...link!, bad: true });
    onChange((now) => [...now, item]);
    setLink(undefined);
  };
  /** Enter в этих полях добавляет ссылку, а не отправляет весь объект. */
  const enter = (event: React.KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    add();
  };
  return (
    <div className="stack">
      <Rows {...props} kinds={["document", "link"]} />
      {link ? (
        <div className="stack">
          <div className="g2 one">
            <label className={`f ${bad ? "check" : ""}`}><span>{x.linkUrl}</span><input name="link" type="url" inputMode="url" autoFocus autoComplete="off" value={link.url} onKeyDown={enter} onChange={(event) => setLink({ ...link, url: event.target.value, bad: false })} />{bad && <small role="alert">{bad}</small>}</label>
            <label className="f"><span>{x.linkName}</span><input autoComplete="off" maxLength={200} value={link.name} placeholder={x.linkExample} onKeyDown={enter} onChange={(event) => setLink({ ...link, name: event.target.value })} /></label>
          </div>
          <div className="row"><button type="button" className="btn sm" onClick={add}>{x.linkSave}</button><button type="button" className="btn line sm" onClick={() => setLink(undefined)}>{t.common.cancel}</button></div>
        </div>
      ) : (
        <div className="row wrap">{button}<button type="button" className="btn line sm" onClick={() => setLink({ url: "", name: "" })}><Icon name="link" />{x.add.link}</button></div>
      )}
      {error}
      <p className="muted">{x.docsHint}</p>
    </div>
  );
}
