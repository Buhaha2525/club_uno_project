import { BadRequestException, ConflictException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Role, UserStatut } from '../../common/enums';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { ALREADY_VERIFIED_MESSAGE, AuthService, BAD_CREDENTIALS_MESSAGE, RESEND_MESSAGE } from './auth.service';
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
  let users: {
    findByPhone: jest.Mock;
    findByPhoneWithPassword: jest.Mock;
    findById: jest.Mock;
    save: jest.Mock;
    updateStatut: jest.Mock;
  };
  let otp: { send: jest.Mock; verify: jest.Mock };
  let jwt: JwtService;
  let service: AuthService;

  beforeEach(() => {
    users = {
      findByPhone: jest.fn().mockResolvedValue(null),
      findByPhoneWithPassword: jest.fn().mockResolvedValue(null),
      findById: jest.fn().mockResolvedValue(null),
      save: jest.fn(async (u) => u),
      updateStatut: jest.fn(),
    };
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

  describe('login (US-03)', () => {
    let hash: string;
    beforeAll(async () => (hash = await bcrypt.hash('motdepasse', 4)));
    const withPwd = (over: Partial<User> = {}) =>
      ({ ...pending, statut: UserStatut.ACTIF, passwordHash: hash, ...over }) as User;
    const login = (password = 'motdepasse') => service.login({ telephone: '+221 77 123 45 67', password });
    const errorOf = (p: Promise<unknown>) =>
      p.then(
        () => null,
        (e: HttpException) => ({ status: e.getStatus(), body: e.getResponse() }),
      );

    it('ouvre une session de 24 h pour un compte actif', async () => {
      users.findByPhoneWithPassword.mockResolvedValue(withPwd());
      const res = await login();
      expect(users.findByPhoneWithPassword).toHaveBeenCalledWith('771234567');
      const p = jwt.verify(res.accessToken);
      expect(p.exp - p.iat).toBe(86_400);
      expect(res.user).toEqual({ id: 'u1', prenom: 'Moussa', nom: 'Diop', ville: 'Dakar', role: Role.VENDEUR });
    });

    it('renvoie le même 401 pour un mauvais mot de passe et un numéro inconnu', async () => {
      users.findByPhoneWithPassword.mockResolvedValue(withPwd());
      const wrong = await errorOf(login('mauvais'));
      users.findByPhoneWithPassword.mockResolvedValue(null);
      const unknown = await errorOf(login());
      expect(wrong).toEqual({ status: 401, body: { code: 'BAD_CREDENTIALS', message: BAD_CREDENTIALS_MESSAGE } });
      expect(unknown).toEqual(wrong);
    });

    it('ne révèle pas qu’un compte est suspendu si le mot de passe est faux', async () => {
      users.findByPhoneWithPassword.mockResolvedValue(withPwd({ statut: UserStatut.SUSPENDU }));
      expect((await errorOf(login('mauvais')))?.status).toBe(401);
    });

    it('refuse un compte suspendu (403)', async () => {
      users.findByPhoneWithPassword.mockResolvedValue(withPwd({ statut: UserStatut.SUSPENDU }));
      expect(await errorOf(login())).toEqual({
        status: 403,
        body: { code: 'ACCOUNT_SUSPENDED', message: 'Compte suspendu. Contactez le support.' },
      });
    });

    it('renvoie un code et OTP_REQUIRED pour un compte jamais vérifié', async () => {
      users.findByPhoneWithPassword.mockResolvedValue(withPwd({ statut: UserStatut.EN_ATTENTE_OTP }));
      const err = await errorOf(login());
      expect(otp.send).toHaveBeenCalledWith('771234567', true);
      expect(err).toMatchObject({
        status: 403,
        body: { code: 'OTP_REQUIRED', telephone: '771234567', telephoneMasque: '+221 77 ••• •• 67' },
      });
    });

    it('garde OTP_REQUIRED si un code vient déjà d’être envoyé (429 ignoré)', async () => {
      users.findByPhoneWithPassword.mockResolvedValue(withPwd({ statut: UserStatut.EN_ATTENTE_OTP }));
      otp.send.mockRejectedValue(new HttpException('Patientez', 429));
      expect((await errorOf(login()))?.body).toMatchObject({ code: 'OTP_REQUIRED' });
    });

    it('signale une panne d’envoi du SMS (503)', async () => {
      users.findByPhoneWithPassword.mockResolvedValue(withPwd({ statut: UserStatut.EN_ATTENTE_OTP }));
      otp.send.mockRejectedValue(new ServiceUnavailableException('SMS'));
      expect((await errorOf(login()))?.status).toBe(503);
    });
  });

  describe('me (US-03)', () => {
    it('renvoie le profil avec le numéro masqué', async () => {
      users.findById.mockResolvedValue({
        ...pending,
        telephone: '771234567',
        email: null,
        createdAt: new Date('2026-12-01'),
      });
      expect(await service.me('u1')).toEqual({
        id: 'u1',
        prenom: 'Moussa',
        nom: 'Diop',
        ville: 'Dakar',
        email: null,
        role: Role.VENDEUR,
        telephoneMasque: '+221 77 ••• •• 67',
        membreDepuis: new Date('2026-12-01'),
      });
    });

    it('404 si le compte a disparu', async () => {
      await expect(service.me('x')).rejects.toThrow();
    });
  });
});
