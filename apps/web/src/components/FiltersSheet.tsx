import { FormEvent, KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Categorie } from '../lib/categories';
import { fetchCatalogue } from '../lib/catalogue';
import { EMPTY_FILTERS, ETATS_FILTRE, Filters, prixInvalide } from '../lib/filters';
import { VILLES } from '../lib/villes';

interface Props {
  initial: Filters;
  categories: Categorie[];
  onApply: (f: Filters) => void;
  onClose: () => void;
}

const COUNT_DELAY_MS = 350;
const affichePrix = (v: string) => v.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/**
 * Panneau des filtres qui monte du bas de l'écran (« bottom sheet », US-11).
 * Les choix restent en brouillon jusqu'à « Voir les résultats » ; le bouton annonce le nombre d'annonces.
 */
export function FiltersSheet({ initial, categories, onApply, onClose }: Props) {
  const [f, setF] = useState<Filters>(initial);
  const [count, setCount] = useState<number | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const invalid = prixInvalide(f);
  const set = (patch: Partial<Filters>) => setF((prev) => ({ ...prev, ...patch }));

  // Focus dans le panneau, page figée derrière, focus rendu au bouton « Filtres » à la fermeture.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    sheet.current?.querySelector<HTMLElement>('select')?.focus(); // premier filtre : Catégorie
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  // Nombre de résultats pour les choix en cours (attend que l'on ait fini de taper).
  useEffect(() => {
    if (invalid) return;
    let alive = true;
    const t = setTimeout(() => {
      fetchCatalogue({ ...f, limit: 1 })
        .then((r) => alive && setCount(r.total))
        .catch(() => alive && setCount(null));
    }, COUNT_DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [f, invalid]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
    if (e.key !== 'Tab' || !sheet.current) return;
    // Le focus reste dans le panneau.
    const els = [...sheet.current.querySelectorAll<HTMLElement>('button:not(:disabled), select, input')];
    const first = els[0];
    const last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!invalid) onApply(f);
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        ref={sheet}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <form onSubmit={submit} noValidate>
          <div className="sheet-head">
            <h2 id={titleId}>Filtres</h2>
            <button type="button" className="sheet-close" onClick={onClose} aria-label="Fermer les filtres">
              ×
            </button>
          </div>

          <div className="sheet-body">
            <div className="field">
              <label htmlFor="f-categorie">Catégorie</label>
              <select
                id="f-categorie"
                className="input"
                value={f.categorie}
                onChange={(e) => set({ categorie: e.target.value })}
              >
                <option value="">Toutes les catégories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.nom}
                  </option>
                ))}
              </select>
            </div>

            <fieldset className="field">
              <legend>État</legend>
              <div className="segmented" role="radiogroup" aria-label="État">
                {ETATS_FILTRE.map((e) => (
                  <button
                    type="button"
                    key={e.value || 'tous'}
                    role="radio"
                    aria-checked={f.etat === e.value}
                    className={f.etat === e.value ? 'is-active' : ''}
                    onClick={() => set({ etat: e.value })}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="field">
              <legend>Prix (FCFA)</legend>
              <div className="prix-range">
                <input
                  className="input"
                  inputMode="numeric"
                  aria-label="Prix minimum"
                  placeholder="Min"
                  value={affichePrix(f.prixMin)}
                  onChange={(e) => set({ prixMin: e.target.value.replace(/\D/g, '').slice(0, 9) })}
                  aria-invalid={invalid}
                />
                <span aria-hidden="true">–</span>
                <input
                  className="input"
                  inputMode="numeric"
                  aria-label="Prix maximum"
                  placeholder="Max"
                  value={affichePrix(f.prixMax)}
                  onChange={(e) => set({ prixMax: e.target.value.replace(/\D/g, '').slice(0, 9) })}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? 'f-prix-err' : undefined}
                />
              </div>
              {invalid && (
                <p className="error" id="f-prix-err" role="alert">
                  Le prix maximum doit être supérieur ou égal au prix minimum
                </p>
              )}
            </fieldset>

            <div className="field">
              <label htmlFor="f-ville">Ville ou région</label>
              <select id="f-ville" className="input" value={f.ville} onChange={(e) => set({ ville: e.target.value })}>
                <option value="">Tout le Sénégal</option>
                {VILLES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="sheet-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setF({ ...EMPTY_FILTERS, q: f.q, sort: f.sort })}
            >
              Réinitialiser
            </button>
            <button type="submit" className="btn btn-primary" disabled={invalid}>
              {count === null || invalid
                ? 'Voir les résultats'
                : count === 0
                  ? 'Aucun résultat'
                  : `Voir les ${count} résultat${count > 1 ? 's' : ''}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
