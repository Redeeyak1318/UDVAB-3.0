import "server-only";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { organizerAccess } from "@/lib/auth/authorization";
import { posterLimit, posterTypes } from "@/lib/events/management";
import type { EventDB } from "./managed-events";


const managedKey = /^managed\/[a-f0-9-]{36}\.webp$/;
export class PosterError extends Error {}

export async function downloadPoster(db: EventDB, path: string, bucket: 'event-posters' | 'announcement-images' = 'event-posters') {
  const { data, error } = await db.storage.from(bucket).download(path);
  if (error || !data || !posterTypes.includes(data.type) || data.size > posterLimit) {
    throw new PosterError("Unable to read the saved poster.");
  }
  return data;
}

async function encode(file: Blob) {
  if (!file.size || file.size > posterLimit || !posterTypes.includes(file.type)) {
    throw new PosterError("Select a JPEG, PNG or WebP up to 5 MB.");
  }
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { failOn: "warning", limitInputPixels: 24000000 });
    const meta = await image.metadata();
    if (!["jpeg","png","webp"].includes(meta.format) || "image/" + meta.format !== file.type ||
        (meta.pages ?? 1) !== 1 || !meta.width || !meta.height ||
        Math.min(meta.width, meta.height) < 64 || Math.max(meta.width, meta.height) > 8192) {
      throw new PosterError("Use a still JPEG, PNG or WebP with matching format and valid dimensions.");
    }
    // Force full decode, honor orientation, strip metadata and never serve original upload bytes.
    const output = await image.rotate().resize({ width: 3200, height: 3200, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 90 }).toBuffer();
    if (output.length > posterLimit) throw new PosterError("The processed poster exceeds 5 MB. Reduce its dimensions.");
    return output;
  } catch (error) {
    if (error instanceof PosterError) throw error;
    throw new PosterError("Image decoding failed. Use a valid still image up to 24 megapixels.");
  }
}

export async function uploadPoster(db: EventDB, file: Blob, bucket: 'event-posters' | 'announcement-images' = 'event-posters') {
  const body = await encode(file);
  const path = "managed/" + randomUUID() + ".webp";
  const { error } = await db.storage.from(bucket).upload(path, body, { contentType: "image/webp", upsert: false });
  if (error) throw new PosterError("Poster upload failed. Check your connection and Storage permissions.");
  return path;
}

// Only remove objects created by this editor. Never infer that a failed query
// means zero references. Copies always receive independent immutable keys.
export async function retirePoster(db: EventDB, path: string, bucket: 'event-posters' | 'announcement-images' = 'event-posters') {
  try {
    if (!managedKey.test(path) || (await organizerAccess()).state !== "authorized") return false;
    const { count, error } = await db.from(bucket === "event-posters" ? "events" : "announcements").select("id", { head: true, count: "exact" }).eq(bucket === "event-posters" ? "poster_path" : "image_path", path);
    if (error || count === null) return false;
    if (count > 0) return true;
    return !(await db.storage.from(bucket).remove([path])).error;
  } catch { return false; }
}
