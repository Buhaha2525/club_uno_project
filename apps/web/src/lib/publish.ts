/**
 * Publication du brouillon après connexion ou inscription (US-06) :
 * photos envoyées une par une, puis POST /annonces, puis brouillon vidé.
 * En cas d'échec rien n'est perdu : les photos déjà reçues ne sont pas renvoyées
 * et la référence d'envoi évite de créer l'annonce deux fois.
 */
import { api, ApiError } from '../api/client';
import { clearDraft, Draft, loadDraft, saveDraft } from './draft';
import { normalizePhone } from './phone';
import { ensurePrincipale } from './photos';
import { getUploadTicket, uploadPhoto } from './upload';

export type PublishProgress = { etape: 'photos'; numero: number; total: number } | { etape: 'annonce' };

export interface AnnonceCreee {
  id: string;
  slug: string;
  titre: string;
  statut: string;
}

export class PublishError extends Error {
  constructor(
    message: string,
    /** true : réessayer peut réussir (réseau) ; false : il faut corriger l'annonce */
    public readonly retryable: boolean,
  ) {
    super(message);
  }
}

export const PUBLISH_MESSAGES = {
  noDraft: 'Aucune annonce en attente de publication.',
  network: 'La connexion a été coupée pendant l’envoi. Votre annonce est conservée sur ce téléphone : réessayez.',
  invalid: 'Certaines informations de l’annonce sont à corriger avant de la publier.',
  generic: 'L’envoi a échoué. Votre annonce est conservée : réessayez dans un instant.',
};

const newRef = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

export const toPublishError = (e: unknown): PublishError => {
  if (!(e instanceof ApiError)) return new PublishError(PUBLISH_MESSAGES.generic, true);
  if (e.status === 0) return new PublishError(PUBLISH_MESSAGES.network, true);
  if (e.status === 400 || e.status === 413) {
    const first = Object.values(e.fieldErrors)[0];
    return new PublishError(first ? `${PUBLISH_MESSAGES.invalid} ${first}` : e.message, false);
  }
  if (e.status === 401 || e.status === 403) return new PublishError(e.message, false);
  return new PublishError(PUBLISH_MESSAGES.generic, true);
};

/** Corps de POST /annonces à partir du brouillon : photos dans l'ordre choisi, avec la principale (US-08). */
export function annonceBody(d: Draft) {
  const f = d.form;
  return {
    titre: f.titre.trim(),
    categorieId: f.categorieId,
    etat: f.etat,
    description: f.description.trim(),
    prix: Number(f.prix),
    negociable: f.negociable,
    ville: f.ville,
    quartier: f.quartier.trim(),
    telephone: normalizePhone(f.telephone) ?? f.telephone,
    whatsapp: f.whatsapp.trim() ? (normalizePhone(f.whatsapp) ?? f.whatsapp) : undefined,
    marque: f.marque.trim() || undefined,
    anneeAchat: f.anneeAchat ? Number(f.anneeAchat) : undefined,
    couleur: f.couleur.trim() || undefined,
    reference: f.reference.trim() || undefined,
    photos: ensurePrincipale(d.photos).map(({ uploaded, principale }) => ({
      publicId: uploaded!.publicId,
      version: uploaded!.version,
      signature: uploaded!.signature,
      principale: Boolean(principale),
    })),
    clientRef: d.clientRef,
  };
}

export async function publishDraft(onProgress: (p: PublishProgress) => void = () => undefined): Promise<AnnonceCreee> {
  const draft = await loadDraft();
  if (!draft || !draft.photos.length) throw new PublishError(PUBLISH_MESSAGES.noDraft, false);
  const d: Draft = { ...draft, clientRef: draft.clientRef ?? newRef(), aPublier: true };
  const save = () =>
    saveDraft({ form: d.form, photos: d.photos, etape: d.etape, aPublier: true, clientRef: d.clientRef });
  if (!draft.clientRef) await save();

  try {
    // Signature demandée à chaque essai : elle expire après une heure chez Cloudinary.
    const ticket = d.photos.some((p) => !p.uploaded) ? await getUploadTicket() : null;
    for (const [i, photo] of d.photos.entries()) {
      onProgress({ etape: 'photos', numero: i + 1, total: d.photos.length });
      if (photo.uploaded) continue;
      photo.uploaded = await uploadPhoto(ticket!, photo.blob, photo.name);
      await save(); // chaque photo reçue est notée : un nouvel essai reprend à la suivante
    }
    onProgress({ etape: 'annonce' });
    const annonce = await api<AnnonceCreee>('/annonces', { method: 'POST', json: annonceBody(d) });
    await clearDraft();
    return annonce;
  } catch (e) {
    // Le serveur ne retrouve pas une photo (stockage vidé) : on les renverra toutes au prochain essai.
    if (e instanceof ApiError && e.fieldErrors.photos) {
      d.photos = d.photos.map(({ uploaded: _u, ...p }) => p);
      await save();
      throw new PublishError(e.fieldErrors.photos, true);
    }
    throw toPublishError(e);
  }
}
