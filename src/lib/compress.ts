/** Сжатое фото и миниатюра. Файл рисуется заново, поэтому координаты съёмки и модель телефона в него не попадают. */
export type Compressed = { full: Blob; small: Blob; width: number; height: number };

const LIMIT = 400_000;

async function draw(image: ImageBitmap, side: number, quality: number, limit: number) {
  const scale = Math.min(1, side / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d")!;
  // Прозрачное в JPEG становится чёрным.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (let q = quality; ; q -= 0.12) {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", q));
    if (!blob) throw new Error("toBlob");
    if (blob.size <= limit || q < 0.45) return { blob, width: canvas.width, height: canvas.height };
  }
}

export async function compress(file: Blob): Promise<Compressed> {
  const image = await createImageBitmap(file);
  try {
    const full = await draw(image, 1600, 0.82, LIMIT);
    const small = await draw(image, 480, 0.75, 80_000);
    return { full: full.blob, small: small.blob, width: full.width, height: full.height };
  } finally {
    image.close();
  }
}
