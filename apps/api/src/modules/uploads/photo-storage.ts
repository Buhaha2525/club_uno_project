import { randomUUID } from 'node:crypto';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export interface StoredPhoto {
  url: string;
  /** Identifiant de la photo chez le stockage, préfixé par le dossier du vendeur : annonces/<userId>/<fichier> */
  publicId: string;
}

export interface UploadedFile {
  buffer: Buffer;
  size: number;
  mimetype: string;
}

/** Où sont rangées les photos. Local en développement ; Cloudinary avec US-07. */
export interface PhotoStorage {
  save(userId: string, file: UploadedFile): Promise<StoredPhoto>;
  exists(publicId: string): Promise<boolean>;
  urlOf(publicId: string): string;
}

export const PHOTO_STORAGE = Symbol('PHOTO_STORAGE');
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** Type réel du fichier d'après ses premiers octets (le type annoncé par le navigateur n'est pas fiable). */
export function detectImageType(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
    return 'webp';
  return null;
}

/** Préfixe obligatoire des photos d'un vendeur : un vendeur ne peut pas réutiliser les photos d'un autre. */
export const ownerPrefix = (userId: string) => `annonces/${userId}/`;

/** Stockage sur le disque de l'API, servi sous /uploads (développement uniquement). */
export class LocalPhotoStorage implements PhotoStorage {
  readonly root: string;

  constructor(
    dir: string,
    private readonly publicUrl: string,
  ) {
    this.root = resolve(dir);
  }

  async save(userId: string, file: UploadedFile): Promise<StoredPhoto> {
    const ext = detectImageType(file.buffer);
    if (!ext) throw new Error('format non accepté');
    const publicId = `${ownerPrefix(userId)}${randomUUID()}.${ext}`;
    await mkdir(join(this.root, ownerPrefix(userId)), { recursive: true });
    await writeFile(join(this.root, publicId), file.buffer);
    return { publicId, url: `${this.publicUrl}/uploads/${publicId}` };
  }

  async exists(publicId: string): Promise<boolean> {
    if (!/^annonces\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(publicId)) return false;
    return stat(join(this.root, publicId)).then(
      (s) => s.isFile(),
      () => false,
    );
  }

  urlOf(publicId: string): string {
    return `${this.publicUrl}/uploads/${publicId}`;
  }
}
