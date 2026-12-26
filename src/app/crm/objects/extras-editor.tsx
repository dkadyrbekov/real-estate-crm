"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import type { Dict } from "@/i18n";
import { cleanLink, FILE_TYPES, fileExt, linkName, MAX_COUNT, MAX_SIZE, type Extra, type ExtraKind, type FileKind } from "@/lib/extras";
import { stripLocation } from "@/lib/strip-location";
import { addLink, attachFile, extrasSaved, prepareUpload, removeExtras } from "./extra-actions";

/** saved: уже у объекта. Остальное добавлено сейчас и сохранится вместе с объектом. */
export type ExtraItem = { key: string; kind: ExtraKind; name: string; url?: string; file?: File; ext?: string; saved?: boolean };

export const fromExtra = (x: Extra): ExtraItem => ({ key: x.id, kind: x.kind, name: x.name ?? "", url: x.url ?? undefined, ext: x.ext ?? undefined, saved: true });

type Progress = (n: number, all: number, percent: number) => void;

/** Убирает удалённое, добавляет новое. Что не загрузилось, остаётся в списке для повтора. */
export async function saveExtras(object: number, items: ExtraItem[], original: string[], progress: Progress) {
  const kept = new Set(items.map((x) => x.key));
  const removed = original.filter((id) => !kept.has(id));
  const waiting = items.filter((x) => !x.saved);
  if (!removed.length && !waiting.length) return { items, failed: 0 };
  let error = removed.length ? (await removeExtras(removed)).error : undefined;
  let [n, failed] = [0, 0];
  const next: ExtraItem[] = [];
  for (const item of items) {
    if (item.saved) {
      next.push(item);
      continue;
    }
    const at = ++n;
    progress(at, waiting.length, 0);
    const result = await (item.file ? sendFile(object, item, (percent) => progress(at, waiting.length, percent)) : sendLink(object, item)).catch(() => ({ error: "" }));
    if ("key" in result) next.push(result);
    else {
      failed++;
      error ||= result.error;
      next.push(item);
    }
  }
  await extrasSaved().catch(() => undefined);
  return { items: next, failed, error };
}

async function sendLink(object: number, item: ExtraItem): Promise<ExtraItem | { error: string }> {
  const result = await addLink(object, item.url!, item.name);
  return "extra" in result ? { ...item, key: result.extra.id, saved: true } : { error: result.error! };
}

async function sendFile(object: number, item: ExtraItem, percent: (value: number) => void): Promise<ExtraItem | { error: string }> {
  const kind = item.kind as FileKind;
  const ext = item.ext!;
  const target = await prepareUpload(object, kind, ext);
  if (target.error !== undefined) return { error: target.error };
  const body = ext === "mp4" || ext === "mov" ? await stripLocation(item.file!) : item.file!;
  await put(target.url, body, FILE_TYPES[kind][ext]!, percent);
  const { error } = await attachFile(object, target.id, kind, ext, item.name);
  return error === undefined ? { ...item, key: target.id, file: undefined, saved: true } : { error };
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

export function DocsEditor(props: Props & { children?: ReactNode }) {
  const { items, onChange, t } = props;
  const x = t.object.extras;
  const { button, error } = useFiles(props, "document");
  const [link, setLink] = useState<{ url: string; name: string }>();
  const [bad, setBad] = useState<string>();
  const add = () => {
    const url = cleanLink(link!.url);
    if (!url) return setBad(x.linkBad);
    if (items.filter((i) => i.kind === "link").length >= MAX_COUNT.link) return setBad(x.tooMany);
    onChange((now) => [...now, { key: crypto.randomUUID(), kind: "link", name: link!.name.trim(), url }]);
    setLink(undefined);
    setBad(undefined);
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
            <label className={`f ${bad ? "check" : ""}`}><span>{x.linkUrl}</span><input type="url" inputMode="url" autoFocus autoComplete="off" value={link.url} onKeyDown={enter} onChange={(event) => setLink({ ...link, url: event.target.value })} />{bad && <small role="alert">{bad}</small>}</label>
            <label className="f"><span>{x.linkName}</span><input autoComplete="off" maxLength={200} value={link.name} placeholder={x.linkExample} onKeyDown={enter} onChange={(event) => setLink({ ...link, name: event.target.value })} /></label>
          </div>
          <div className="row"><button type="button" className="btn sm" onClick={add}>{x.linkSave}</button><button type="button" className="btn line sm" onClick={() => { setLink(undefined); setBad(undefined); }}>{t.common.cancel}</button></div>
        </div>
      ) : (
        <div className="row wrap">{button}<button type="button" className="btn line sm" onClick={() => setLink({ url: "", name: "" })}><Icon name="link" />{x.add.link}</button></div>
      )}
      {error}
      <p className="muted">{x.docsHint}</p>
    </div>
  );
}
