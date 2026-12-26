// Видео, документы и ссылки объекта: что принимаем и где лежит. Те же пределы держит база.

export type ExtraKind = "video" | "document" | "link";
export type FileKind = Exclude<ExtraKind, "link">;
export type Extra = { id: string; kind: ExtraKind; name: string | null; ext: string | null; size: number | null; url: string | null };

export const FILE_TYPES: Record<FileKind, Record<string, string>> = {
  video: { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" },
  document: {
    pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic",
    doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
};
export const MAX_SIZE: Record<FileKind, number> = { video: 50 * 1024 * 1024, document: 20 * 1024 * 1024 };
export const MAX_COUNT: Record<ExtraKind, number> = { video: 5, document: 20, link: 20 };

/** Расширение по имени файла, а если его нет, по типу. null: такой файл не принимаем. */
export function fileExt(kind: FileKind, file: { name: string; type: string }): string | null {
  const types = FILE_TYPES[kind];
  const named = file.name.split(".").pop()!.toLowerCase().replace(/^jpeg$/, "jpg").replace(/^m4v$/, "mp4");
  if (Object.hasOwn(types, named)) return named;
  return Object.keys(types).find((ext) => types[ext] === file.type) ?? null;
}

/** Ссылка в виде, который примет база. «instagram.com/…» дополняет, остальное не пропускает. */
export function cleanLink(raw: string): string | null {
  const text = raw.trim();
  const url = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  return url.length <= 2000 && /^https?:\/\/[^\s/]+\.\S+$/i.test(url) ? url : null;
}

/** Подпись ссылки без названия: адрес сайта. */
export const linkName = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/.*$/, "");

export const filePath = (object: number, id: string, ext: string) => `${object}/${id}.${ext}`;
export const videoUrl = (object: number, id: string, ext: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/videos/${filePath(object, id, ext)}`;
