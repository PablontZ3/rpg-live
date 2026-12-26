import { isAllowedOrigin } from './cors';

describe('isAllowedOrigin', () => {
  it('acepta la web servida desde el mismo host que la API', () => {
    expect(isAllowedOrigin('http://203.0.113.7:3000', '203.0.113.7:3001')).toBe(true);
    expect(isAllowedOrigin('http://192.168.0.10:3000', '192.168.0.10:3001')).toBe(true);
  });

  it('rechaza otros orígenes', () => {
    expect(isAllowedOrigin('http://otra-web.example', '203.0.113.7:3001')).toBe(false);
    expect(isAllowedOrigin('null', '203.0.113.7:3001')).toBe(false);
    expect(isAllowedOrigin('http://otra-web.example', undefined)).toBe(false);
  });

  it('acepta los orígenes de FRONTEND_URL', () => {
    const configured = 'http://localhost:3000, https://rol.example/';
    expect(isAllowedOrigin('https://rol.example', 'api.example', configured)).toBe(true);
    expect(isAllowedOrigin('https://otra.example', 'api.example', configured)).toBe(false);
    expect(isAllowedOrigin('https://otra.example', 'api.example', '*')).toBe(true);
  });

  it('acepta localhost y las peticiones sin origen', () => {
    expect(isAllowedOrigin('http://localhost:3000', '203.0.113.7:3001')).toBe(true);
    expect(isAllowedOrigin(undefined, '203.0.113.7:3001')).toBe(true);
  });
});
