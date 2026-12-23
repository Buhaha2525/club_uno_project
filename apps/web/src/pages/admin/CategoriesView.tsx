import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { AdminCategorie, creerCategorie, deplacer, fetchCategoriesAdmin, modifierCategorie } from '../../lib/admin';
import { useNotice } from './useNotice';

/**
 * Catégories (US-22) : ordre / nom / slug / annonces / visible, ajout, renommage, masquage.
 * Une catégorie ne se supprime pas : masquée, elle disparaît du catalogue et du formulaire de dépôt.
 */
export function CategoriesView() {
  const [liste, setListe] = useState<AdminCategorie[] | null>(null);
  const [error, setError] = useState('');
  const [nom, setNom] = useState('');
  const [ajoutErreur, setAjoutErreur] = useState('');
  const [busy, setBusy] = useState(false);
  const [edition, setEdition] = useState<{ id: string; nom: string; erreur: string } | null>(null);
  const [notice, Notice] = useNotice();

  const load = useCallback(() => {
    setError('');
    fetchCategoriesAdmin()
      .then(setListe)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Chargement impossible.'));
  }, []);
  useEffect(load, [load]);

  /** Lance une modification ; recharge la liste ensuite (ordre, compteurs). */
  const agir = async (fn: () => Promise<unknown>, message: string, surErreur?: (m: string) => void) => {
    setBusy(true);
    try {
      await fn();
      notice(message);
      load();
      return true;
    } catch (e) {
      const m = e instanceof Error ? e.message : 'L’action n’a pas abouti. Réessayez.';
      if (surErreur) surErreur(m);
      else notice(m);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const ajouter = async () => {
    setAjoutErreur('');
    if (nom.trim().length < 2) return setAjoutErreur('Indiquez un nom d’au moins 2 caractères.');
    if (await agir(() => creerCategorie(nom.trim()), `Catégorie « ${nom.trim()} » ajoutée.`, setAjoutErreur))
      setNom('');
  };

  const renommer = async () => {
    if (!edition) return;
    const nouveau = edition.nom.trim();
    if (nouveau.length < 2) return setEdition({ ...edition, erreur: 'Au moins 2 caractères.' });
    const ok = await agir(
      () => modifierCategorie(edition.id, { nom: nouveau }),
      `Catégorie renommée en « ${nouveau} ».`,
      (erreur) => setEdition((x) => x && { ...x, erreur }),
    );
    if (ok) setEdition(null);
  };

  const monter = (c: AdminCategorie, sens: -1 | 1) =>
    liste &&
    agir(
      () => Promise.all(deplacer(liste, c.id, sens).map((x) => modifierCategorie(x.id, { ordre: x.ordre }))),
      `« ${c.nom} » déplacée.`,
    );

  const basculer = (c: AdminCategorie) =>
    agir(
      () => modifierCategorie(c.id, { actif: !c.actif }),
      c.actif
        ? `« ${c.nom} » masquée : elle n’apparaît plus dans le catalogue ni dans le formulaire de dépôt.`
        : `« ${c.nom} » de nouveau visible.`,
    );

  return (
    <section aria-labelledby="t-categories">
      <h1 id="t-categories">Catégories</h1>
      <form
        className="admin-ajout"
        onSubmit={(e) => {
          e.preventDefault();
          void ajouter();
        }}
      >
        <label htmlFor="nouvelle-categorie">Nouvelle catégorie</label>
        <div className="admin-ajout-ligne">
          <input
            id="nouvelle-categorie"
            className="input"
            value={nom}
            maxLength={80}
            onChange={(e) => setNom(e.target.value)}
            placeholder="Ex. Consoles de jeux"
            aria-invalid={!!ajoutErreur}
            aria-describedby={ajoutErreur ? 'ajout-erreur' : undefined}
          />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Ajouter
          </button>
        </div>
        {ajoutErreur && (
          <p id="ajout-erreur" className="error" role="alert">
            {ajoutErreur}
          </p>
        )}
      </form>
      <p className="hint">
        Une catégorie qui ne doit plus servir se masque (elle n’est jamais supprimée) : ses annonces restent en ligne.
        Renommer ne change pas son adresse (slug).
      </p>
      {error && (
        <div className="alert" role="alert">
          {error}{' '}
          <button type="button" className="link-btn" onClick={load}>
            Réessayer
          </button>
        </div>
      )}
      {!liste && !error && <p className="hint">Chargement…</p>}
      {liste && (
        <table className="admin-table admin-table-categories">
          <thead>
            <tr>
              <th scope="col">Ordre</th>
              <th scope="col">Nom</th>
              <th scope="col">Slug</th>
              <th scope="col">Annonces</th>
              <th scope="col">Visible</th>
            </tr>
          </thead>
          <tbody>
            {liste.map((c, i) => (
              <tr key={c.id} className={c.actif ? undefined : 'is-masquee'}>
                <td data-label="Ordre" className="admin-ordre">
                  <span>{i + 1}</span>
                  <button
                    type="button"
                    className="btn-icone"
                    onClick={() => monter(c, -1)}
                    disabled={busy || i === 0}
                    aria-label={`Monter « ${c.nom} »`}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn-icone"
                    onClick={() => monter(c, 1)}
                    disabled={busy || i === liste.length - 1}
                    aria-label={`Descendre « ${c.nom} »`}
                  >
                    ↓
                  </button>
                </td>
                <td data-label="Nom">
                  {edition?.id === c.id ? (
                    <form
                      className="admin-renommer"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void renommer();
                      }}
                    >
                      <input
                        className="input"
                        value={edition.nom}
                        maxLength={80}
                        onChange={(e) => setEdition({ ...edition, nom: e.target.value, erreur: '' })}
                        onKeyDown={(e) => e.key === 'Escape' && setEdition(null)}
                        aria-label={`Nouveau nom de « ${c.nom} »`}
                        autoFocus
                      />
                      <button type="submit" className="btn-mini btn-valider" disabled={busy}>
                        Enregistrer
                      </button>
                      <button type="button" className="btn-mini" onClick={() => setEdition(null)}>
                        Annuler
                      </button>
                      {edition.erreur && (
                        <span className="error" role="alert">
                          {edition.erreur}
                        </span>
                      )}
                    </form>
                  ) : (
                    <span className="admin-nom">
                      {c.nom}
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setEdition({ id: c.id, nom: c.nom, erreur: '' })}
                        aria-label={`Renommer « ${c.nom} »`}
                      >
                        Renommer
                      </button>
                    </span>
                  )}
                </td>
                <td data-label="Slug">
                  <code>{c.slug}</code>
                </td>
                <td data-label="Annonces">
                  {c.annonces}
                  {c.annonces > 0 && <span className="hint"> · {c.actives} en ligne</span>}
                </td>
                <td data-label="Visible">
                  <label className="admin-switch">
                    <input
                      type="checkbox"
                      role="switch"
                      checked={c.actif}
                      onChange={() => basculer(c)}
                      disabled={busy}
                      aria-label={`« ${c.nom} » visible`}
                    />
                    <span>{c.actif ? 'Visible' : 'Masquée'}</span>
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {Notice}
    </section>
  );
}
