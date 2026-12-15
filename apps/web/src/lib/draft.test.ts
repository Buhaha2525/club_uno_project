import { EMPTY_FORM } from './annonce';
import { clearDraft, loadDraft, saveDraft } from './draft';

const photo = () => ({
  id: 'p1',
  name: 'pc.jpg',
  type: 'image/jpeg',
  size: 3,
  blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
});

afterEach(clearDraft);

describe('brouillon IndexedDB', () => {
  it('enregistre et relit les champs et les photos (Blob)', async () => {
    await saveDraft({ form: { ...EMPTY_FORM, titre: 'HP EliteBook' }, photos: [photo()], etape: 1, aPublier: false });
    const d = await loadDraft();
    expect(d?.form.titre).toBe('HP EliteBook');
    expect(d?.etape).toBe(1);
    expect(d?.updatedAt).toBeGreaterThan(0);
    expect(d?.photos[0].name).toBe('pc.jpg');
    expect(d?.photos[0].blob.type).toBe('image/jpeg');
    const bytes = await new Promise<ArrayBuffer>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as ArrayBuffer);
      r.readAsArrayBuffer(d!.photos[0].blob);
    });
    expect([...new Uint8Array(bytes)]).toEqual([1, 2, 3]);
  });

  it('écrase le brouillon précédent et peut être vidé', async () => {
    await saveDraft({ form: { ...EMPTY_FORM, titre: 'A' }, photos: [], etape: 0, aPublier: false });
    await saveDraft({ form: { ...EMPTY_FORM, titre: 'B' }, photos: [], etape: 2, aPublier: true });
    expect((await loadDraft())?.form.titre).toBe('B');
    expect((await loadDraft())?.aPublier).toBe(true);
    await clearDraft();
    expect(await loadDraft()).toBeNull();
  });

  it('garde le brouillon en mémoire sans IndexedDB', async () => {
    const idb = globalThis.indexedDB;
    // @ts-expect-error navigation privée stricte
    delete globalThis.indexedDB;
    try {
      expect(await loadDraft()).toBeNull();
      await saveDraft({ form: { ...EMPTY_FORM, titre: 'Mémoire' }, photos: [], etape: 0, aPublier: false });
      expect((await loadDraft())?.form.titre).toBe('Mémoire');
      await clearDraft();
      expect(await loadDraft()).toBeNull();
    } finally {
      globalThis.indexedDB = idb;
    }
  });
});
