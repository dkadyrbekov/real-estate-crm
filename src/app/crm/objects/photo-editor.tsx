"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Photo } from "@/components/ui";
import type { Dict } from "@/i18n";
import { compress, type Compressed } from "@/lib/compress";
import { photoUrl, type PhotoRef } from "@/lib/photo-url";
import { arrangePhotos, copyPhoto, uploadPhoto } from "./actions";

/** saved: фото уже лежит у объекта object. file: выбрано сейчас и ещё не загружено. */
export type PhotoItem = { key: string; src: string } & (
  | { object: number; saved: PhotoRef; file?: undefined }
  | { file: Compressed; saved?: undefined }
);

export const fromSaved = (object: number, saved: PhotoRef): PhotoItem => ({ key: saved.id, src: photoUrl(object, saved.id, true), object, saved });

/** Загружает новые фото, убирает удалённые, ставит порядок. Что не загрузилось, остаётся в списке для повтора. */
export async function savePhotos(object: number, items: PhotoItem[], original: string[], progress: (n: number, all: number) => void) {
  const waiting = (item: PhotoItem) => !item.saved || item.object !== object;
  const all = items.filter(waiting).length;
  let [n, failed] = [0, 0];
  let error: string | undefined;
  const next: PhotoItem[] = [];
  for (const item of items) {
    if (!waiting(item)) {
      next.push(item);
      continue;
    }
    progress(++n, all);
    const result = await (item.saved ? copyPhoto(item.object, item.saved, object) : upload(object, item.file)).catch(() => ({ error: "network" }));
    if ("photo" in result) next.push({ key: item.key, src: item.src, object, saved: result.photo });
    else {
      failed++;
      next.push(item);
    }
  }
  const order = next.flatMap((item) => (item.saved && item.object === object ? [item.saved.id] : []));
  const removed = original.filter((id) => !order.includes(id));
  if (order.length || removed.length) error = (await arrangePhotos(object, order, removed)).error;
  return { items: next, failed, error };
}

function upload(object: number, file: Compressed) {
  const form = new FormData();
  form.set("full", new File([file.full], "full.jpg", { type: "image/jpeg" }));
  form.set("small", new File([file.small], "small.jpg", { type: "image/jpeg" }));
  form.set("width", String(file.width));
  form.set("height", String(file.height));
  return uploadPhoto(object, form);
}

const MAX = 30;

export function PhotoEditor({ items, onChange, t }: { items: PhotoItem[]; onChange: (change: (items: PhotoItem[]) => PhotoItem[]) => void; t: Dict }) {
  const { form, err, photo } = t.object;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function add(files: File[]) {
    setBusy(true);
    setError(files.length + items.length > MAX ? err.tooManyPhotos : undefined);
    // По одному: десяток снимков с телефона разом не помещается в память.
    for (const file of files.slice(0, MAX - items.length)) {
      try {
        const ready = await compress(file);
        const item: PhotoItem = { key: crypto.randomUUID(), src: URL.createObjectURL(ready.small), file: ready };
        onChange((now) => [...now, item]);
      } catch {
        setError(form.photoBad);
      }
    }
    setBusy(false);
  }
  const move = (from: number, to: number) => onChange((now) => {
    const item = now[from];
    return item ? now.toSpliced(from, 1).toSpliced(to, 0, item) : now;
  });

  return (
    <>
      <ul className="photos">
        {items.map((item, i) => (
          <li key={item.key}>
            <Photo src={item.src} alt={`${photo} ${i + 1}`} />
            {i === 0 && <b>{form.photoMain}</b>}
            <div className="row">
              <button type="button" className="btn icon soft" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={form.photoLeft}><Icon name="back" /></button>
              <button type="button" className="btn icon soft" disabled={i === items.length - 1} onClick={() => move(i, i + 1)} aria-label={form.photoRight}><Icon name="next" /></button>
              <button type="button" className="btn icon soft" onClick={() => onChange((now) => now.filter((x) => x.key !== item.key))} aria-label={form.photoRemove}><Icon name="x" /></button>
            </div>
          </li>
        ))}
        <li>
          <label className="add">
            <Icon name="plus" />{busy ? form.preparing : form.photoAdd}
            <input
              type="file" accept="image/*" multiple disabled={busy} aria-label={`${form.photoAdd}: ${form.photos}`}
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = "";
                void add(files);
              }}
            />
          </label>
        </li>
      </ul>
      {error && <p className="err" role="alert">{error}</p>}
      <p className="muted">{form.photosHint}</p>
    </>
  );
}
