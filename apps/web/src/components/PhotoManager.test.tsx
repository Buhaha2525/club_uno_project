import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { DraftPhoto } from '../lib/draft';
import * as compress from '../lib/compress';
import { acceptFiles, PHOTO_MAX_BYTES, PhotoManager, preparePhotos } from './PhotoManager';

const file = (name: string, type = 'image/jpeg', size = 10) => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

function Harness({ initial = [] as DraftPhoto[], error }: { initial?: DraftPhoto[]; error?: string }) {
  const [photos, setPhotos] = useState(initial);
  return (
    <>
      <PhotoManager photos={photos} onChange={setPhotos} error={error} />
      <p data-testid="noms">{photos.map((p) => `${p.name}${p.principale ? '*' : ''}`).join(',')}</p>
    </>
  );
}

const fourPhotos = () =>
  ['a', 'b', 'c', 'd'].map((id, i) => ({
    id,
    name: `${id}.webp`,
    type: 'image/webp',
    size: 1,
    blob: new Blob(),
    principale: i === 0,
  }));

afterEach(() => vi.restoreAllMocks());

describe('acceptFiles', () => {
  it('sans compression possible : refuse les formats, les fichiers de plus de 5 Mo et au-delà de 6 photos', () => {
    const { accepted, refused } = acceptFiles(
      [
        file('a.jpg'),
        file('photo.heic', 'image/heic'),
        file('b.png', 'image/png', PHOTO_MAX_BYTES + 1),
        file('c.webp', 'image/webp'),
      ],
      4,
    );
    expect(accepted.map((p) => p.name)).toEqual(['a.jpg', 'c.webp']);
    expect(refused).toEqual([
      '« photo.heic » : format non accepté (JPEG, PNG ou WEBP)',
      '« b.png » : fichier trop lourd (5 Mo maximum)',
    ]);
    expect(acceptFiles([file('d.jpg')], 6).refused).toEqual(['« d.jpg » : 6 photos maximum']);
  });

  it('avec compression : une photo de 8 Mo est acceptée (elle sera allégée), pas au-delà de 20 Mo', () => {
    vi.spyOn(compress, 'canCompress').mockReturnValue(true);
    const { accepted, refused } = acceptFiles(
      [file('tecno.jpg', 'image/jpeg', 8 * 1024 * 1024), file('enorme.jpg', 'image/jpeg', 21 * 1024 * 1024)],
      0,
    );
    expect(accepted.map((f) => f.name)).toEqual(['tecno.jpg']);
    expect(refused).toEqual(['« enorme.jpg » : fichier trop lourd (5 Mo maximum)']);
  });
});

describe('preparePhotos', () => {
  it('garde la version compressée, refuse les images illisibles ou encore trop lourdes', async () => {
    const small = new Blob(['webp'], { type: 'image/webp' });
    const heavy = new Blob(['x']);
    Object.defineProperty(heavy, 'size', { value: PHOTO_MAX_BYTES + 1 });
    vi.spyOn(compress, 'compressPhoto').mockImplementation(async (f) => {
      if ((f as File).name === 'casse.jpg') throw new compress.UnreadableImageError('illisible');
      if ((f as File).name === 'lourd.png') return { blob: heavy, type: 'image/png', width: 1, height: 1 };
      return { blob: small, type: 'image/webp', width: 1600, height: 1200 };
    });
    const steps: string[] = [];
    const { prepared, refused } = await preparePhotos(
      [file('IMG_001.JPG'), file('casse.jpg'), file('lourd.png', 'image/png')],
      (fait, total) => steps.push(`${fait}/${total}`),
    );
    expect(steps).toEqual(['1/3', '2/3', '3/3']);
    expect(prepared).toEqual([
      expect.objectContaining({ name: 'IMG_001.webp', type: 'image/webp', size: 4, blob: small }),
    ]);
    expect(refused).toEqual([
      '« casse.jpg » : image illisible, choisissez une autre photo',
      '« lourd.png » : fichier trop lourd (5 Mo maximum)',
    ]);
  });
});

