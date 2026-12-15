import { ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UserStatut } from '../../common/enums';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { OtpSender } from './otp-sender';

const dto = (over: Partial<RegisterDto> = {}): RegisterDto => ({
  prenom: 'Moussa',
  nom: 'Diop',
  telephone: '+221 77 123 45 67',
  password: 'motdepasse',
  ville: 'Dakar',
  ...over,
});

describe('AuthService.register', () => {
  let users: { findByPhone: jest.Mock; save: jest.Mock };
  let otp: { send: jest.Mock };
  let service: AuthService;

  beforeEach(() => {
    users = { findByPhone: jest.fn().mockResolvedValue(null), save: jest.fn(async (u) => u) };
    otp = { send: jest.fn().mockResolvedValue(undefined) };
    service = new AuthService(users as unknown as UsersService, otp as unknown as OtpSender);
  });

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

  it('déclenche l’envoi du code après la création', async () => {
    await service.register(dto());
    expect(otp.send).toHaveBeenCalledWith('771234567');
  });

  it('enregistre l’email en minuscules quand il est fourni', async () => {
    await service.register(dto({ email: 'Moussa@Exemple.SN' }));
    expect(users.save.mock.calls[0][0].email).toBe('moussa@exemple.sn');
  });

  it.each([UserStatut.ACTIF, UserStatut.SUSPENDU])('refuse un numéro déjà lié à un compte %s (409)', async (statut) => {
    users.findByPhone.mockResolvedValue({ id: 'u1', statut } as User);
    await expect(service.register(dto())).rejects.toBeInstanceOf(ConflictException);
    expect(users.save).not.toHaveBeenCalled();
    expect(otp.send).not.toHaveBeenCalled();
  });

  it('met à jour un compte jamais vérifié et renvoie un code', async () => {
    users.findByPhone.mockResolvedValue({ id: 'u1', statut: UserStatut.EN_ATTENTE_OTP } as User);
    await service.register(dto({ prenom: 'Awa' }));
    expect(users.save.mock.calls[0][0]).toMatchObject({ id: 'u1', prenom: 'Awa' });
    expect(otp.send).toHaveBeenCalledTimes(1);
  });
});
