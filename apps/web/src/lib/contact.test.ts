import { ouvrir } from './contact';

it('ouvre le lien dans la page (WhatsApp ou clavier d’appel)', () => {
  const loc = window.location;
  Object.defineProperty(window, 'location', { value: { href: '' }, configurable: true });
  ouvrir('tel:+221771112233');
  expect(window.location.href).toBe('tel:+221771112233');
  Object.defineProperty(window, 'location', { value: loc, configurable: true });
});
