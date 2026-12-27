import { firstValueFrom, defer } from 'rxjs';
import { IdempotencyInterceptor } from './idempotency.interceptor';

function send(interceptor: IdempotencyInterceptor, action: () => Promise<unknown>, { key = 'k', user = 'ana', method = 'POST' } = {}) {
  const setHeader = jest.fn();
  const context = {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => ({ method, originalUrl: '/api/shop/buy', headers: { 'idempotency-key': key }, user: { sub: user } }),
      getResponse: () => ({ setHeader }),
    }),
  };
  return { answer: firstValueFrom(interceptor.intercept(context as any, { handle: () => defer(action) })), setHeader };
}

describe('IdempotencyInterceptor', () => {
  it('la misma petición repetida se hace una vez y recibe la misma respuesta', async () => {
    const interceptor = new IdempotencyInterceptor();
    const buy = jest.fn().mockResolvedValue('comprado');
    const first = send(interceptor, buy);
    const atOnce = send(interceptor, buy);
    await expect(Promise.all([first.answer, atOnce.answer])).resolves.toEqual(['comprado', 'comprado']);
    const later = send(interceptor, buy);
    await expect(later.answer).resolves.toBe('comprado');
    expect(buy).toHaveBeenCalledTimes(1);
    expect(first.setHeader).not.toHaveBeenCalled();
    expect(later.setHeader).toHaveBeenCalledWith('Idempotent-Replay', 'true');
  });

  it('otra clave, otra persona o ninguna clave son peticiones distintas', async () => {
    const interceptor = new IdempotencyInterceptor();
    const buy = jest.fn().mockResolvedValue('comprado');
    await send(interceptor, buy).answer;
    await send(interceptor, buy, { key: 'otra' }).answer;
    await send(interceptor, buy, { user: 'beto' }).answer;
    await send(interceptor, buy, { key: '' }).answer;
    await send(interceptor, buy, { key: '' }).answer;
    expect(buy).toHaveBeenCalledTimes(5);
  });

  it('lo que falló se puede intentar de nuevo', async () => {
    const interceptor = new IdempotencyInterceptor();
    const buy = jest.fn().mockRejectedValueOnce(new Error('sin oro')).mockResolvedValue('comprado');
    await expect(send(interceptor, buy).answer).rejects.toThrow('sin oro');
    await expect(send(interceptor, buy).answer).resolves.toBe('comprado');
  });
});
