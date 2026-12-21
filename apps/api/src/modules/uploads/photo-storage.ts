import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export interface StoredPhoto {
  url: string;
  /** Identifiant de la photo chez le stockage, toujours dans le dossier du vendeur (voir ownerPrefix) */
  publicId: string;
}

export interface UploadedFile {
  buffer: Buffer;
  size: number;
  mimetype: string;
}

/** Photo annoncée par le navigateur dans POST /annonces. version et signature : réponse de Cloudinary. */
export interface PhotoRef {
  publicId: string;
  version?: number;
  signature?: string;
}

/**
 * Comment le navigateur envoie une photo (POST /uploads/signature) :
 * - cloudinary : directement à Cloudinary, avec ces champs signés (rien ne transite par notre serveur) ;
 * - local : multipart vers POST /uploads/photos de l'API (développement).
 */
export type UploadTicket =
  | { provider: 'cloudinary'; uploadUrl: string; fileField: 'file'; fields: Record<string, string>; maxBytes: number }
  | { provider: 'local'; uploadUrl: string; fileField: 'photo'; fields: Record<string, never>; maxBytes: number };

export interface PhotoStorage {
  readonly name: 'local' | 'cloudinary';
  ticket(userId: string): UploadTicket;
  /** URL publique si la photo existe et appartient bien au vendeur ; null sinon. */
  verify(userId: string, photo: PhotoRef): Promise<string | null>;
  /**
   * Supprime définitivement des photos (suppression d'une annonce, US-18). Les identifiants qui ne
   * désignent pas une photo de vendeur sont ignorés. Rejette en cas d'échec du stockage.
   */
  remove(publicIds: string[]): Promise<void>;
}

export const PHOTO_STORAGE = Symbol('PHOTO_STORAGE');
/** Règle CDC : 5 Mo par photo (contrôlée après compression dans le navigateur). */
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
/** Les photos sont réduites à 1600 px de côté maximum. */
export const PHOTO_MAX_SIDE = 1600;

/** Type réel du fichier d'après ses premiers octets (le type annoncé par le navigateur n'est pas fiable). */
export function detectImageType(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
    return 'webp';
  return null;
}

/** Préfixe des photos d'un vendeur en stockage local : un vendeur ne peut pas réutiliser les photos d'un autre. */
export const ownerPrefix = (userId: string) => `annonces/${userId}/`;

/** Stockage sur le disque de l'API, servi sous /uploads (développement uniquement). */
export class LocalPhotoStorage implements PhotoStorage {
  readonly name = 'local' as const;
  readonly root: string;

  constructor(
    dir: string,
    private readonly publicUrl: string,
  ) {
    this.root = resolve(dir);
  }

  ticket(): UploadTicket {
    return {
      provider: 'local',
      uploadUrl: `${this.publicUrl}/uploads/photos`,
      fileField: 'photo',
      fields: {},
      maxBytes: PHOTO_MAX_BYTES,
    };
  }

  async save(userId: string, file: UploadedFile): Promise<StoredPhoto> {
    const ext = detectImageType(file.buffer);
    if (!ext) throw new Error('format non accepté');
    const publicId = `${ownerPrefix(userId)}${randomUUID()}.${ext}`;
    await mkdir(join(this.root, ownerPrefix(userId)), { recursive: true });
    await writeFile(join(this.root, publicId), file.buffer);
    return { publicId, url: this.urlOf(publicId) };
  }

  async verify(userId: string, { publicId }: PhotoRef): Promise<string | null> {
    if (!publicId.startsWith(ownerPrefix(userId))) return null;
    if (!LOCAL_ID.test(publicId)) return null;
    const found = await stat(join(this.root, publicId)).then(
      (s) => s.isFile(),
      () => false,
    );
    return found ? this.urlOf(publicId) : null;
  }

  urlOf(publicId: string): string {
    return `${this.publicUrl}/uploads/${publicId}`;
  }

  async remove(publicIds: string[]): Promise<void> {
    for (const id of publicIds.filter((p) => LOCAL_ID.test(p)))
      await unlink(join(this.root, id)).catch((e: NodeJS.ErrnoException) => {
        if (e.code !== 'ENOENT') throw e; // déjà absente : rien à faire
      });
  }
}

