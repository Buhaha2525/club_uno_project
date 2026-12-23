import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import {
  AdminVendeur,
  changerStatutVendeur,
  fetchVendeurs,
  StatutCompte,
  STATUTS_COMPTE,
  supprimerVendeur,
} from '../../lib/admin';
import { dateLongue } from '../../lib/format';
import { useNotice } from './useNotice';

/**
 * Vendeurs (US-22) : liste (numéro masqué), suspendre / réactiver, supprimer avec confirmation.
 * Suspendu : le vendeur ne peut plus se connecter et ses annonces quittent le catalogue.
 */
export function VendeursView({ onChange }: { onChange?: () => void }) {
  const [q, setQ] = useState('');
  const [statut, setStatut] = useState<StatutCompte | ''>('');
  const [page, setPage] = useState<{ items: AdminVendeur[]; total: number } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [aSupprimer, setASupprimer] = useState<AdminVendeur | null>(null);
  const [notice, Notice] = useNotice();
  const recherche = useRef(0);

  const load = useCallback(() => {
    const n = ++recherche.current; // seule la dernière recherche compte
    setError('');
    fetchVendeurs({ q, statut })
      .then((p) => n === recherche.current && setPage(p))
      .catch((e) => n === recherche.current && setError(e instanceof ApiError ? e.message : 'Chargement impossible.'));
  }, [q, statut]);
  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0); // recherche pendant la saisie, sans une requête par touche
    return () => clearTimeout(t);
  }, [load, q]);

  const agir = async (v: AdminVendeur, fn: () => Promise<{ message?: string } | void>, message?: string) => {
    setBusy(v.id);
    try {
      const r = await fn();
      notice((r && r.message) || message || '');
      load();
      onChange?.();
      return true;
    } catch (e) {
      notice(e instanceof Error ? e.message : 'L’action n’a pas abouti. Réessayez.');
      if (e instanceof ApiError && e.status === 404) load();
      return false;
    } finally {
      setBusy(null);
    }
  };

  const supprimer = async () => {
    if (!aSupprimer) return;
    const v = aSupprimer;
    if (await agir(v, () => supprimerVendeur(v.id), `Compte de ${v.prenom} ${v.nom} supprimé, avec ses annonces.`))
      setASupprimer(null);
  };

  return (
    <section aria-labelledby="t-vendeurs">
      <h1 id="t-vendeurs">Vendeurs</h1>
      <div className="admin-filtres">
        <input
          className="input"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Nom, ville ou numéro complet"
          aria-label="Rechercher un vendeur"
        />
        <select
          className="input"
          value={statut}
          onChange={(e) => setStatut(e.target.value as StatutCompte | '')}
          aria-label="Statut du compte"
        >
          <option value="">Tous les statuts</option>
          {(Object.keys(STATUTS_COMPTE) as StatutCompte[]).map((s) => (
            <option key={s} value={s}>
              {STATUTS_COMPTE[s].label}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <div className="alert" role="alert">
          {error}{' '}
          <button type="button" className="link-btn" onClick={load}>
            Réessayer
          </button>
        </div>
      )}
      {!page && !error && <p className="hint">Chargement…</p>}
      {page && (
        <p className="hint">
          {page.total} vendeur{page.total > 1 ? 's' : ''}
          {page.total > page.items.length ? ` (les ${page.items.length} plus récents)` : ''}
        </p>
      )}
      {page?.items.length === 0 && <p className="empty">Aucun vendeur ne correspond.</p>}
      {page && page.items.length > 0 && (
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">Vendeur</th>
              <th scope="col">Téléphone</th>
              <th scope="col">Ville</th>
              <th scope="col">Inscrit le</th>
              <th scope="col">Annonces</th>
              <th scope="col">Statut</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((v) => (
              <tr key={v.id} className="is-statique">
                <td className="admin-vendeur">
                  {v.prenom} {v.nom}
                </td>
                <td data-label="Téléphone">{v.telephoneMasque}</td>
                <td data-label="Ville">{v.ville}</td>
                <td data-label="Inscrit le">{dateLongue(v.inscritLe)}</td>
                <td data-label="Annonces">
                  {v.annonces.total}
                  {v.annonces.total > 0 && (
                    <span className="hint">
                      {' '}
                      · {v.annonces.actives} en ligne
                      {v.annonces.enAttente > 0 && `, ${v.annonces.enAttente} en attente`}
                    </span>
                  )}
                </td>
                <td data-label="Statut">
                  <span className={`badge ${STATUTS_COMPTE[v.statut].className}`}>
                    {STATUTS_COMPTE[v.statut].label}
                  </span>
                </td>
                <td className="admin-actions">
                  {v.statut === 'ACTIF' && (
                    <button
                      type="button"
                      className="btn-mini btn-rejeter"
                      onClick={() => agir(v, () => changerStatutVendeur(v.id, 'SUSPENDU'))}
                      disabled={busy === v.id}
                      aria-label={`Suspendre ${v.prenom} ${v.nom}`}
                    >
                      Suspendre
                    </button>
                  )}
                  {v.statut === 'SUSPENDU' && (
                    <button
                      type="button"
                      className="btn-mini btn-valider"
                      onClick={() => agir(v, () => changerStatutVendeur(v.id, 'ACTIF'))}
                      disabled={busy === v.id}
                      aria-label={`Réactiver ${v.prenom} ${v.nom}`}
                    >
                      Réactiver
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-mini btn-mini-danger"
                    onClick={() => setASupprimer(v)}
                    disabled={busy === v.id}
                    aria-label={`Supprimer ${v.prenom} ${v.nom}`}
                  >
                    Supprimer
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {aSupprimer && (
        <ConfirmationSuppression
          vendeur={aSupprimer}
          busy={busy === aSupprimer.id}
          onCancel={() => setASupprimer(null)}
          onConfirm={supprimer}
        />
      )}
      {Notice}
    </section>
  );
}

function ConfirmationSuppression({
  vendeur: v,
  busy,
  onCancel,
  onConfirm,
}: {
  vendeur: AdminVendeur;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const annuler = useRef<HTMLButtonElement>(null);
  const fermer = useRef(onCancel);
  fermer.current = onCancel;
  useEffect(() => {
    const origine = document.activeElement as HTMLElement | null;
    annuler.current?.focus(); // l'action sûre a le focus
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && fermer.current();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      origine?.focus?.();
    };
  }, []);
  const n = v.annonces.total;
  return (
    <div className="admin-overlay" onClick={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div
        className="admin-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="conf-titre"
        aria-describedby="conf-texte"
      >
        <h2 id="conf-titre">
          Supprimer le compte de {v.prenom} {v.nom} ?
        </h2>
        <p id="conf-texte">
          {n > 0
            ? `Le compte, ses ${n} annonce${n > 1 ? 's' : ''} et leurs photos seront effacés définitivement.`
            : 'Le compte sera effacé définitivement.'}{' '}
          Cette action est irréversible. Pour un simple blocage, préférez « Suspendre ».
        </p>
        <div className="admin-dialog-actions">
          <button type="button" className="btn btn-ghost" ref={annuler} onClick={onCancel} disabled={busy}>
            Annuler
          </button>
          <button type="button" className="btn btn-rejeter" onClick={onConfirm} disabled={busy}>
            {busy ? 'Suppression…' : 'Confirmer la suppression'}
          </button>
        </div>
      </div>
    </div>
  );
}
