/**
 * Modification d'une annonce (US-17) : le formulaire de dépôt est pré-rempli depuis
 * GET /vendeur/annonces/:id, puis PATCH /annonces/:id. Les photos déjà en ligne ne sont pas renvoyées ;
 * seules les nouvelles sont envoyées. Toute modification renvoie l'annonce en modération (côté API).
 */
import { api, ApiError } from '../api/client';
import { DepotForm } from './annonce';
import { DraftPhoto } from './draft';
import { formatPhone } from './phone';
import { ensurePrincipale } from './photos';
import { annonceBody, PublishError, PublishProgress, toPublishError } from './publish';
import { Statut } from './vendeur';
import { getUploadTicket, uploadPhoto } from './upload';

export interface AnnonceDetail {
  id: string;
  slug: string;
  titre: string;
  categorie: { id: string; nom: string; slug: string };
  etat: DepotForm['etat'];
  description: string;
  prix: number;
  negociable: boolean;
  ville: string;
  quartier: string;
  telephone: string;
  whatsapp: string | null;
  marque: string | null;
  anneeAchat: number | null;
  couleur: string | null;
  reference: string | null;
  statut: Statut;
  motifRejet: string | null;
  photos: Array<{ publicId: string; url: string; thumb: string; position: number; principale: boolean }>;
}

export const MODIF_MESSAGES = {
  introuvable: 'Annonce introuvable.',
  vendue: 'Cette annonce est vendue : elle ne peut plus être modifiée.',
  enregistree: 'Modifications enregistrées ✓ L’annonce repasse en modération avant d’être visible.',
};

export const fetchPourModification = (id: string) => api<AnnonceDetail>(`/vendeur/annonces/${id}`);

/** Annonce enregistrée → champs du formulaire de dépôt et photos (sans fichier, vignette en ligne). */
export function versFormulaire(a: AnnonceDetail): { form: DepotForm; photos: DraftPhoto[] } {
  const form: DepotForm = {
    titre: a.titre,
    categorieId: a.categorie.id,
    etat: a.etat,
    description: a.description,
    marque: a.marque ?? '',
    anneeAchat: a.anneeAchat ? String(a.anneeAchat) : '',
    couleur: a.couleur ?? '',
    reference: a.reference ?? '',
    prix: String(a.prix),
    negociable: a.negociable,
    ville: a.ville,
    quartier: a.quartier,
    telephone: formatPhone(a.telephone),
    whatsapp: a.whatsapp ? formatPhone(a.whatsapp) : '',
  };
  const photos = [...a.photos]
    .sort((x, y) => x.position - y.position)
    .map<DraftPhoto>((p) => ({
      id: `en-ligne-${p.publicId}`,
      name: p.publicId.split('/').pop() ?? 'photo',
      type: 'image/jpeg',
      size: 0,
      blob: new Blob([]),
      uploaded: { publicId: p.publicId, url: p.url },
      principale: p.principale,
      preview: p.thumb || p.url,
    }));
  return { form, photos: ensurePrincipale(photos) };
}

/** Corps de PATCH : comme la création, mais un champ facultatif vidé est effacé (null) et sans clientRef. */
export function corpsModification(form: DepotForm, photos: DraftPhoto[]) {
  const { clientRef: _ref, ...b } = annonceBody({ form, photos, etape: 0, aPublier: false, updatedAt: 0 });
  return {
    ...b,
    whatsapp: b.whatsapp ?? null,
    marque: b.marque ?? null,
    anneeAchat: b.anneeAchat ?? null,
    couleur: b.couleur ?? null,
    reference: b.reference ?? null,
  };
}

/** Envoie les nouvelles photos puis la modification. Les photos reçues sont gardées si l'on réessaie. */
export async function enregistrerModifications(
  id: string,
  form: DepotForm,
  photos: DraftPhoto[],
  onProgress: (p: PublishProgress) => void = () => undefined,
): Promise<AnnonceDetail> {
  try {
    const ticket = photos.some((p) => !p.uploaded) ? await getUploadTicket() : null;
    for (const [i, photo] of photos.entries()) {
      onProgress({ etape: 'photos', numero: i + 1, total: photos.length });
      if (!photo.uploaded) photo.uploaded = await uploadPhoto(ticket!, photo.blob, photo.name);
    }
    onProgress({ etape: 'annonce' });
    return await api<AnnonceDetail>(`/annonces/${id}`, { method: 'PATCH', json: corpsModification(form, photos) });
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) throw new PublishError(MODIF_MESSAGES.vendue, false);
    if (e instanceof ApiError && e.status === 404) throw new PublishError(MODIF_MESSAGES.introuvable, false);
    throw toPublishError(e);
  }
}
