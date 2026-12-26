// Телефон пишет в видео координаты съёмки, а видео видят чужие агенты и сайт. Затираем их до загрузки.

/** «+42.3417+069.5901+506/»: так место записывают iPhone и Android. */
const PLACE = /[+-]\d{2,6}(?:\.\d+)?[+-]\d{3,7}(?:\.\d+)?(?:[+-]\d+(?:\.\d+)?)?(?:CRS[\w-]+)?\//g;

/** Затирает координаты в служебной части файла. Длина не меняется, поэтому видео остаётся целым. */
export function blankLocation(bytes: Uint8Array<ArrayBuffer>): void {
  const text = new TextDecoder("latin1").decode(bytes);
  for (const match of text.matchAll(PLACE)) for (let i = 0; i < match[0].length; i++) if (/\d/.test(match[0][i]!)) bytes[match.index + i] = 48;
  // Старый вид записи места в 3GPP: числа вместо текста.
  for (let at = text.indexOf("loci"); at >= 4; at = text.indexOf("loci", at + 4)) {
    const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(at - 4);
    if (size > 14 && at - 4 + size <= bytes.length) bytes.fill(0, at + 10, at - 4 + size);
  }
}

/** Файл MP4 и MOV состоит из блоков. Само изображение (mdat) большое и не нужно, читаем только остальное. */
export async function stripLocation(file: Blob): Promise<Blob> {
  const parts: Blob[] = [];
  let at = 0;
  while (at + 8 <= file.size) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer());
    const type = String.fromCharCode(...[4, 5, 6, 7].map((i) => head.getUint8(i)));
    let size = head.getUint32(0);
    if (size === 1 && head.byteLength === 16) size = Number(head.getBigUint64(8));
    if (size < 8 || at + size > file.size) size = file.size - at;
    const part = file.slice(at, at + size);
    if (type === "mdat") parts.push(part);
    else {
      const bytes = new Uint8Array(await part.arrayBuffer());
      blankLocation(bytes);
      parts.push(new Blob([bytes]));
    }
    at += size;
  }
  parts.push(file.slice(at));
  return new Blob(parts, { type: file.type });
}