/** Photo de vendeur en stockage local (les images de démonstration, ailleurs, ne sont jamais supprimées). */
const LOCAL_ID = /^annonces\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

/**
 * Signature Cloudinary : paramètres triés par nom, « clé=valeur » joints par &, suivis du secret, puis SHA-1.
 * https://cloudinary.com/documentation/authentication_signatures
 */
export function cloudinarySign(params: Record<string, string | number>, apiSecret: string): string {
  const payload = Object.keys(params)
    .filter((k) => params[k] !== '' && params[k] !== undefined)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return createHash('sha1')
    .update(payload + apiSecret)
    .digest('hex');
}

const sameHex = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));

export interface CloudinaryOptions {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
}

/**
 * Cloudinary, envoi direct depuis le navigateur. Le serveur ne fait que signer :
 * - à l'envoi : dossier du vendeur, formats jpg/png/webp, redimensionnement 1600 px (paramètres signés,
 *   donc impossibles à modifier côté navigateur) ;
 * - à la création de l'annonce : la réponse de Cloudinary (public_id + version) est signée avec notre secret ;
 *   on la vérifie, sans appel réseau, pour être sûr que la photo a bien été reçue par notre compte.
 */
export class CloudinaryPhotoStorage implements PhotoStorage {
  readonly name = 'cloudinary' as const;

  constructor(
    private readonly options: CloudinaryOptions,
    private readonly now: () => number = Date.now,
    private readonly http: typeof fetch = (...a) => fetch(...a),
  ) {}

  folderOf(userId: string) {
    return `${this.options.folder}/${userId}`;
  }

  ticket(userId: string): UploadTicket {
    const signed = {
      allowed_formats: 'jpg,png,webp',
      folder: this.folderOf(userId),
      timestamp: String(Math.floor(this.now() / 1000)),
      transformation: `c_limit,w_${PHOTO_MAX_SIDE},h_${PHOTO_MAX_SIDE}`,
    };
    return {
      provider: 'cloudinary',
      uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(this.options.cloudName)}/image/upload`,
      fileField: 'file',
      fields: { ...signed, api_key: this.options.apiKey, signature: cloudinarySign(signed, this.options.apiSecret) },
      maxBytes: PHOTO_MAX_BYTES,
    };
  }

  verify(userId: string, { publicId, version, signature }: PhotoRef): Promise<string | null> {
    const ok =
      publicId.startsWith(`${this.folderOf(userId)}/`) &&
      /^[\w/-]+$/.test(publicId) &&
      !publicId.includes('..') &&
      Number.isInteger(version) &&
      (version as number) > 0 &&
      typeof signature === 'string' &&
      /^[0-9a-f]{40}$/.test(signature) &&
      sameHex(signature, cloudinarySign({ public_id: publicId, version: version as number }, this.options.apiSecret));
    return Promise.resolve(ok ? this.urlOf(publicId, version as number) : null);
  }

  /**
   * API d'administration de Cloudinary : DELETE /resources/image/upload, 100 identifiants par appel,
   * invalidate=true pour retirer aussi les copies du CDN. Seuls les dossiers des vendeurs sont visés.
   * https://cloudinary.com/documentation/admin_api#delete_resources
   */
  async remove(publicIds: string[]): Promise<void> {
    const ids = publicIds.filter(
      (p) => p.startsWith(`${this.options.folder}/`) && /^[\w/-]+$/.test(p) && !p.includes('..'),
    );
    const auth = Buffer.from(`${this.options.apiKey}:${this.options.apiSecret}`).toString('base64');
    for (let i = 0; i < ids.length; i += 100) {
      const q = new URLSearchParams({ invalidate: 'true' });
      for (const id of ids.slice(i, i + 100)) q.append('public_ids[]', id);
      const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(this.options.cloudName)}/resources/image/upload?${q}`;
      const res = await this.http(url, { method: 'DELETE', headers: { Authorization: `Basic ${auth}` } });
      if (!res.ok) throw new Error(`Cloudinary a refusé la suppression (HTTP ${res.status})`);
    }
  }

  /** f_auto,q_auto : Cloudinary choisit le format et la qualité les plus légers pour chaque téléphone. */
  urlOf(publicId: string, version: number): string {
    return `https://res.cloudinary.com/${this.options.cloudName}/image/upload/f_auto,q_auto/v${version}/${publicId}`;
  }
}
