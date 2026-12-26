import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/lib/access";
import { filePath } from "@/lib/extras";
import { extrasOf } from "@/lib/objects";
import { supabaseUser } from "@/lib/supabase";

/** Эти форматы браузер показывает сам, остальные скачиваются под своим именем. */
const SHOWN = ["pdf", "jpg", "png", "webp"];

/** Документ открывается по ссылке, которая живёт минуту. Чужого объекта документов в списке нет. */
export async function GET(_: Request, { params }: RouteContext<"/crm/objects/[id]/files/[file]">) {
  await requireStaff();
  const { id, file } = await params;
  const found = /^\d{1,15}$/.test(id) ? (await extrasOf(Number(id))).find((x) => x.id === file && x.kind === "document") : undefined;
  if (!found?.ext) notFound();
  const name = found.name?.toLowerCase().endsWith(`.${found.ext}`) ? found.name : `${found.name ?? found.id}.${found.ext}`;
  const { data, error } = await (await supabaseUser()).storage.from("documents")
    .createSignedUrl(filePath(Number(id), found.id, found.ext), 60, SHOWN.includes(found.ext) ? undefined : { download: name });
  if (error) notFound();
  redirect(data.signedUrl);
}
