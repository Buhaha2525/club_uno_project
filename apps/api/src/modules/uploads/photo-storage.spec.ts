import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cloudinarySign, CloudinaryPhotoStorage, detectImageType, LocalPhotoStorage } from './photo-storage';

const USER = '11111111-1111-4111-8111-111111111111';
const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex');

describe('detectImageType', () => {
  it('reconnaît JPEG, PNG et WEBP par leurs premiers octets', () => {
    expect(detectImageType(JPEG)).toBe('jpg');
    expect(detectImageType(Buffer.from('89504e470d0a1a0a00', 'hex'))).toBe('png');
    expect(detectImageType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]))).toBe('webp');
    expect(detectImageType(Buffer.from('GIF89a'))).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe('LocalPhotoStorage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'photos-'));
  const storage = new LocalPhotoStorage(dir, 'http://localhost:3000');

  it('range la photo dans le dossier du vendeur et la retrouve', async () => {
    const p = await storage.save(USER, { buffer: JPEG, size: JPEG.length, mimetype: 'image/jpeg' });
    expect(p.publicId).toMatch(new RegExp(`^annonces/${USER}/[0-9a-f-]{36}\\.jpg$`));
    expect(p.url).toBe(`http://localhost:3000/uploads/${p.publicId}`);
    expect(readFileSync(join(dir, p.publicId))).toEqual(JPEG);
    await expect(storage.verify(USER, { publicId: p.publicId })).resolves.toBe(p.url);
    expect(storage.ticket()).toEqual({
      provider: 'local',
      uploadUrl: 'http://localhost:3000/uploads/photos',
      fileField: 'photo',
      fields: {},
      maxBytes: 5 * 1024 * 1024,
    });
  });

  it('refuse un fichier qui n’est pas une image', async () => {
    await expect(
      storage.save(USER, { buffer: Buffer.from('nope'), size: 4, mimetype: 'image/jpeg' }),
    ).rejects.toThrow();
  });

  it('ne sort jamais du dossier (identifiants mal formés)', async () => {
    await expect(storage.verify(USER, { publicId: '../../etc/passwd' })).resolves.toBeNull();
    await expect(storage.verify(USER, { publicId: `annonces/${USER}/../../x.jpg` })).resolves.toBeNull();
    await expect(
      storage.verify(USER, { publicId: `annonces/${USER}/00000000-0000-4000-8000-000000000000.jpg` }),
    ).resolves.toBeNull();
  });

  it('refuse la photo d’un autre vendeur', async () => {
    const p = await storage.save(USER, { buffer: JPEG, size: JPEG.length, mimetype: 'image/jpeg' });
    await expect(storage.verify('22222222-2222-4222-8222-222222222222', p)).resolves.toBeNull();
  });
});

