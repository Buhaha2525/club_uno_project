import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { PhotoTooLargeFilter, UploadsController } from './uploads.controller';

const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex');

describe('UploadsController', () => {
  const storage = {
    save: jest.fn().mockResolvedValue({ url: 'u', publicId: 'p' }),
    exists: jest.fn(),
    urlOf: jest.fn(),
  };
  const c = new UploadsController(storage);
  const user = { id: 'u1' } as never;

  it('enregistre une image valide', async () => {
    await expect(c.upload(user, { buffer: JPEG, size: JPEG.length, mimetype: 'image/jpeg' })).resolves.toEqual({
      url: 'u',
      publicId: 'p',
    });
  });

  it('refuse l’absence de fichier, un mauvais format et un fichier trop lourd', async () => {
    await expect(c.upload(user)).rejects.toBeInstanceOf(BadRequestException);
    await expect(c.upload(user, { buffer: Buffer.from('x'), size: 1, mimetype: 'image/jpeg' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      c.upload(user, { buffer: JPEG, size: 6 * 1024 * 1024, mimetype: 'image/jpeg' }),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it('traduit l’erreur de taille de multer', () => {
    const json = jest.fn();
    const res = { status: jest.fn(() => ({ json })) };
    new PhotoTooLargeFilter().catch(new PayloadTooLargeException(), {
      switchToHttp: () => ({ getResponse: () => res }),
    } as never);
    expect(res.status).toHaveBeenCalledWith(413);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ message: 'Photo trop lourde (5 Mo maximum).' }));
  });
});
