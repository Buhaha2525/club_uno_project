/**
 * Brouillon du dépôt d'annonce, conservé dans IndexedDB (champs + photos).
 * Les photos sont stockées en ArrayBuffer (accepté partout, contrairement aux Blob sur certains
 * navigateurs Android anciens) et redeviennent des Blob à la lecture.
 * Survit à la fermeture de l'onglet ; relu par /deposer, puis par US-06 pour publier après l'inscription.
 * Sans IndexedDB (navigation privée stricte), le brouillon reste en mémoire pour la session.
 */
import { DepotForm } from './annonce';

export interface DraftPhoto {
  id: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  /** Renseigné quand la photo a été reçue par le serveur (US-06) : pas de nouvel envoi si on réessaie */
  uploaded?: { publicId: string; url: string; version?: number; signature?: string };
  /** Photo affichée dans le catalogue (US-08) ; une seule à la fois */
  principale?: boolean;
  /** Photo déjà en ligne (modification, US-17) : vignette affichée à la place du fichier, qui est vide */
  preview?: string;
}

export interface Draft {
  form: DepotForm;
  photos: DraftPhoto[];
  etape: number;
  /** Vrai après « Publier mon annonce » : US-06 l'enverra dès que le vendeur est connecté. */
  aPublier: boolean;
  /** Référence d'envoi de l'annonce : rejouer POST /annonces ne crée pas de doublon (US-06) */
  clientRef?: string;
  updatedAt: number;
}

/** Forme stockée : la photo en octets bruts. */
interface StoredPhoto extends Omit<DraftPhoto, 'blob'> {
  data: ArrayBuffer;
}
interface StoredDraft extends Omit<Draft, 'photos'> {
  photos: StoredPhoto[];
}

function toBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(blob);
  });
}

const DB = 'secondtech';
const STORE = 'brouillons';
const KEY = 'depot';
let memory: Draft | null = null;

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await open();
  if (!db) throw new Error('indexeddb-indisponible');
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadDraft(): Promise<Draft | null> {
  try {
    const stored = (await run('readonly', (s) => s.get(KEY))) as StoredDraft | undefined;
    if (!stored) return null;
    return {
      ...stored,
      photos: stored.photos.map(({ data, ...p }) => ({ ...p, blob: new Blob([data], { type: p.type }) })),
    };
  } catch {
    return memory;
  }
}

export async function saveDraft(d: Omit<Draft, 'updatedAt'>): Promise<void> {
  const value: Draft = { ...d, updatedAt: Date.now() };
  memory = value;
  try {
    const photos = await Promise.all(d.photos.map(async ({ blob, ...p }) => ({ ...p, data: await toBuffer(blob) })));
    const stored: StoredDraft = { ...value, photos };
    await run('readwrite', (s) => s.put(stored, KEY));
  } catch {
    /* quota dépassé ou IndexedDB indisponible : la copie en mémoire suffit pour cette session */
  }
}

export async function clearDraft(): Promise<void> {
  memory = null;
  try {
    await run('readwrite', (s) => s.delete(KEY));
  } catch {
    /* rien à effacer */
  }
}
