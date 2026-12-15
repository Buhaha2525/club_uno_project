import { validateSync } from 'class-validator';
import { IsSenegalPhone, SENEGAL_PHONE_MESSAGE } from './is-senegal-phone.validator';

class Sample {
  @IsSenegalPhone()
  telephone!: unknown;
}

const errorsFor = (telephone: unknown) => {
  const s = new Sample();
  s.telephone = telephone;
  return validateSync(s);
};

describe('@IsSenegalPhone', () => {
  it.each(['77 123 45 67', '+221 78 123 45 67', '00221701234567'])('valide %s', (tel) => {
    expect(errorsFor(tel)).toHaveLength(0);
  });

  it.each(['79 123 45 67', '+33 6 12 34 56 78', '12345', 42, null])('rejette %s avec le message en français', (tel) => {
    const errors = errorsFor(tel);
    expect(errors).toHaveLength(1);
    expect(errors[0].constraints).toEqual({ isSenegalPhone: SENEGAL_PHONE_MESSAGE });
  });
});
