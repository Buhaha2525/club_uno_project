import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PublishError, publishDraft, PublishProgress } from '../lib/publish';

export const PUBLISHED_MESSAGE = 'Annonce envoyée ✓ Elle sera visible après validation.';

/** /publication : envoie le brouillon après connexion ou inscription (US-06). */
export function PublishPage() {
  const navigate = useNavigate();
  const [progress, setProgress] = useState<PublishProgress | null>(null);
  const [error, setError] = useState<PublishError | null>(null);
  const started = useRef(false);

  const run = useCallback(async () => {
    setError(null);
    try {
      await publishDraft(setProgress);
      navigate('/vendeur', { replace: true, state: { message: PUBLISHED_MESSAGE } });
    } catch (e) {
      setError(e instanceof PublishError ? e : new PublishError(String(e), true));
    }
  }, [navigate]);

  useEffect(() => {
    if (started.current) return; // une seule publication, même si l'effet est rejoué
    started.current = true;
    void run();
  }, [run]);

  const label =
    progress?.etape === 'photos'
      ? `Envoi des photos ${progress.numero}/${progress.total}…`
      : progress?.etape === 'annonce'
        ? 'Création de l’annonce…'
        : 'Préparation de l’envoi…';
  const pct =
    progress?.etape === 'photos' ? Math.round(((progress.numero - 1) / progress.total) * 90) : progress ? 95 : 0;

  return (
    <>
      <header className="appbar">
        <Link to="/" className="logo">
          SecondTech<span>Sn</span>
        </Link>
      </header>
      <main className="page">
        <h1>Publication de votre annonce</h1>
        {!error && (
          <div role="status" aria-live="polite" style={{ marginTop: 24 }}>
            <p className="sub">{label}</p>
            <div className="upload-bar" aria-hidden="true">
              <span style={{ width: `${pct}%` }} />
            </div>
            <p className="hint">Gardez cette page ouverte quelques secondes.</p>
          </div>
        )}
        {error && (
          <div style={{ marginTop: 16 }}>
            <div className="alert" role="alert">
              {error.message}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
              {error.retryable && (
                <button type="button" className="btn btn-primary" onClick={run}>
                  Réessayer
                </button>
              )}
              <Link className="btn btn-ghost" to="/deposer" style={{ flex: 'none' }}>
                Modifier l’annonce
              </Link>
              {!error.retryable && <Link to="/vendeur">Aller à mon espace</Link>}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
