import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { AnnonceCard } from '../components/AnnonceCard';
import { FiltersSheet } from '../components/FiltersSheet';
import { Header } from '../components/Header';
import { useCategories } from '../lib/categories';
import { AnnonceCard as Card, fetchCatalogue } from '../lib/catalogue';
import {
  activeChips,
  countFilters,
  EMPTY_FILTERS,
  Filters,
  filtersToParams,
  parseFilters,
  Tri,
  TRIS,
} from '../lib/filters';

const NETWORK_ERROR = 'Impossible de charger les annonces. Vérifiez votre connexion.';

/**
 * Accueil / catalogue public, sans compte (US-10) : recherche, catégories, grille, « Charger plus ».
 * Les paramètres sont dans l'URL (/?categorie=…&q=…) : la page se partage telle quelle.
 */
export function CataloguePage() {
  const [params, setParams] = useSearchParams();
  // Clé stable : on ne recharge que si les filtres changent vraiment.
  const key = filtersToParams(parseFilters(params)).toString();
  const filters = useMemo(() => parseFilters(new URLSearchParams(key)), [key]);
  const { categorie, q } = filters;
  const categories = useCategories();
  const [sheetOpen, setSheetOpen] = useState(false);

  const [items, setItems] = useState<Card[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState(q);
  const now = useRef(new Date());
  const request = useRef(0);

  const load = useCallback(
    async (p: number) => {
      const id = ++request.current; // une réponse arrivée trop tard (filtre changé entre-temps) est ignorée
      setLoading(true);
      setError('');
      try {
        const res = await fetchCatalogue({ page: p, ...filters });
        if (id !== request.current) return;
        setItems((prev) =>
          p === 1 ? res.items : [...prev, ...res.items.filter((a) => !prev.some((b) => b.id === a.id))],
        );
        setPage(res.page);
        setTotal(res.total);
        setHasMore(res.hasMore);
      } catch (e) {
        if (id === request.current) setError(e instanceof ApiError && e.status !== 0 ? e.message : NETWORK_ERROR);
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [filters],
  );

  useEffect(() => {
    setSearch(q);
    void load(1);
  }, [load, q]);

  /** Applique des filtres : ils vont dans l'adresse, la liste se recharge. */
  const apply = (next: Filters) => setParams(filtersToParams(next));
  const update = (patch: Partial<Filters>) => apply({ ...filters, ...patch });
  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    update({ q: search.trim() });
    (document.activeElement as HTMLElement | null)?.blur(); // referme le clavier du téléphone
  };

  const chips = activeChips(filters, (slug) => categories.list.find((c) => c.slug === slug)?.nom);
  const filtered = chips.length > 0;
  const nbFiltres = countFilters(filters);
  // « Tout effacer » retire les filtres et le mot-clé mais garde le tri choisi.
  const toutEffacer = () => apply({ ...EMPTY_FILTERS, sort: filters.sort });
  const first = page === 1 && loading && !items.length;

  return (
    <>
      <Header />
      <div className="catalogue-top">
        <form role="search" className="search-bar" onSubmit={onSearch}>
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            enterKeyHint="search"
            placeholder="Rechercher un produit…"
            aria-label="Rechercher une annonce"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            maxLength={100}
          />
        </form>
      </div>

      <nav className="cat-row" aria-label="Catégories">
        <button
          type="button"
          className={`cat-chip${categorie ? '' : ' is-active'}`}
          aria-pressed={!categorie}
          onClick={() => update({ categorie: '' })}
        >
          Tout
        </button>
        {categories.list.map((c) => (
          <button
            type="button"
            key={c.id}
            className={`cat-chip${categorie === c.slug ? ' is-active' : ''}`}
            aria-pressed={categorie === c.slug}
            onClick={() => update({ categorie: categorie === c.slug ? '' : c.slug })}
          >
            {c.nom}
          </button>
        ))}
      </nav>

      <main className="catalogue">
        <div className="catalogue-toolbar">
          <button
            type="button"
            className="filters-btn"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            aria-label={nbFiltres ? `Filtres, ${nbFiltres} actif${nbFiltres > 1 ? 's' : ''}` : 'Filtres'}
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M4 6h16M7 12h10M10 18h4" />
            </svg>
            Filtres
            {nbFiltres > 0 && <span className="filters-count">{nbFiltres}</span>}
          </button>
          <label className="sort-select">
            <span>Trier :</span>
            <select
              value={filters.sort}
              onChange={(e) => update({ sort: e.target.value as Tri })}
              aria-label="Trier les annonces"
            >
              {TRIS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="catalogue-head">
          <h1>{filtered ? 'Résultats' : filters.sort === 'recent' ? 'Annonces récentes' : 'Toutes les annonces'}</h1>
          {!first && !error && (
            <p className="hint" aria-live="polite">
              {total} annonce{total > 1 ? 's' : ''}
            </p>
          )}
        </div>

        {chips.length > 0 && (
          <ul className="active-chips" aria-label="Filtres actifs">
            {chips.map((c) => (
              <li key={c.key}>
                <button
                  type="button"
                  className="active-chip"
                  onClick={() => update(c.clear)}
                  aria-label={`Retirer le filtre ${c.label}`}
                >
                  {c.label} <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="link-btn" onClick={toutEffacer}>
                Tout effacer
              </button>
            </li>
          </ul>
        )}

        {error && !items.length && (
          <div className="alert" role="alert">
            {error}{' '}
            <button type="button" className="link-btn" onClick={() => load(1)}>
              Réessayer
            </button>
          </div>
        )}

        {first ? (
          <ul className="annonce-grid" aria-busy="true" aria-label="Chargement des annonces">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="annonce-card is-skeleton" aria-hidden="true">
                <div className="annonce-card-photo" />
                <div className="annonce-card-body">
                  <span />
                  <span />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          items.length > 0 && (
            <ul className="annonce-grid">
              {items.map((a, i) => (
                <AnnonceCard key={a.id} annonce={a} now={now.current} eager={i < 4} />
              ))}
            </ul>
          )
        )}

        {!loading && !error && !items.length && (
          <div className="empty">
            {filtered ? (
              <>
                <p>Aucune annonce ne correspond à votre recherche.</p>
                <p className="hint">Essayez d’élargir la zone ou la fourchette de prix.</p>
                <button type="button" className="btn btn-ghost" onClick={toutEffacer}>
                  Réinitialiser les filtres
                </button>
              </>
            ) : (
              <>
                <p>Aucune annonce en ligne pour le moment.</p>
                <Link to="/deposer" className="btn btn-accent">
                  Déposer la première annonce
                </Link>
              </>
            )}
          </div>
        )}

        {items.length > 0 && error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        {items.length > 0 && (hasMore || error) && (
          <button
            type="button"
            className="btn btn-ghost load-more"
            onClick={() => load(page + 1)} // « page » = dernière page reçue : un nouvel essai redemande la suivante
            disabled={loading}
          >
            {loading ? 'Chargement…' : error ? 'Réessayer' : 'Charger plus d’annonces'}
          </button>
        )}
      </main>

      {sheetOpen && (
        <FiltersSheet
          initial={filters}
          categories={categories.list}
          onClose={() => setSheetOpen(false)}
          onApply={(f) => {
            setSheetOpen(false);
            apply(f);
          }}
        />
      )}
    </>
  );
}
