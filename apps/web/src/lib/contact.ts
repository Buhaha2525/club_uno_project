/** Contact du vendeur (US-15) : le lien (et donc le numéro) n'arrive qu'après le clic. */
import { api } from '../api/client';

export type Canal = 'whatsapp' | 'appel';

export const demanderContact = (id: string, canal: Canal) =>
  api<{ url: string }>(`/annonces/${id}/contact`, { method: 'POST', json: { canal } });

/** Ouvre WhatsApp ou le clavier d'appel (isolé pour les tests). */
export const ouvrir = (url: string) => {
  window.location.href = url;
};
