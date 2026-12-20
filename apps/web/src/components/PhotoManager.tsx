import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { PHOTOS_MAX } from '../lib/annonce';
import { canCompress, compressPhoto, RAW_MAX_BYTES, renameFor, UnreadableImageError } from '../lib/compress';
import { DraftPhoto } from '../lib/draft';

/**
 * Sélection des photos (CDC Épic 6, US-07) : 1 à 6, JPEG/PNG/WEBP, 5 Mo max chacune.
 * Chaque photo est compressée dans le navigateur dès le choix (WEBP, 1600 px) : le brouillon reste léger
 * et l'envoi consomme peu de données. La limite de 5 Mo s'applique à la photo envoyée, après compression.
 */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const tooHeavy = (name: string) => `« ${name} » : fichier trop lourd (5 Mo maximum)`;

/** Premier tri, avant compression : format, poids de départ, nombre de photos. */
export function acceptFiles(files: File[], already: number): { accepted: File[]; refused: string[] } {
  const accepted: File[] = [];
  const refused: string[] = [];
  // Sans compression possible, l'original doit déjà respecter les 5 Mo.
  const rawMax = canCompress() ? RAW_MAX_BYTES : PHOTO_MAX_BYTES;
  for (const f of files) {
    if (!PHOTO_TYPES.includes(f.type)) refused.push(`« ${f.name} » : format non accepté (JPEG, PNG ou WEBP)`);
    else if (f.size > rawMax) refused.push(tooHeavy(f.name));
    else if (already + accepted.length >= PHOTOS_MAX) refused.push(`« ${f.name} » : ${PHOTOS_MAX} photos maximum`);
    else accepted.push(f);
  }
  return { accepted, refused };
}

/** Compresse les photos retenues ; refuse celles illisibles ou encore trop lourdes après compression. */
export async function preparePhotos(
  files: File[],
  onProgress: (fait: number, total: number) => void = () => undefined,
): Promise<{ prepared: DraftPhoto[]; refused: string[] }> {
  const prepared: DraftPhoto[] = [];
  const refused: string[] = [];
  for (const [i, f] of files.entries()) {
    onProgress(i + 1, files.length);
    try {
      const { blob, type } = await compressPhoto(f);
      if (blob.size > PHOTO_MAX_BYTES) refused.push(tooHeavy(f.name));
      else
        prepared.push({
          id: newId(),
          name: blob === f ? f.name : renameFor(f.name, type),
          type,
          size: blob.size,
          blob,
        });
    } catch (e) {
      if (!(e instanceof UnreadableImageError)) throw e;
      refused.push(`« ${f.name} » : image illisible, choisissez une autre photo`);
    }
  }
  return { prepared, refused };
}

/** URL d'aperçu par photo, créées dans l'effet pour rester valides en StrictMode (et libérées ensuite). */
function usePreviews(photos: DraftPhoto[]) {
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    const next = new Map(photos.map((p) => [p.id, URL.createObjectURL(p.blob)]));
    setUrls(next);
    return () => next.forEach((u) => URL.revokeObjectURL(u));
  }, [photos]);
  return urls;
}

interface Props {
  photos: DraftPhoto[];
  onChange: (photos: DraftPhoto[]) => void;
  /** Vrai pendant la compression : le formulaire bloque « Continuer » */
  onBusyChange?: (busy: boolean) => void;
  error?: string;
}

export function PhotoManager({ photos, onChange, onBusyChange, error }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [refused, setRefused] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ fait: number; total: number } | null>(null);
  const urls = usePreviews(photos);
  const full = photos.length >= PHOTOS_MAX;
  const busy = progress !== null;

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ''; // permet de rechoisir le même fichier
    const first = acceptFiles(files, photos.length);
    setRefused(first.refused);
    if (!first.accepted.length) return;
    setProgress({ fait: 0, total: first.accepted.length });
    onBusyChange?.(true);
    try {
      const { prepared, refused } = await preparePhotos(first.accepted, (fait, total) => setProgress({ fait, total }));
      setRefused([...first.refused, ...refused]);
      if (prepared.length) onChange([...photos, ...prepared]);
    } finally {
      setProgress(null);
      onBusyChange?.(false);
    }
  };

  const remove = (id: string) => {
    setRefused([]);
    onChange(photos.filter((p) => p.id !== id));
  };
  const makeCover = (id: string) => {
    const p = photos.find((x) => x.id === id)!;
    onChange([p, ...photos.filter((x) => x.id !== id)]);
  };

  return (
    <div>
      <input
        ref={input}
        id="f-photos"
        type="file"
        accept={PHOTO_TYPES.join(',')}
        multiple
        hidden
        onChange={onFiles}
        aria-label="Choisir des photos"
      />
      <button
        type="button"
        className="photo-drop"
        onClick={() => input.current?.click()}
        disabled={full || busy}
        aria-invalid={!!error}
        aria-describedby={error ? 'e-photos' : undefined}
      >
        <span className="photo-drop-icon" aria-hidden="true">
          📷
        </span>
        <strong>{full ? `${PHOTOS_MAX} photos ajoutées` : 'Prendre une photo ou choisir dans la galerie'}</strong>
        <span className="hint">JPEG, PNG ou WEBP · 5 Mo max · {PHOTOS_MAX} photos max</span>
      </button>

      {progress && (
        <p className="hint" role="status" aria-live="polite">
          Préparation des photos {Math.max(1, progress.fait)}/{progress.total}… (allègement pour économiser vos données)
        </p>
      )}
      {error && (
        <p className="error" id="e-photos" role="alert">
          {error}
        </p>
      )}
      {refused.map((r) => (
        <p className="error" role="alert" key={r}>
          {r}
        </p>
      ))}

      {photos.length > 0 && (
        <>
          <p className="hint photo-count">
            {photos.length}/{PHOTOS_MAX} photos · la première est la photo principale
          </p>
          <ul className="photo-grid">
            {photos.map((p, i) => (
              <li key={p.id} className="photo-tile">
                {urls.get(p.id) ? <img src={urls.get(p.id)} alt={`Photo ${i + 1}`} /> : <span>{p.name}</span>}
                {i === 0 ? (
                  <span className="photo-badge">Principale</span>
                ) : (
                  <button
                    type="button"
                    className="photo-cover"
                    onClick={() => makeCover(p.id)}
                    disabled={busy}
                    aria-label={`Mettre la photo ${i + 1} en principale`}
                  >
                    ★
                  </button>
                )}
                <button
                  type="button"
                  className="photo-remove"
                  onClick={() => remove(p.id)}
                  disabled={busy}
                  aria-label={`Supprimer la photo ${i + 1}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
