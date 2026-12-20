/**
 * Compression des photos dans le navigateur, avant l'envoi (US-07) : pour économiser les données mobiles.
 * Côté le plus long ramené à 1600 px, puis WEBP qualité 0,8 (JPEG 0,8 si le navigateur ne sait pas
 * produire du WEBP, ex. anciens iPhone). L'orientation de l'appareil photo (EXIF) est respectée.
 */
export const COMPRESSION = {
  maxSide: 1600,
  quality: 0.8,
  type: 'image/webp',
  /** Objectif de poids : si la qualité 0,8 dépasse (photo très détaillée), on descend à 0,7 puis 0,6. */
  targetBytes: 600 * 1024,
  fallbackQualities: [0.7, 0.6],
} as const;

/** Au-delà, on ne tente même pas de décoder (mémoire des téléphones d'entrée de gamme). */
export const RAW_MAX_BYTES = 20 * 1024 * 1024;

export class UnreadableImageError extends Error {}

/** Dimensions réduites en gardant les proportions ; jamais agrandies. */
export function fitWithin(width: number, height: number, max: number = COMPRESSION.maxSide) {
  const ratio = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

/** Le navigateur sait-il décoder une image hors de la page ? (absent seulement des très vieux navigateurs) */
export const canCompress = () => typeof createImageBitmap === 'function' && typeof document !== 'undefined';

async function decode(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    // Certains navigateurs refusent les options : on retente sans (ils appliquent déjà l'orientation EXIF).
    try {
      return await createImageBitmap(blob);
    } catch {
      throw new UnreadableImageError('image illisible');
    }
  }
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export interface Compressed {
  blob: Blob;
  type: string;
  width: number;
  height: number;
}

/**
 * Renvoie la photo allégée. Si le navigateur ne sait pas compresser, ou si la version compressée
 * n'est pas plus légère qu'une image déjà petite, l'original est gardé.
 */
export async function compressPhoto(file: Blob): Promise<Compressed> {
  if (!canCompress()) return { blob: file, type: file.type, width: 0, height: 0 };
  const bitmap = await decode(file);
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { blob: file, type: file.type, width: bitmap.width, height: bitmap.height };
    ctx.drawImage(bitmap, 0, 0, width, height);

    let out = await toBlob(canvas, COMPRESSION.type, COMPRESSION.quality);
    // Sans encodeur WEBP, toBlob renvoie du PNG (bien plus lourd) : on passe en JPEG.
    const type = out?.type === COMPRESSION.type ? COMPRESSION.type : 'image/jpeg';
    if (type !== COMPRESSION.type) out = await toBlob(canvas, type, COMPRESSION.quality);
    for (const q of COMPRESSION.fallbackQualities) {
      if (!out || out.size <= COMPRESSION.targetBytes) break;
      out = (await toBlob(canvas, type, q)) ?? out;
    }
    if (!out) return { blob: file, type: file.type, width: bitmap.width, height: bitmap.height };

    const resized = width !== bitmap.width || height !== bitmap.height;
    if (!resized && out.size >= file.size) return { blob: file, type: file.type, width, height };
    return { blob: out, type: out.type, width, height };
  } finally {
    bitmap.close?.();
  }
}

/** « photo.HEIC » devient « photo.webp » pour l'envoi. */
export function renameFor(name: string, type: string) {
  const ext = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
  return `${name.replace(/\.[^.]*$/, '') || 'photo'}.${ext}`;
}
