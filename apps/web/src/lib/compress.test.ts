import { compressPhoto, fitWithin, renameFor, UnreadableImageError } from './compress';

describe('fitWithin', () => {
  it('ramène le plus grand côté à 1600 px sans déformer ni agrandir', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10000, 1)).toEqual({ width: 1600, height: 1 });
  });
});

describe('renameFor', () => {
  it('donne l’extension du format produit', () => {
    expect(renameFor('IMG_2041.JPG', 'image/webp')).toBe('IMG_2041.webp');
    expect(renameFor('photo.png', 'image/jpeg')).toBe('photo.jpg');
    expect(renameFor('.jpg', 'image/png')).toBe('photo.png');
  });
});

describe('compressPhoto', () => {
  const big = (size: number, type = 'image/jpeg') => {
    const b = new Blob(['x'], { type });
    Object.defineProperty(b, 'size', { value: size });
    return b;
  };
  let encoded: Array<{ type: string; quality: number }>;
  let drawn: number[][];

  function stubCanvas(produce: (type: string) => Blob | null) {
    encoded = [];
    drawn = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: (_b: unknown, ...a: number[]) => drawn.push(a),
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb, type = '', quality = 0) {
      encoded.push({ type, quality });
      cb(produce(type));
    });
  }
  const bitmap = (width: number, height: number) => ({ width, height, close: vi.fn() });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sans support du navigateur, garde l’original', async () => {
    const f = big(100);
    expect((await compressPhoto(f)).blob).toBe(f);
  });

  it('photo de 8 Mo en 4000×3000 → WEBP 1600×1200 qualité 0,8', async () => {
    const bm = bitmap(4000, 3000);
    const create = vi.fn().mockResolvedValue(bm);
    vi.stubGlobal('createImageBitmap', create);
    stubCanvas((t) => big(380_000, t));
    const r = await compressPhoto(big(8 * 1024 * 1024));
    expect(create).toHaveBeenCalledWith(expect.any(Blob), { imageOrientation: 'from-image' });
    expect(encoded).toEqual([{ type: 'image/webp', quality: 0.8 }]);
    expect(drawn).toEqual([[0, 0, 1600, 1200]]);
    expect(r).toMatchObject({ type: 'image/webp', width: 1600, height: 1200 });
    expect(r.blob.size).toBeLessThan(600 * 1024);
    expect(bm.close).toHaveBeenCalled();
  });

  it('photo très détaillée : qualité abaissée jusqu’à passer sous 600 Ko', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap(4000, 3000)));
    stubCanvas((t) => big(encoded.length === 1 ? 640_000 : encoded.length === 2 ? 630_000 : 520_000, t));
    const r = await compressPhoto(big(8 * 1024 * 1024));
    expect(encoded).toEqual([
      { type: 'image/webp', quality: 0.8 },
      { type: 'image/webp', quality: 0.7 },
      { type: 'image/webp', quality: 0.6 },
    ]);
    expect(r.blob.size).toBe(520_000);
  });

  it('sans encodeur WEBP (anciens iPhone) : JPEG 0,8', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap(3000, 2000)));
    stubCanvas((t) => (t === 'image/webp' ? big(900_000, 'image/png') : big(300_000, t)));
    const r = await compressPhoto(big(3_000_000));
    expect(encoded.map((e) => e.type)).toEqual(['image/webp', 'image/jpeg']);
    expect(r.type).toBe('image/jpeg');
  });

  it('petite image déjà légère : l’original est gardé', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap(800, 600)));
    stubCanvas((t) => big(90_000, t));
    const f = big(50_000);
    expect((await compressPhoto(f)).blob).toBe(f);
  });

  it('options refusées : nouvel essai sans ; image illisible : erreur dédiée', async () => {
    const create = vi.fn().mockRejectedValueOnce(new TypeError('options')).mockResolvedValueOnce(bitmap(10, 10));
    vi.stubGlobal('createImageBitmap', create);
    stubCanvas((t) => big(10, t));
    await compressPhoto(big(1000));
    expect(create).toHaveBeenCalledTimes(2);

    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode')));
    await expect(compressPhoto(big(1000))).rejects.toBeInstanceOf(UnreadableImageError);
  });
});
