import { BadRequestException } from '@nestjs/common';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { buildValidationPipe } from './validation.pipe';

class Body {
  @IsString({ message: 'Le nom est obligatoire' })
  @IsNotEmpty({ message: 'Le nom est obligatoire' })
  @MaxLength(5, { message: 'Trop long' })
  nom!: string;

  @MinLength(3, { message: 'Trop court' })
  code!: string;
}

const run = async (value: object) => {
  try {
    await buildValidationPipe().transform(value, { type: 'body', metatype: Body });
    return null;
  } catch (e) {
    return (e as BadRequestException).getResponse() as { message: string; errors: Record<string, string> };
  }
};

describe('buildValidationPipe', () => {
  it('laisse passer un corps valide', async () => {
    expect(await run({ nom: 'Awa', code: 'abc' })).toBeNull();
  });

  it('renvoie un message par champ, en privilégiant « obligatoire »', async () => {
    const res = await run({ code: 'a' });
    expect(res).toEqual({
      statusCode: 400,
      message: 'Certains champs sont invalides',
      errors: { nom: 'Le nom est obligatoire', code: 'Trop court' },
    });
  });

  it('signale les champs inconnus en français', async () => {
    const res = await run({ nom: 'Awa', code: 'abc', role: 'ADMIN' });
    expect(res?.errors).toEqual({ role: 'Champ non autorisé' });
  });
});