describe('cloudinarySign', () => {
  it('suit l’exemple de la documentation Cloudinary', () => {
    expect(
      cloudinarySign(
        { timestamp: 1315060510, public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop' },
        'abcd',
      ),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });
});

describe('CloudinaryPhotoStorage', () => {
  const opts = { cloudName: 'demo-sn', apiKey: '123456', apiSecret: 'secret-de-test', folder: 'secondtech/annonces' };
  const storage = new CloudinaryPhotoStorage(opts, () => 1_766_000_000_000);
  const pid = `secondtech/annonces/${USER}/abc123`;
  const reponse = (publicId = pid, version = 1766000001) => ({
    publicId,
    version,
    signature: cloudinarySign({ public_id: publicId, version }, opts.apiSecret),
  });

  it('signe l’envoi direct : dossier du vendeur, formats, 1600 px', () => {
    const t = storage.ticket(USER);
    expect(t).toMatchObject({
      provider: 'cloudinary',
      uploadUrl: 'https://api.cloudinary.com/v1_1/demo-sn/image/upload',
      fileField: 'file',
      maxBytes: 5 * 1024 * 1024,
    });
    expect(t.fields).toEqual({
      allowed_formats: 'jpg,png,webp',
      folder: `secondtech/annonces/${USER}`,
      timestamp: '1766000000',
      transformation: 'c_limit,w_1600,h_1600',
      api_key: '123456',
      signature: cloudinarySign(
        {
          allowed_formats: 'jpg,png,webp',
          folder: `secondtech/annonces/${USER}`,
          timestamp: '1766000000',
          transformation: 'c_limit,w_1600,h_1600',
        },
        opts.apiSecret,
      ),
    });
    expect(JSON.stringify(t)).not.toContain(opts.apiSecret);
  });

  it('accepte une photo réellement reçue par notre compte et donne son URL optimisée', async () => {
    await expect(storage.verify(USER, reponse())).resolves.toBe(
      `https://res.cloudinary.com/demo-sn/image/upload/f_auto,q_auto/v1766000001/${pid}`,
    );
  });

  it('refuse signature fausse, version absente, autre vendeur ou identifiant douteux', async () => {
    await expect(storage.verify(USER, { ...reponse(), signature: 'f'.repeat(40) })).resolves.toBeNull();
    await expect(storage.verify(USER, { ...reponse(), version: 1766000002 })).resolves.toBeNull();
    await expect(storage.verify(USER, { publicId: pid })).resolves.toBeNull();
    await expect(storage.verify(USER, { ...reponse(), signature: 'court' })).resolves.toBeNull();
    const autre = `secondtech/annonces/22222222-2222-4222-8222-222222222222/abc123`;
    await expect(storage.verify(USER, reponse(autre))).resolves.toBeNull();
    await expect(storage.verify(USER, reponse(`secondtech/annonces/${USER}/../x`))).resolves.toBeNull();
    await expect(storage.verify(USER, reponse(`secondtech/annonces/${USER}/a b`))).resolves.toBeNull();
  });
});

describe('suppression des photos (US-18)', () => {
  it('local : supprime les fichiers du vendeur, ignore le reste et les fichiers déjà absents', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'photos-'));
    const storage = new LocalPhotoStorage(dir, 'http://localhost:3000');
    const p = await storage.save(USER, { buffer: JPEG, size: JPEG.length, mimetype: 'image/jpeg' });
    await storage.remove([p.publicId, 'annonces/seed/0.jpg', '../../etc/passwd']);
    expect(existsSync(join(dir, p.publicId))).toBe(false);
    await expect(storage.remove([p.publicId])).resolves.toBeUndefined();
  });

  it('Cloudinary : DELETE signé par l’API d’administration, 100 photos par appel, dossiers vendeurs seulement', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const http = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    const storage = new CloudinaryPhotoStorage(
      { cloudName: 'demo', apiKey: 'k', apiSecret: 's', folder: 'secondtech/annonces' },
      Date.now,
      http,
    );
    const ids = Array.from({ length: 101 }, (_, i) => `secondtech/annonces/${USER}/p${i}`);
    await storage.remove([...ids, 'autre/dossier/x', 'secondtech/annonces/../x']);
    expect(calls).toHaveLength(2);
    const first = new URL(calls[0].url);
    expect(first.pathname).toBe('/v1_1/demo/resources/image/upload');
    expect(first.searchParams.getAll('public_ids[]')).toHaveLength(100);
    expect(first.searchParams.get('invalidate')).toBe('true');
    expect(new URL(calls[1].url).searchParams.getAll('public_ids[]')).toEqual([ids[100]]);
    expect(calls[0].init).toMatchObject({ method: 'DELETE', headers: { Authorization: `Basic ${btoa('k:s')}` } });
  });

  it('Cloudinary : une erreur est remontée ; rien à supprimer → aucun appel', async () => {
    const http = jest.fn(async () => new Response('{}', { status: 401 })) as unknown as typeof fetch;
    const storage = new CloudinaryPhotoStorage(
      { cloudName: 'demo', apiKey: 'k', apiSecret: 's', folder: 'secondtech/annonces' },
      Date.now,
      http,
    );
    await expect(storage.remove([`secondtech/annonces/${USER}/p`])).rejects.toThrow('HTTP 401');
    await storage.remove([]);
    expect(http).toHaveBeenCalledTimes(1);
  });
});
