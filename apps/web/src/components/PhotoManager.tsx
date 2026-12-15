import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { PHOTOS_MAX } from '../lib/annonce';
import { DraftPhoto } from '../lib/draft';

/**
 * Sélection des photos (CDC Épic 6) : 1 à 6, JPEG/PNG/WEBP, 5 Mo max chacune.
 * US-07 ajoutera la compression navigateur (WEBP, 1600 px) et l'envoi vers Cloudinary.
 */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Trie les fichiers choisis : ceux acceptés, et un message par fichier refusé. */
export function acceptFiles(files: File[], already: number): { accepted: DraftPhoto[]; refused: string[] } {
  const accepted: DraftPhoto[] = [];
  const refused: string[] = [];
  for (const f of files) {
    if (!PHOTO_TYPES.includes(f.type)) refused.push(`« ${f.name} » : format non accepté (JPEG, PNG ou WEBP)`);
    else if (f.size > PHOTO_MAX_BYTES) refused.push(`« ${f.name} » : fichier trop lourd (5 Mo maximum)`);
    else if (already + accepted.length >= PHOTOS_MAX) refused.push(`« ${f.name} » : ${PHOTOS_MAX} photos maximum`);
    else accepted.push({ id: newId(), name: f.name, type: f.type, size: f.size, blob: f });
  }
  return { accepted, refused };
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
  error?: string;
}

export function PhotoManager({ photos, onChange, error }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [refused, setRefused] = useState<string[]>([]);
  const urls = usePreviews(photos);
  const full = photos.length >= PHOTOS_MAX;

  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const { accepted, refused } = acceptFiles(Array.from(e.target.files ?? []), photos.length);
    setRefused(refused);
    if (accepted.length) onChange([...photos, ...accepted]);
    e.target.value = ''; // permet de rechoisir le même fichier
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
        disabled={full}
        aria-invalid={!!error}
        aria-describedby={error ? 'e-photos' : undefined}
      >
        <span className="photo-drop-icon" aria-hidden="true">
          📷
        </span>
        <strong>{full ? `${PHOTOS_MAX} photos ajoutées` : 'Prendre une photo ou choisir dans la galerie'}</strong>
        <span className="hint">JPEG, PNG ou WEBP · 5 Mo max · {PHOTOS_MAX} photos max</span>
      </button>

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
                    aria-label={`Mettre la photo ${i + 1} en principale`}
                  >
                    ★
                  </button>
                )}
                <button
                  type="button"
                  className="photo-remove"
                  onClick={() => remove(p.id)}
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
