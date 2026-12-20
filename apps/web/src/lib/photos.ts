/**
 * Ordre et photo principale (US-08). L'ordre est celui de la grille ; la photo principale est
 * celle affichée dans le catalogue. Il y en a toujours exactement une dès qu'il y a une photo.
 */
import { DraftPhoto } from './draft';

/** Une seule principale : la première marquée, sinon la première photo (brouillons anciens, premier ajout). */
export function ensurePrincipale(photos: DraftPhoto[]): DraftPhoto[] {
  const idx = Math.max(
    0,
    photos.findIndex((p) => p.principale),
  );
  const done = photos.every((p, i) => Boolean(p.principale) === (i === idx));
  return done ? photos : photos.map((p, i) => ({ ...p, principale: i === idx }));
}

export const setPrincipale = (photos: DraftPhoto[], id: string) =>
  photos.map((p) => ({ ...p, principale: p.id === id }));

/** Supprime une photo ; si c'était la principale, la première photo restante le devient. */
export const removePhoto = (photos: DraftPhoto[], id: string) => ensurePrincipale(photos.filter((p) => p.id !== id));

/** Déplace une photo (glisser-déposer ou flèches du clavier) ; la principale ne change pas. */
export function movePhoto(photos: DraftPhoto[], from: number, to: number): DraftPhoto[] {
  const target = Math.min(Math.max(to, 0), photos.length - 1);
  if (from === target || from < 0 || from >= photos.length) return photos;
  const next = [...photos];
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  return next;
}

export const principaleIndex = (photos: DraftPhoto[]) =>
  Math.max(
    0,
    photos.findIndex((p) => p.principale),
  );
