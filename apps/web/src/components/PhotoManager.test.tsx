import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { DraftPhoto } from '../lib/draft';
import { acceptFiles, PHOTO_MAX_BYTES, PhotoManager } from './PhotoManager';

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
      <p data-testid="noms">{photos.map((p) => p.name).join(',')}</p>
    </>
  );
}

describe('acceptFiles', () => {
  it('refuse les formats, les fichiers lourds et au-delà de 6 photos', () => {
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
});

describe('<PhotoManager />', () => {
  it('ajoute des photos, en fait une principale et les supprime', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<Harness />);
    await user.upload(screen.getByLabelText('Choisir des photos'), [
      file('a.jpg'),
      file('b.jpg'),
      file('x.pdf', 'application/pdf'),
    ]);
    expect(screen.getByTestId('noms')).toHaveTextContent('a.jpg,b.jpg');
    expect(screen.getByRole('alert')).toHaveTextContent('« x.pdf » : format non accepté');
    expect(screen.getByText(/2\/6 photos/)).toBeInTheDocument();
    expect(screen.getByText('Principale')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mettre la photo 2 en principale' }));
    expect(screen.getByTestId('noms')).toHaveTextContent('b.jpg,a.jpg');
    await user.click(screen.getByRole('button', { name: 'Supprimer la photo 1' }));
    expect(screen.getByTestId('noms')).toHaveTextContent(/^a\.jpg$/);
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
});
