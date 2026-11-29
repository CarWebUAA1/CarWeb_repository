import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
// Outside src/. PHOTOS_FOLDER lets the tests use a temporary folder.
export const PHOTOS_FOLDER = process.env["PHOTOS_FOLDER"] ?? "uploads/cars";

export interface Photo {
    buffer: Buffer;
    extension: "jpg" | "png";
}

/** Why a photo was refused: too big (413) or not a real JPG/PNG (400). */
export type PhotoProblem = "too-large" | "invalid";

// Checks a photo sent as "data:image/jpeg;base64,...." or "data:image/png;base64,....".
// The first bytes say what the file really is, whatever its name or declared type says.
export function checkPhoto(dataUrl: unknown): Photo | PhotoProblem {
    if (typeof dataUrl !== "string") return "invalid";

    const match = /^data:image\/(jpeg|jpg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) return "invalid";

    const buffer = Buffer.from(match[2]!, "base64");
    if (buffer.length === 0) return "invalid";
    if (buffer.length > MAX_PHOTO_BYTES) return "too-large";

    const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    if (isJpg) return { buffer, extension: "jpg" };
    if (isPng) return { buffer, extension: "png" };
    return "invalid";
}

// Same check, as "the photo or null" (null = refused for any reason).
export function readPhoto(dataUrl: unknown): Photo | null {
    const photo = checkPhoto(dataUrl);
    return typeof photo === "string" ? null : photo;
}

// Saves the photos in uploads/cars with random names (nobody can guess another customer's
// photo) and returns their paths.
export async function savePhotos(photos: Photo[]): Promise<string[]> {
    await mkdir(PHOTOS_FOLDER, { recursive: true });
    const paths: string[] = [];
    for (const photo of photos) {
        const filePath = `${PHOTOS_FOLDER}/${randomUUID()}.${photo.extension}`;
        await writeFile(filePath, photo.buffer);
        paths.push(filePath);
    }
    return paths;
}

// Deletes photos that were saved for a request that failed
export async function deletePhotos(paths: string[]): Promise<void> {
    for (const filePath of paths) {
        await rm(filePath, { force: true });
    }
}
