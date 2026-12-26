import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

export function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return <section className="sec" id={id}><h2>{title}</h2>{children}</section>;
}

/** Данные, которые видят не все: штриховка и подпись, кто их видит. */
export function Private({ label, children }: { label: string; children: ReactNode }) {
  return <div className="priv hatch"><p><Icon name="lock" size={16} />{label}</p><div className="stack">{children}</div></div>;
}

export function Closed({ items, label }: { items: string[]; label: string }) {
  return (
    <div className="stack" style={{ gap: 6 }}>
      {items.map((item) => <div key={item} className="closed hatch"><span>{item}</span><b><Icon name="lock" size={16} />{label}</b></div>)}
    </div>
  );
}

export function Note({ icon, tone = "", children }: { icon: IconName; tone?: "" | "warn" | "ok"; children: ReactNode }) {
  return <div className={`note ${tone}`} role={tone === "warn" ? "alert" : undefined}><Icon name={icon} size={22} /><div className="grow stack" style={{ gap: 6 }}>{children}</div></div>;
}

/** Пустые строки не показываются. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  const filled = rows.filter(([, value]) => value !== null && value !== undefined && value !== "" && value !== false);
  return <dl className="dl">{filled.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

export function Avatar({ name, tone = "", size = 36 }: { name: string; tone?: "" | "me" | "all"; size?: number }) {
  return <span className={`ava ${tone}`} aria-hidden="true" style={{ width: size, height: size }}>{name[0]}</span>;
}

export function Photo({ src, alt, className = "cut s", first = false }: { src: string; alt: string; className?: string; first?: boolean }) {
  // first: видно сразу при открытии страницы.
  // Фото уже сжато при загрузке, а оптимизация картинок Vercel на бесплатном тарифе считается поштучно.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={className} src={src} alt={alt} loading={first ? "eager" : "lazy"} decoding="async" />;
}
