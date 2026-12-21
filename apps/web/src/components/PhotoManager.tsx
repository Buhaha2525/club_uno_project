import { ChangeEvent, KeyboardEvent, PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { PHOTOS_MAX } from '../lib/annonce';
import { canCompress, compressPhoto, RAW_MAX_BYTES, renameFor, UnreadableImageError } from '../lib/compress';
import { DraftPhoto } from '../lib/draft';
import { ensurePrincipale, movePhoto, removePhoto, setPrincipale } from '../lib/photos';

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
    // Photo déjà en ligne (modification, US-17) : sa vignette ; sinon une URL locale, libérée ensuite.
    const locales: string[] = [];
    const next = new Map(
      photos.map((p) => {
        if (p.preview) return [p.id, p.preview];
        const u = URL.createObjectURL(p.blob);
        locales.push(u);
        return [p.id, u];
      }),
    );
    setUrls(next);
    return () => locales.forEach((u) => URL.revokeObjectURL(u));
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
      if (prepared.length) onChange(ensurePrincipale([...photos, ...prepared]));
    } finally {
      setProgress(null);
      onBusyChange?.(false);
    }
  };

  const remove = (id: string) => {
    setRefused([]);
    onChange(removePhoto(photos, id));
    setAnnonce('Photo supprimée');
  };
  const choose = (id: string, i: number) => {
    onChange(setPrincipale(photos, id));
    setAnnonce(`Photo ${i + 1} choisie comme photo principale`);
  };
  const move = (from: number, to: number, focus = false) => {
    const next = movePhoto(photos, from, to);
    if (next === photos) return;
    onChange(next);
    const pos = next.indexOf(photos[from]) + 1;
    setAnnonce(`Photo déplacée en position ${pos} sur ${next.length}`);
    if (focus) focusHandle.current = photos[from].id;
  };

  // Glisser-déposer au doigt ou à la souris (événements « pointer », compatibles Android et iPhone).
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const focusHandle = useRef<string | null>(null);
  const handles = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    if (focusHandle.current) handles.current.get(focusHandle.current)?.focus();
    focusHandle.current = null;
  }, [photos]);

  const indexAt = (x: number, y: number) => {
    const el = document.elementFromPoint?.(x, y)?.closest<HTMLElement>('[data-photo-index]');
    return el ? Number(el.dataset.photoIndex) : null;
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>, i: number) => {
    if (busy) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId); // le glissé continue même si le doigt sort de la poignée
    } catch {
      /* pointeur déjà relâché : sans importance */
    }
    setDrag({ from: i, over: i });
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    const over = indexAt(e.clientX, e.clientY);
    if (over !== null && over !== drag.over) setDrag({ ...drag, over });
  };
  const onPointerUp = () => {
    if (drag) move(drag.from, drag.over);
    setDrag(null);
  };
  const onHandleKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    move(i, i + delta, true);
  };
  const [annonce, setAnnonce] = useState('');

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

      <p className="sr-only" aria-live="polite">
        {annonce}
      </p>

      {photos.length > 0 && (
        <>
          <p className="hint photo-count">
            {photos.length}/{PHOTOS_MAX} photos · ☆ choisit la photo du catalogue · ⠿ pour réordonner
          </p>
          <ul className="photo-grid">
            {photos.map((p, i) => (
              <li
                key={p.id}
                data-photo-index={i}
                className={[
                  'photo-tile',
                  p.principale ? 'is-principale' : '',
                  drag?.from === i ? 'is-dragging' : '',
                  drag && drag.from !== i && drag.over === i ? 'is-over' : '',
                ].join(' ')}
              >
                {urls.get(p.id) ? (
                  <img
                    src={urls.get(p.id)}
                    alt={`Photo ${i + 1}${p.principale ? ' (principale)' : ''}`}
                    draggable={false}
                  />
                ) : (
                  <span>{p.name}</span>
                )}
                {p.principale ? (
                  <span className="photo-badge">★ Principale</span>
                ) : (
                  <button
                    type="button"
                    className="photo-cover"
                    onClick={() => choose(p.id, i)}
                    disabled={busy}
                    aria-label={`Choisir la photo ${i + 1} comme photo principale`}
                  >
                    ☆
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
                {photos.length > 1 && (
                  <button
                    type="button"
                    className="photo-handle"
                    ref={(el) => {
                      if (el) handles.current.set(p.id, el);
                      else handles.current.delete(p.id);
                    }}
                    onPointerDown={(e) => onPointerDown(e, i)}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={() => setDrag(null)}
                    onKeyDown={(e) => onHandleKey(e, i)}
                    disabled={busy}
                    aria-label={`Déplacer la photo ${i + 1} (flèches gauche et droite)`}
                  >
                    ⠿
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
