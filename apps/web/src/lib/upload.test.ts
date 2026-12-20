import { saveSession } from './session';
import { fakeSession, respond } from '../test-utils';
import { getUploadTicket, UPLOAD_MESSAGES, UploadTicket, uploadPhoto } from './upload';

const CLOUD: UploadTicket = {
  provider: 'cloudinary',
  uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
  fileField: 'file',
  fields: { api_key: 'k', timestamp: '1', folder: 'secondtech/annonces/u1', signature: 'a'.repeat(40) },
  maxBytes: 5,
};
const blob = new Blob(['w'], { type: 'image/webp' });

beforeEach(() => {
  localStorage.clear();
  saveSession(fakeSession());
});
afterEach(() => vi.restoreAllMocks());

describe('upload', () => {
  it('demande la façon d’envoyer à l’API (vendeur connecté)', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, CLOUD));
    await expect(getUploadTicket()).resolves.toEqual(CLOUD);
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toMatch(/\/uploads\/signature$/);
    expect(new Headers(init?.headers).get('Authorization')).toMatch(/^Bearer /);
  });

  it('envoie directement à Cloudinary avec les champs signés, sans notre jeton', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      respond(200, {
        public_id: 'secondtech/annonces/u1/x',
        version: 7,
        signature: 'b'.repeat(40),
        secure_url: 'https://res/x',
      }),
    );
    await expect(uploadPhoto(CLOUD, blob, 'p.webp')).resolves.toEqual({
      publicId: 'secondtech/annonces/u1/x',
      url: 'https://res/x',
      version: 7,
      signature: 'b'.repeat(40),
    });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(CLOUD.uploadUrl);
    expect(init?.headers).toBeUndefined();
    const body = init?.body as FormData;
    expect(body.get('folder')).toBe('secondtech/annonces/u1');
    expect(body.get('signature')).toBe('a'.repeat(40));
    expect((body.get('file') as File).name).toBe('p.webp');
  });

  it('coupure réseau (statut 0) et refus de Cloudinary (502, à retenter)', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('offline'));
    await expect(uploadPhoto(CLOUD, blob, 'p.webp')).rejects.toMatchObject({
      status: 0,
      message: UPLOAD_MESSAGES.network,
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(400, { error: { message: 'Stale request' } }));
    await expect(uploadPhoto(CLOUD, blob, 'p.webp')).rejects.toMatchObject({
      status: 502,
      message: UPLOAD_MESSAGES.refused,
    });
  });

  it('en local : passe par l’API', async () => {
    const f = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(respond(201, { publicId: 'annonces/u/p.webp', url: 'u' }));
    const local: UploadTicket = { provider: 'local', uploadUrl: 'x', fileField: 'photo', fields: {}, maxBytes: 5 };
    await expect(uploadPhoto(local, blob, 'p.webp')).resolves.toEqual({ publicId: 'annonces/u/p.webp', url: 'u' });
    expect(String(f.mock.calls[0][0])).toMatch(/\/uploads\/photos$/);
    expect(((f.mock.calls[0][1]?.body as FormData).get('photo') as File).name).toBe('p.webp');
  });
});
