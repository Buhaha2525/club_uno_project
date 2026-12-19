import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectImageType, LocalPhotoStorage } from './photo-storage';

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
    await expect(storage.exists(p.publicId)).resolves.toBe(true);
    expect(storage.urlOf(p.publicId)).toBe(p.url);
  });

  it('refuse un fichier qui n’est pas une image', async () => {
    await expect(
      storage.save(USER, { buffer: Buffer.from('nope'), size: 4, mimetype: 'image/jpeg' }),
    ).rejects.toThrow();
  });

  it('ne sort jamais du dossier (identifiants mal formés)', async () => {
    await expect(storage.exists('../../etc/passwd')).resolves.toBe(false);
    await expect(storage.exists(`annonces/${USER}/00000000-0000-4000-8000-000000000000.jpg`)).resolves.toBe(false);
  });
});
