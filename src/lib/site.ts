import "server-only";
import { cache } from "react";
import { applyFilters, ORDER, type Filters } from "./filters";
import { CHOICES, DEALS, type Deal } from "./object";
import type { Details, ObjectRow } from "./objects";
import type { PhotoRef } from "./photo-url";
import { supabaseGuest } from "./supabase";

// Сайт для клиентов. База отдаёт гостю только активные объекты и без закрытого, даже если открыл сотрудник.

export type SiteRow = Pick<ObjectRow, "id" | "deal" | "district" | "complex" | "landmark" | "rooms" | "floor" | "floors" | "area" | "price"> & { photos: PhotoRef[] };
export type SiteFlat = SiteRow & Details;

// created_at нужен для порядка: у функции PostgREST сортирует только по выбранным колонкам.
const ROW = "id, deal, district, complex, landmark, rooms, floor, floors, area, price, created_at";

/** Фото к строкам. В списке нужно только первое. */
async function withPhotos<T extends { id: number }>(rows: T[]): Promise<(T & { photos: PhotoRef[] })[]> {
  if (!rows.length) return [];
  const photos: (PhotoRef & { object_id: number })[] = [];
  // Функция отдаёт фото не больше чем ста объектов за раз.
  for (let i = 0; i < rows.length; i += 30) {
    const { data, error } = await supabaseGuest().rpc("site_photos", { p_objects: rows.slice(i, i + 30).map((o) => o.id) });
    if (error) throw new Error(`Фото: ${error.code}`);
    photos.push(...data);
  }
  return rows.map((o) => ({ ...o, photos: photos.filter((p) => p.object_id === o.id) }));
}

export async function listFlats(f: Filters, limit: number): Promise<{ rows: SiteRow[]; total: number }> {
  const [column, ascending] = ORDER[f.sort];
  const { data, count, error } = await applyFilters(supabaseGuest().rpc("site_objects", { p_query: f.q }, { count: "exact" }).select(ROW), f)
    .order(column, { ascending, nullsFirst: false }).order("id", { ascending: false }).limit(limit);
  if (error) throw new Error(`Каталог: ${error.code}`);
  return { rows: await withPhotos(data as unknown as Omit<SiteRow, "photos">[]), total: count ?? 0 };
}

export async function newestFlats(limit: number, deal?: Deal): Promise<SiteRow[]> {
  const query = supabaseGuest().rpc("site_objects").select(ROW);
  const { data, error } = await (deal ? query.eq("deal", deal) : query).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit);
  if (error) throw new Error(`Новые квартиры: ${error.code}`);
  return withPhotos(data as unknown as Omit<SiteRow, "photos">[]);
}

/** Сколько квартир в каждом районе на продажу и в аренду. */
export async function districtCounts(): Promise<{ district: string; counts: Record<Deal, number> }[]> {
  const count = async (district: string, deal: Deal) => {
    const { count: n, error } = await supabaseGuest().rpc("site_objects", {}, { count: "exact" }).select("id").eq("district", district).eq("deal", deal).limit(1);
    if (error) throw new Error(`Районы: ${error.code}`);
    return [deal, n ?? 0] as const;
  };
  return Promise.all(CHOICES.district.map(async (district) => ({
    district, counts: Object.fromEntries(await Promise.all(DEALS.map((deal) => count(district, deal)))) as Record<Deal, number>,
  })));
}

/** null: нет такой или она уже не активна. */
export const getFlat = cache(async (id: string): Promise<SiteFlat | null> => {
  if (!/^\d{1,15}$/.test(id)) return null;
  const { data, error } = await supabaseGuest().rpc("site_objects").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Квартира: ${error.code}`);
  return data ? (await withPhotos([data as unknown as SiteFlat]))[0]! : null;
});

export async function flatVideos(id: number): Promise<{ id: string; ext: string }[]> {
  const { data, error } = await supabaseGuest().rpc("site_videos", { p_object: id });
  if (error) throw new Error(`Видео: ${error.code}`);
  return data;
}

/** Та же сделка, цена отличается не больше чем на треть, сначала тот же район и столько же комнат. */
export async function similarFlats(o: SiteFlat): Promise<SiteRow[]> {
  const { data, error } = await supabaseGuest().rpc("site_objects").select(ROW).eq("deal", o.deal).neq("id", o.id)
    .gte("price", Math.round(o.price * 0.7)).lte("price", Math.round(o.price * 1.3)).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(`Похожие: ${error.code}`);
  const close = (x: Omit<SiteRow, "photos">) => Number(x.district === o.district) + Number(x.rooms === o.rooms);
  return withPhotos((data as unknown as Omit<SiteRow, "photos">[]).sort((a, b) => close(b) - close(a)).slice(0, 3));
}
