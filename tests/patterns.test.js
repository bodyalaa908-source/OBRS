// Unit tests for the design patterns (no HTTP, no database writes needed except the Singleton check).
const Database = require('../src/config/Database');
const { EventPublisher } = require('../src/patterns/EventPublisher');
const { PaymentStrategyFactory, CashOnDeliveryStrategy, SandboxCardGatewayStrategy } = require('../src/patterns/PaymentStrategies');
const userRepo = require('../src/models/UserRepository');
const listingRepo = require('../src/models/ListingRepository');

afterAll(() => Database.getInstance().close());

describe('Design patterns', () => {
  test('TC-PAT-01 Singleton: Database.getInstance() always returns the same object', () => {
    expect(Database.getInstance()).toBe(Database.getInstance());
    expect(() => new Database()).toThrow(/getInstance/);
  });
  test('TC-PAT-02 Repository: all repositories share the single Database instance', () => {
    expect(userRepo.db).toBe(listingRepo.db);
    expect(userRepo.db).toBe(Database.getInstance());
  });
  test('TC-PAT-03 Factory returns the right Strategy and rejects unknown methods', () => {
    expect(PaymentStrategyFactory.create('cod')).toBeInstanceOf(CashOnDeliveryStrategy);
    expect(PaymentStrategyFactory.create('card')).toBeInstanceOf(SandboxCardGatewayStrategy);
    expect(() => PaymentStrategyFactory.create('bitcoin')).toThrow(/Unsupported/);
  });
  test('TC-PAT-04 Strategy: COD and card behave differently behind the same interface', () => {
    const cod = PaymentStrategyFactory.create('cod');
    const card = PaymentStrategyFactory.create('card');
    expect(cod.initiate()).toMatchObject({ paymentStatus: 'cod_pending', redirectUrl: null });
    const c = card.initiate();
    expect(c.paymentStatus).toBe('pending');
    expect(c.redirectUrl).toBe(`/sandbox-gateway/${c.gatewayRef}`);
    expect(cod.refund().refunded).toBe(false);
    expect(card.refund().refunded).toBe(true);
  });
  test('TC-PAT-05 gateway HMAC signature: valid accepted, tampered rejected', () => {
    const sig = SandboxCardGatewayStrategy.sign('GW-1', 'success');
    expect(SandboxCardGatewayStrategy.verify('GW-1', 'success', sig)).toBe(true);
    expect(SandboxCardGatewayStrategy.verify('GW-1', 'failure', sig)).toBe(false);
    expect(SandboxCardGatewayStrategy.verify('GW-2', 'success', sig)).toBe(false);
    expect(SandboxCardGatewayStrategy.verify('GW-1', 'success', undefined)).toBe(false);
  });
  test('TC-PAT-06 Observer: every subscriber is notified; a failing subscriber does not stop the others', async () => {
    const pub = new EventPublisher();
    const seen = [];
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    pub.subscribe({ handle: async (e, p) => seen.push(['a', e, p.x]) });
    pub.subscribe({ handle: async () => { throw new Error('boom'); } });
    pub.subscribe({ handle: async (e) => seen.push(['c', e]) });
    await pub.publish('order.placed', { x: 1 });
    expect(seen).toEqual([['a', 'order.placed', 1], ['c', 'order.placed']]);
    spy.mockRestore();
  });
});
