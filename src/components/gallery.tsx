"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Photo } from "@/components/ui";
import type { Dict } from "@/i18n";

type Item = { id: string; full: string; small: string };

export function Gallery({ photos, alt, empty, texts }: { photos: Item[]; alt: string; empty: string; texts: Dict["object"]["gallery"] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0);
  const [first, ...others] = photos;
  const current = photos[at] ?? first;
  if (!first || !current) return <div className="gal none hatch"><span>{empty}</span></div>;

  const show = (index: number) => {
    setAt(index);
    dialog.current?.showModal();
  };
  const move = (step: number) => setAt((now) => (now + step + photos.length) % photos.length);
  const side = others.slice(0, 3);
  const rest = photos.length - 1 - side.length;
  const name = (index: number) => `${texts.open} ${index + 1}`;
  return (
    <>
      <div className={`gal ${side.length ? "" : "one"}`}>
        <button type="button" onClick={() => show(0)} aria-label={name(0)}><Photo src={first.full} alt={alt} className="cut" /></button>
        {side.length > 0 && (
          <div>
            {side.map((photo, i) => (
              <button key={photo.id} type="button" onClick={() => show(i + 1)} aria-label={name(i + 1)}>
                <Photo src={photo.small} alt={alt} />
                {i === 2 && rest > 0 && <b>+{rest}</b>}
              </button>
            ))}
          </div>
        )}
      </div>
      <dialog
        ref={dialog}
        className="viewer"
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") move(-1);
          if (event.key === "ArrowRight") move(1);
        }}
      >
        <Photo src={current.full} alt={`${alt} ${at + 1}`} className="" />
        <div className="row between">
          <button type="button" className="btn icon soft" onClick={() => move(-1)} aria-label={texts.prev}><Icon name="back" /></button>
          <span className="strong num">{at + 1} / {photos.length}</span>
          <button type="button" className="btn icon soft" onClick={() => move(1)} aria-label={texts.next}><Icon name="next" /></button>
          <button type="button" className="btn icon soft" onClick={() => dialog.current?.close()} aria-label={texts.close}><Icon name="x" /></button>
        </div>
      </dialog>
    </>
  );
}
