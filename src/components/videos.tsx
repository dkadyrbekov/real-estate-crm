import { videoUrl } from "@/lib/extras";

export function Videos({ object, items, label }: { object: number; items: { id: string; ext: string | null }[]; label: string }) {
  return (
    <div className="videos">
      {/* #t: иначе iPhone до нажатия показывает пустой прямоугольник. */}
      {items.map((x, i) => <video key={x.id} controls playsInline preload="metadata" aria-label={`${label} ${i + 1}`} src={`${videoUrl(object, x.id, x.ext!)}#t=0.1`} />)}
    </div>
  );
}
