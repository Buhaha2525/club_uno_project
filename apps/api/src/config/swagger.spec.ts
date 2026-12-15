import { swaggerEnabled } from './swagger';

describe('swaggerEnabled', () => {
  it.each([
    [{}, true],
    [{ NODE_ENV: 'development' }, true],
    [{ NODE_ENV: 'production' }, false],
    [{ NODE_ENV: 'production', SWAGGER_ENABLED: 'true' }, true],
    [{ SWAGGER_ENABLED: 'false' }, false],
  ])('%j → %s', (env, expected) => expect(swaggerEnabled(env as NodeJS.ProcessEnv)).toBe(expected));
});
