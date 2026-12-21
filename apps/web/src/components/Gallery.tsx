import { KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';

interface Props {
  photos: { url: string }[];
  titre: string;
  /** Annonce vendue : bandeau « VENDU » sur la photo */
  vendue?: boolean;
  /** Boutons posés sur la photo (retour, partager) */
  overlay?: React.ReactNode;
}

/**
 * Galerie de la fiche (US-14) : défilement au doigt (scroll-snap natif, fluide même sur un petit Android),
 * compteur « 1/5 », flèches sur ordinateur, et plein écran en touchant la photo.
 */
export function Gallery({ photos, titre, vendue, overlay }: Props) {
  const [index, setIndex] = useState(0);
  const [plein, setPlein] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const n = photos.length;

  const onScroll = () => {
    const t = track.current;
    if (t && t.clientWidth) setIndex(Math.min(n - 1, Math.max(0, Math.round(t.scrollLeft / t.clientWidth))));
  };
  const goTo = useCallback(
    (i: number, smooth = true) => {
      const t = track.current;
      if (!t) return;
      const target = (i + n) % n;
      t.scrollTo?.({ left: target * t.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
      setIndex(target);
    },
    [n],
  );
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') goTo(index + 1);
    if (e.key === 'ArrowLeft') goTo(index - 1);
  };

  if (!n)
    return (
      <div className="gallery gallery-empty">
        {overlay}
        <span>Pas de photo</span>
      </div>
    );

  return (
    <>
      <div
        className="gallery"
        role="region"
        aria-roledescription="carrousel"
        aria-label={`Photos de ${titre}`}
        onKeyDown={onKey}
      >
        {overlay}
        <div className="gallery-track" ref={track} onScroll={onScroll} tabIndex={0} aria-live="polite">
          {photos.map((p, i) => (
            <button
              type="button"
              key={p.url}
              className="gallery-slide"
              onClick={() => setPlein(true)}
              aria-label={`Photo ${i + 1} sur ${n}, afficher en plein écran`}
            >
              <img
                src={p.url}
                alt={i === 0 ? titre : ''}
                loading={i === 0 ? 'eager' : 'lazy'}
                decoding="async"
                draggable={false}
              />
            </button>
          ))}
        </div>
        {vendue && (
          <div className="sold-band" aria-hidden="true">
            VENDU
          </div>
        )}
        {n > 1 && (
          <>
            <span className="gallery-count" aria-label={`Photo ${index + 1} sur ${n}`}>
              {index + 1}/{n}
            </span>
            <button
              type="button"
              className="gallery-nav prev"
              onClick={() => goTo(index - 1)}
              aria-label="Photo précédente"
            >
              ‹
            </button>
            <button
              type="button"
              className="gallery-nav next"
              onClick={() => goTo(index + 1)}
              aria-label="Photo suivante"
            >
              ›
            </button>
          </>
        )}
      </div>
      {plein && (
        <Lightbox
          photos={photos}
          titre={titre}
          start={index}
          onClose={(i) => {
            setPlein(false);
            goTo(i, false);
          }}
        />
      )}
    </>
  );
}

/** Plein écran : fond noir, même défilement au doigt, fermeture par × ou Échap. */
function Lightbox({
  photos,
  titre,
  start,
  onClose,
}: {
  photos: { url: string }[];
  titre: string;
  start: number;
  onClose: (i: number) => void;
}) {
  const [index, setIndex] = useState(start);
  const track = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const n = photos.length;

  useEffect(() => {
    const t = track.current;
    if (t) t.scrollLeft = start * t.clientWidth;
    close.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [start]);

  const goTo = (i: number) => {
    const target = (i + n) % n;
    track.current?.scrollTo?.({ left: target * (track.current?.clientWidth ?? 0), behavior: 'smooth' });
    setIndex(target);
  };

  return (
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Photos de ${titre}, plein écran`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose(index);
        if (e.key === 'ArrowRight') goTo(index + 1);
        if (e.key === 'ArrowLeft') goTo(index - 1);
        if (e.key === 'Tab') e.preventDefault(); // un seul bouton utile : le focus reste sur « Fermer »
      }}
    >
      <button
        ref={close}
        type="button"
        className="lightbox-close"
        onClick={() => onClose(index)}
        aria-label="Fermer le plein écran"
      >
        ×
      </button>
      <div
        className="lightbox-track"
        ref={track}
        onScroll={() => {
          const t = track.current;
          if (t && t.clientWidth) setIndex(Math.round(t.scrollLeft / t.clientWidth));
        }}
      >
        {photos.map((p, i) => (
          <div className="lightbox-slide" key={p.url}>
            <img src={p.url} alt={i === index ? titre : ''} decoding="async" draggable={false} />
          </div>
        ))}
      </div>
      {n > 1 && (
        <span className="gallery-count lightbox-count">
          {index + 1}/{n}
        </span>
      )}
    </div>
  );
}
