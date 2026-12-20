/**
 * Envoi d'une photo (US-07). L'API dit comment (POST /uploads/signature) :
 * - cloudinary : envoi direct du navigateur vers Cloudinary avec les champs signés ;
 * - local (développement) : POST /uploads/photos de l'API.
 */
import { api, ApiError } from '../api/client';

export type UploadTicket =
  | { provider: 'cloudinary'; uploadUrl: string; fileField: string; fields: Record<string, string>; maxBytes: number }
  | { provider: 'local'; uploadUrl: string; fileField: string; fields: Record<string, string>; maxBytes: number };

export interface UploadedPhoto {
  publicId: string;
  url: string;
  /** Réponse signée de Cloudinary, revérifiée par l'API à la création de l'annonce */
  version?: number;
  signature?: string;
}

export const UPLOAD_MESSAGES = {
  network: 'Connexion impossible. Vérifiez votre connexion internet et réessayez.',
  refused: 'Le service photos a refusé l’envoi. Réessayez dans un instant.',
};

export const getUploadTicket = () => api<UploadTicket>('/uploads/signature', { method: 'POST' });

interface CloudinaryResponse {
  public_id: string;
  version: number;
  signature: string;
  secure_url: string;
  error?: { message?: string };
}

export async function uploadPhoto(ticket: UploadTicket, blob: Blob, name: string): Promise<UploadedPhoto> {
  const body = new FormData();
  for (const [k, v] of Object.entries(ticket.fields)) body.append(k, v);
  body.append(ticket.fileField, blob, name);

  if (ticket.provider === 'local') return api<UploadedPhoto>('/uploads/photos', { method: 'POST', body });

  let res: Response;
  try {
    // Pas de jeton SecondTech vers Cloudinary : la signature suffit.
    res = await fetch(ticket.uploadUrl, { method: 'POST', body });
  } catch {
    throw new ApiError(0, UPLOAD_MESSAGES.network);
  }
  const data = (await res.json().catch(() => ({}))) as Partial<CloudinaryResponse>;
  if (!res.ok || !data.public_id || !data.version || !data.signature || !data.secure_url) {
    // Signature expirée, format refusé… : erreur du service, à retenter avec une nouvelle signature.
    throw new ApiError(502, UPLOAD_MESSAGES.refused, {}, { cloudinary: data.error?.message ?? res.status });
  }
  return { publicId: data.public_id, url: data.secure_url, version: data.version, signature: data.signature };
}
