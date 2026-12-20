import { BadRequestException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Role, UserStatut } from '../../common/enums';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { ALREADY_VERIFIED_MESSAGE, AuthService, RESEND_MESSAGE } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { OtpService } from './otp.service';

const dto = (over: Partial<RegisterDto> = {}): RegisterDto => ({
  prenom: 'Moussa',
  nom: 'Diop',
  telephone: '+221 77 123 45 67',
  password: 'motdepasse',
  ville: 'Dakar',
  ...over,
});

const pending = {
  id: 'u1',
  prenom: 'Moussa',
  nom: 'Diop',
  ville: 'Dakar',
  role: Role.VENDEUR,
  statut: UserStatut.EN_ATTENTE_OTP,
} as User;

describe('AuthService', () => {
  let users: { findByPhone: jest.Mock; save: jest.Mock; updateStatut: jest.Mock };
  let otp: { send: jest.Mock; verify: jest.Mock };
  let jwt: JwtService;
  let service: AuthService;

  beforeEach(() => {
    users = { findByPhone: jest.fn().mockResolvedValue(null), save: jest.fn(async (u) => u), updateStatut: jest.fn() };
    otp = { send: jest.fn().mockResolvedValue(undefined), verify: jest.fn().mockResolvedValue(undefined) };
    jwt = new JwtService({ secret: 'test', signOptions: { expiresIn: '24h' } });
    service = new AuthService(users as unknown as UsersService, otp as unknown as OtpService, jwt);
  });

  describe('register (US-01)', () => {
    it('crée un compte EN_ATTENTE_OTP avec un numéro normalisé et un mot de passe haché', async () => {
      const res = await service.register(dto());
      const saved = users.save.mock.calls[0][0] as Partial<User>;
      expect(saved.telephone).toBe('771234567');
      expect(saved.statut).toBe(UserStatut.EN_ATTENTE_OTP);
      expect(saved.passwordHash).toMatch(/^\$2b\$12\$/);
      expect(await bcrypt.compare('motdepasse', saved.passwordHash!)).toBe(true);
      expect(saved.email).toBeNull();
      expect(res.telephoneMasque).toBe('+221 77 ••• •• 67');
    });

    it('envoie le code après la création', async () => {
      await service.register(dto());
      expect(otp.send).toHaveBeenCalledWith('771234567');
    });

    it('enregistre l’email en minuscules', async () => {
      await service.register(dto({ email: 'Moussa@Exemple.SN' }));
      expect(users.save.mock.calls[0][0].email).toBe('moussa@exemple.sn');
    });

    it.each([UserStatut.ACTIF, UserStatut.SUSPENDU])('refuse un numéro lié à un compte %s (409)', async (statut) => {
      users.findByPhone.mockResolvedValue({ ...pending, statut });
      await expect(service.register(dto())).rejects.toBeInstanceOf(ConflictException);
      expect(users.save).not.toHaveBeenCalled();
      expect(otp.send).not.toHaveBeenCalled();
    });

    it('met à jour un compte jamais vérifié et renvoie un code', async () => {
      users.findByPhone.mockResolvedValue(pending);
      await service.register(dto({ prenom: 'Awa' }));
      expect(users.save.mock.calls[0][0]).toMatchObject({ id: 'u1', prenom: 'Awa' });
      expect(otp.send).toHaveBeenCalledTimes(1);
    });
  });

  describe('verifyOtp (US-02)', () => {
    it('active le compte et renvoie un JWT 24 h', async () => {
      users.findByPhone.mockResolvedValue(pending);
      const res = await service.verifyOtp({ telephone: '77 123 45 67', code: '123456' });
      expect(otp.verify).toHaveBeenCalledWith('771234567', '123456');
      expect(users.updateStatut).toHaveBeenCalledWith('u1', UserStatut.ACTIF);
      const payload = jwt.verify(res.accessToken);
      expect(payload).toMatchObject({ sub: 'u1', role: Role.VENDEUR });
      expect(payload.exp - payload.iat).toBe(24 * 3600);
      expect(res.user).toEqual({ id: 'u1', prenom: 'Moussa', nom: 'Diop', ville: 'Dakar', role: Role.VENDEUR });
    });

    it('n’active pas le compte si le code est refusé', async () => {
      users.findByPhone.mockResolvedValue(pending);
      otp.verify.mockRejectedValue(new BadRequestException('Code incorrect'));
      await expect(service.verifyOtp({ telephone: '771234567', code: '000000' })).rejects.toThrow('Code incorrect');
      expect(users.updateStatut).not.toHaveBeenCalled();
    });

    it('répond comme un code expiré pour un numéro inconnu', async () => {
      await expect(service.verifyOtp({ telephone: '771234567', code: '123456' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(otp.verify).not.toHaveBeenCalled();
    });

    it('refuse un numéro déjà vérifié (409)', async () => {
      users.findByPhone.mockResolvedValue({ ...pending, statut: UserStatut.ACTIF });
      await expect(service.verifyOtp({ telephone: '771234567', code: '123456' })).rejects.toThrow(
        ALREADY_VERIFIED_MESSAGE,
      );
    });
  });

  describe('resendOtp (US-02)', () => {
    it('renvoie un code avec le délai de 45 s pour un compte en attente', async () => {
      users.findByPhone.mockResolvedValue(pending);
      const res = await service.resendOtp('77 123 45 67');
      expect(otp.send).toHaveBeenCalledWith('771234567', true);
      expect(res).toEqual({ message: RESEND_MESSAGE, telephoneMasque: '+221 77 ••• •• 67' });
    });

    it.each([null, { ...pending, statut: UserStatut.ACTIF }])(
      'n’envoie rien et répond pareil sinon (%#)',
      async (u) => {
        users.findByPhone.mockResolvedValue(u);
        const res = await service.resendOtp('771234567');
        expect(otp.send).not.toHaveBeenCalled();
        expect(res.message).toBe(RESEND_MESSAGE);
      },
    );
  });
});
