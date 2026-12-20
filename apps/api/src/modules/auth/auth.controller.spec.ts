import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  it('délègue chaque route au service', async () => {
    const auth = {
      register: jest.fn().mockResolvedValue('r'),
      verifyOtp: jest.fn().mockResolvedValue('v'),
      resendOtp: jest.fn().mockResolvedValue('s'),
    };
    const c = new AuthController(auth as unknown as AuthService);
    const reg = { prenom: 'A', nom: 'B', telephone: '771234567', password: 'motdepasse', ville: 'Dakar' };
    await expect(c.register(reg)).resolves.toBe('r');
    await expect(c.verifyOtp({ telephone: '771234567', code: '123456' })).resolves.toBe('v');
    await expect(c.resendOtp({ telephone: '771234567' })).resolves.toBe('s');
    expect(auth.resendOtp).toHaveBeenCalledWith('771234567');
  });
});