describe('<PhotoManager />', () => {
  it('ajoute des photos : la première ajoutée est la principale ; suppression en un geste', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<Harness />);
    await user.upload(screen.getByLabelText('Choisir des photos'), [
      file('a.jpg'),
      file('b.jpg'),
      file('x.pdf', 'application/pdf'),
    ]);
    expect(await screen.findByText('a.jpg*,b.jpg')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('« x.pdf » : format non accepté');
    expect(screen.getByText(/2\/6 photos/)).toBeInTheDocument();
    expect(screen.getAllByText('★ Principale')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Supprimer la photo 2' }));
    expect(screen.getByTestId('noms')).toHaveTextContent(/^a\.jpg\*$/);
    // une seule photo : rien à réordonner
    expect(screen.queryByRole('button', { name: /Déplacer/ })).not.toBeInTheDocument();
  });

  it('☆ choisit la 3e photo comme principale sans changer l’ordre ; la supprimer rend la 1re principale', async () => {
    const user = userEvent.setup();
    render(<Harness initial={fourPhotos()} />);
    await user.click(screen.getByRole('button', { name: 'Choisir la photo 3 comme photo principale' }));
    expect(screen.getByTestId('noms')).toHaveTextContent('a.webp,b.webp,c.webp*,d.webp');
    expect(screen.getAllByText('★ Principale')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Choisir la photo 3 comme photo principale' })).not.toBeInTheDocument();
    expect(screen.getByText('Photo 3 choisie comme photo principale')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Supprimer la photo 3' }));
    expect(screen.getByTestId('noms')).toHaveTextContent('a.webp*,b.webp,d.webp');
  });

  it('réordonne au clavier (flèches) en gardant le focus sur la photo déplacée', async () => {
    const user = userEvent.setup();
    render(<Harness initial={fourPhotos()} />);
    screen.getByRole('button', { name: /Déplacer la photo 1/ }).focus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(screen.getByTestId('noms')).toHaveTextContent('b.webp,c.webp,a.webp*,d.webp');
    expect(screen.getByRole('button', { name: /Déplacer la photo 3/ })).toHaveFocus();
    expect(screen.getByText('Photo déplacée en position 3 sur 4')).toBeInTheDocument();
    await user.keyboard('{ArrowLeft}{Enter}');
    expect(screen.getByTestId('noms')).toHaveTextContent('b.webp,a.webp*,c.webp,d.webp');
  });

  it('réordonne par glisser-déposer (doigt ou souris)', () => {
    render(<Harness initial={fourPhotos()} />);
    const tiles = screen.getAllByRole('listitem');
    const handle = screen.getByRole('button', { name: /Déplacer la photo 4/ });
    const spy = vi.fn((_x: number, y: number) => tiles[y]);
    Object.defineProperty(document, 'elementFromPoint', { value: spy, configurable: true });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 0, clientY: 3 });
    expect(tiles[3]).toHaveClass('is-dragging');
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 0, clientY: 0 });
    expect(tiles[0]).toHaveClass('is-over');
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(screen.getByTestId('noms')).toHaveTextContent('d.webp,a.webp*,b.webp,c.webp');
    // un glissé annulé ne change rien
    fireEvent.pointerDown(screen.getByRole('button', { name: /Déplacer la photo 1/ }), { pointerId: 2 });
    fireEvent.pointerCancel(screen.getByRole('button', { name: /Déplacer la photo 1/ }), { pointerId: 2 });
    expect(screen.getByTestId('noms')).toHaveTextContent('d.webp,a.webp*,b.webp,c.webp');
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  });

  it('désactive l’ajout à 6 photos et affiche l’erreur reçue', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({
      id: `${i}`,
      name: `${i}.jpg`,
      type: 'image/jpeg',
      size: 1,
      blob: new Blob(),
    }));
    render(<Harness initial={six} error="Ajoutez au moins une photo" />);
    expect(screen.getByRole('button', { name: /6 photos ajoutées/ })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Ajoutez au moins une photo');
  });

  it('pendant la compression : message, ajout bloqué, puis la photo allégée apparaît', async () => {
    let finish: () => void = () => undefined;
    vi.spyOn(compress, 'compressPhoto').mockImplementation(
      (f) =>
        new Promise((resolve) => {
          finish = () =>
            resolve({ blob: new Blob(['w'], { type: 'image/webp' }), type: 'image/webp', width: 1, height: 1 });
          void f;
        }),
    );
    const busy: boolean[] = [];
    const user = userEvent.setup();
    function Busy() {
      const [photos, setPhotos] = useState<DraftPhoto[]>([]);
      return (
        <>
          <PhotoManager photos={photos} onChange={setPhotos} onBusyChange={(b) => busy.push(b)} />
          <p data-testid="noms">{photos.map((p) => p.name).join(',')}</p>
        </>
      );
    }
    render(<Busy />);
    await user.upload(screen.getByLabelText('Choisir des photos'), [file('photo.jpg')]);
    expect(await screen.findByRole('status')).toHaveTextContent('Préparation des photos 1/1');
    expect(screen.getByRole('button', { name: /Prendre une photo/ })).toBeDisabled();
    finish();
    expect(await screen.findByText('photo.webp')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(busy).toEqual([true, false]);
  });
});
