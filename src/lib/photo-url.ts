export type PhotoRef = { id: string; width: number; height: number };

export const photoPath = (object: number, id: string, small = false) => `${object}/${id}${small ? "_s" : ""}.jpg`;
export const photoUrl = (object: number, id: string, small = false) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/photos/${photoPath(object, id, small)}`;
