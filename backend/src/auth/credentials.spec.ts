import { newRecoveryCode, normalizeEmail, plainRecoveryCode } from './credentials';

describe('credenciales', () => {
  it('el correo no distingue mayúsculas', () => {
    expect(normalizeEmail(' Ana@Example.COM ')).toBe('ana@example.com');
  });

  it('el código sale en grupos, sin letras que se confundan, y no se repite', () => {
    const codes = Array.from({ length: 200 }, newRecoveryCode);
    for (const code of codes) expect(code).toMatch(/^([A-HJKMNP-Z2-9]{4}-){3}[A-HJKMNP-Z2-9]{4}$/);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('vale escrito sin guiones o en minúsculas', () => {
    expect(plainRecoveryCode('k7qd m2xr-9htbw4ne')).toBe(plainRecoveryCode('K7QD-M2XR-9HTB-W4NE'));
  });
});
