import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EMPTY_FILTERS } from '../lib/filters';
import { respond } from '../test-utils';
import { FiltersSheet } from './FiltersSheet';

const CATS = [
  { id: 'c1', nom: 'Ordinateurs portables', slug: 'ordinateurs-portables', icone: 'laptop', ordre: 1 },
  { id: 'c2', nom: 'Téléphones et tablettes', slug: 'telephones-et-tablettes', icone: 'smartphone', ordre: 2 },
];

let calls: string[];
beforeEach(() => {
  calls = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) => {
    calls.push(String(u));
    return respond(200, {
      items: [],
      page: 1,
      limit: 1,
      total: String(u).includes('ville=Dakar') ? 3 : 12,
      hasMore: false,
    });
  });
});
afterEach(() => vi.restoreAllMocks());

const setup = (initial = { ...EMPTY_FILTERS, q: 'iphone' }) => {
  const onApply = vi.fn();
  const onClose = vi.fn();
  const trigger = document.createElement('button');
  document.body.appendChild(trigger);
  trigger.focus();
  const view = render(<FiltersSheet initial={initial} categories={CATS} onApply={onApply} onClose={onClose} />);
  return { onApply, onClose, trigger, view };
};

describe('<FiltersSheet />', () => {
  it('les 4 filtres, le nombre de résultats en direct, puis « Voir les résultats »', async () => {
    const user = userEvent.setup();
    const { onApply } = setup();
    expect(screen.getByRole('dialog', { name: 'Filtres' })).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByLabelText('Catégorie')).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
    expect(await screen.findByRole('button', { name: 'Voir les 12 résultats' })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Catégorie'), 'telephones-et-tablettes');
    await user.click(screen.getByRole('radio', { name: 'Occasion' }));
    expect(screen.getByRole('radio', { name: 'Occasion' })).toHaveAttribute('aria-checked', 'true');
    await user.type(screen.getByLabelText('Prix minimum'), '50000');
    expect(screen.getByLabelText('Prix minimum')).toHaveValue('50 000');
    await user.type(screen.getByLabelText('Prix maximum'), '150 000 F');
    await user.selectOptions(screen.getByLabelText('Ville ou région'), 'Dakar');
    expect(await screen.findByRole('button', { name: 'Voir les 3 résultats' })).toBeInTheDocument();
    await waitFor(() =>
      expect(calls.at(-1)).toMatch(
        /limit=1&categorie=telephones-et-tablettes&etat=occasion&prixMin=50000&prixMax=150000&ville=Dakar&q=iphone$/,
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Voir les 3 résultats' }));
    expect(onApply).toHaveBeenCalledWith({
      categorie: 'telephones-et-tablettes',
      etat: 'occasion',
      prixMin: '50000',
      prixMax: '150000',
      ville: 'Dakar',
      q: 'iphone',
      sort: 'recent',
    });
  });

  it('fourchette inversée : message, bouton bloqué ; « Réinitialiser » vide tout sauf le mot-clé', async () => {
    const user = userEvent.setup();
    const { onApply } = setup({ ...EMPTY_FILTERS, q: 'iphone', ville: 'Thiès', prixMin: '150000', sort: 'prix_asc' });
    await user.type(screen.getByLabelText('Prix maximum'), '50000');
    expect(screen.getByRole('alert')).toHaveTextContent('Le prix maximum doit être supérieur ou égal au prix minimum');
    expect(screen.getByRole('button', { name: 'Voir les résultats' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Réinitialiser' }));
    expect(screen.getByLabelText('Ville ou région')).toHaveValue('');
    expect(screen.getByLabelText('Prix minimum')).toHaveValue('');
    expect(screen.getByRole('radio', { name: 'Tous' })).toHaveAttribute('aria-checked', 'true');
    await user.click(await screen.findByRole('button', { name: 'Voir les 12 résultats' }));
    expect(onApply).toHaveBeenCalledWith({ ...EMPTY_FILTERS, q: 'iphone', sort: 'prix_asc' }); // « Réinitialiser » garde le mot-clé et le tri
  });

  it('se ferme avec Échap, la croix ou un appui à côté ; le focus reste dans le panneau et revient ensuite', async () => {
    const user = userEvent.setup();
    const { onClose, trigger, view } = setup();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Fermer les filtres' }));
    await user.click(document.querySelector('.sheet-backdrop')!);
    expect(onClose).toHaveBeenCalledTimes(3);
    await user.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(3);

    // Tab depuis le dernier élément revient au premier, et inversement.
    screen.getByRole('button', { name: /Voir les/ }).focus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Fermer les filtres' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: /Voir les/ })).toHaveFocus();

    view.unmount();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('compteur indisponible (réseau) : libellé simple', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    setup();
    await new Promise((r) => setTimeout(r, 450));
    expect(screen.getByRole('button', { name: 'Voir les résultats' })).toBeEnabled();
  });
});
