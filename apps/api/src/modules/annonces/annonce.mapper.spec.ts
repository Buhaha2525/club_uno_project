import { thumb, THUMB_TRANSFORMATION } from './annonce.mapper';

describe('thumb', () => {
  const cloud =
    'https://res.cloudinary.com/secondtech/image/upload/f_auto,q_auto/v1766000123/secondtech/annonces/u1/abc';

  it('recadre la photo Cloudinary en 4:3, 480 px, sur le sujet', () => {
    expect(thumb(cloud)).toBe(
      `https://res.cloudinary.com/secondtech/image/upload/${THUMB_TRANSFORMATION}/f_auto,q_auto/v1766000123/secondtech/annonces/u1/abc`,
    );
    expect(THUMB_TRANSFORMATION).toBe('c_fill,g_auto,ar_4:3,w_480');
  });

  it('ne l’applique pas deux fois, laisse les photos locales et l’absence de photo', () => {
    expect(thumb(thumb(cloud))).toBe(thumb(cloud));
    expect(thumb('http://localhost:3000/uploads/annonces/u/p.webp')).toBe(
      'http://localhost:3000/uploads/annonces/u/p.webp',
    );
    expect(thumb('https://exemple.sn/res.cloudinary.com/image/upload/x')).toBe(
      'https://exemple.sn/res.cloudinary.com/image/upload/x',
    );
    expect(thumb(null)).toBeNull();
  });
});
