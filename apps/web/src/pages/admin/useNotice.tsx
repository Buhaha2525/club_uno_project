import { ReactNode, useEffect, useState } from 'react';

/** Durée d'affichage d'un message après une action du back-office. */
export const NOTICE_MS = 5000;

/** Message bref en bas de l'écran (role=status), effacé au bout de 5 s. */
export function useNotice(): [(message: string) => void, ReactNode] {
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), NOTICE_MS);
    return () => clearTimeout(t);
  }, [message]);
  return [
    setMessage,
    message ? (
      <p className="toast toast-fixed" role="status">
        {message}
      </p>
    ) : null,
  ];
}
