const app = require('../src/app');
const h = require('./helpers');
const { SandboxCardGatewayStrategy } = require('../src/patterns/PaymentStrategies');

let ids; let buyer; let b1; let b2; let own;
const addr = { addressId: 'new', recipient: 'Buyer One', phone: '01033333333', street: '12 Nile Street', city: 'Cairo', governorate: 'Cairo' };
const stock = async (id) => (await h.db().query('SELECT quantity, status FROM listings WHERE id=?', [id]))[0];
const cartRows = async () => h.db().query('SELECT * FROM cart_items WHERE user_id=?', [ids.buyer]);
const orders = async () => h.db().query('SELECT o.*, p.status AS pay FROM orders o JOIN payments p ON p.order_id=o.id ORDER BY o.id');

beforeAll(async () => {
  ids = await h.resetDatabase();
  b1 = await h.addListing(ids.seller1, ids.catCS, { title: 'Seller1 Book A', price: 100, quantity: 5 });
  b2 = await h.addListing(ids.seller2, ids.catCS, { title: 'Seller2 Book B', price: 200, quantity: 2 });
  own = await h.addListing(ids.buyer, ids.catCS, { title: 'Buyer Own Book', price: 50, quantity: 1 });
  buyer = await h.loggedIn(app, 'b1@t.test');
});
afterAll(h.close);

describe('Module 4 - Shopping Cart and Checkout', () => {
  test('TC-CART-01 guest cannot use the cart or checkout (BR-1)', async () => {
    const g = h.client(app);
    expect((await g.post('/cart/add', { listingId: String(b1), quantity: '1' })).status).toBe(302);
    expect((await g.get('/checkout')).headers.location).toContain('/login');
  });
  test('TC-CART-02 add a book, change quantity, remove it', async () => {
    await buyer.post('/cart/add', { listingId: String(b1), quantity: '2' });
    expect((await cartRows())[0].quantity).toBe(2);
    await buyer.post('/cart/update', { listingId: String(b1), quantity: '4' });
    expect((await cartRows())[0].quantity).toBe(4);
    expect((await buyer.get('/cart')).text).toContain('Seller1 Book A');
    await buyer.post('/cart/remove', { listingId: String(b1) });
    expect(await cartRows()).toHaveLength(0);
    expect((await buyer.get('/cart')).text).toContain('Your cart is empty');
  });
  test('TC-CART-03 cannot add more copies than the stock (boundary: stock and stock+1)', async () => {
    expect((await buyer.post('/cart/add', { listingId: String(b2), quantity: '3' })).status).toBe(302);
    expect(await cartRows()).toHaveLength(0);
    await buyer.post('/cart/add', { listingId: String(b2), quantity: '2' });
    expect((await cartRows())[0].quantity).toBe(2);
    await buyer.post('/cart/add', { listingId: String(b2), quantity: '1' }); // 2 + 1 > 2
    expect((await cartRows())[0].quantity).toBe(2);
    await buyer.post('/cart/remove', { listingId: String(b2) });
  });
  test.each(['0', '-1', 'abc', '1.5'])('TC-CART-04 invalid quantity "%s" is rejected', async (q) => {
    await buyer.post('/cart/add', { listingId: String(b1), quantity: q });
    expect(await cartRows()).toHaveLength(0);
  });
  test('TC-CART-05 a user cannot buy their own listing (BR-2)', async () => {
    const res = await buyer.post('/cart/add', { listingId: String(own), quantity: '1' });
    expect(res.status).toBe(403);
    expect(await cartRows()).toHaveLength(0);
    expect((await buyer.get(`/books/${own}`)).text).toContain('cannot buy it');
  });
  test('TC-CART-06 administrators cannot use the cart', async () => {
    const a = await h.loggedIn(app, 'admin@t.test');
    expect((await a.get('/cart')).status).toBe(403);
  });
  test('TC-CHK-01 checkout needs a valid address and a payment method', async () => {
    await buyer.post('/cart/add', { listingId: String(b1), quantity: '1' });
    let res = await buyer.post('/checkout', { ...addr, phone: '123', paymentMethod: 'cod' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('valid Egyptian mobile');
    res = await buyer.post('/checkout', { ...addr });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Choose a payment method');
    expect(await orders()).toHaveLength(0);
  });
  test('TC-CHK-02 empty cart cannot be checked out', async () => {
    await buyer.post('/cart/remove', { listingId: String(b1) });
    expect((await buyer.get('/checkout')).status).toBe(302);
    expect((await buyer.post('/checkout', { ...addr, paymentMethod: 'cod' })).status).toBe(302);
    expect(await orders()).toHaveLength(0);
  });
  test('TC-CHK-03 Cash on Delivery creates ONE ORDER PER SELLER and reserves stock (BR-5, REQ-20)', async () => {
    await buyer.post('/cart/add', { listingId: String(b1), quantity: '2' });
    await buyer.post('/cart/add', { listingId: String(b2), quantity: '1' });
    const res = await buyer.post('/checkout', { ...addr, paymentMethod: 'cod' });
    expect(res.status).toBe(302);
    const o = await orders();
    expect(o).toHaveLength(2);
    expect(new Set(o.map((x) => x.seller_id)).size).toBe(2);
    expect(o.every((x) => x.status === 'placed' && x.pay === 'cod_pending' && x.confirm_deadline)).toBe(true);
    const s1 = o.find((x) => x.seller_id === ids.seller1);
    expect(Number(s1.subtotal)).toBe(200);
    expect(Number(s1.total)).toBe(230); // 200 + 30 delivery
    expect((await stock(b1)).quantity).toBe(3);
    expect((await stock(b2)).quantity).toBe(1);
    expect(await cartRows()).toHaveLength(0);
  });
  test('TC-CHK-04 deadline is 48 hours after placement for COD', async () => {
    const [o] = await h.db().query('SELECT placed_at, confirm_deadline FROM orders ORDER BY id LIMIT 1');
    const diff = (new Date(o.confirm_deadline) - new Date(o.placed_at)) / 3600000;
    expect(diff).toBeCloseTo(48, 0);
  });
  test('TC-CHK-05 card numbers / CVV in a request are never stored anywhere', async () => {
    await buyer.post('/cart/add', { listingId: String(b1), quantity: '1' });
    await buyer.post('/checkout', { ...addr, paymentMethod: 'card', cardNumber: '4111111111111111', cvv: '123' });
    const tables = await h.db().query("SELECT table_name t FROM information_schema.tables WHERE table_schema = DATABASE()");
    for (const { t } of tables) {
      const rows = await h.db().query(`SELECT * FROM \`${t}\``);
      expect(JSON.stringify(rows)).not.toContain('4111111111111111');
    }
    const cols = await h.db().query("SELECT column_name c FROM information_schema.columns WHERE table_schema = DATABASE()");
    expect(cols.map((c) => c.c.toLowerCase()).filter((c) => /card_?num|cvv|pan/.test(c))).toEqual([]);
  });
});

describe('Module 6 - Payment Management (sandbox gateway)', () => {
  let ref; let checkoutId;
  test('TC-PAY-01 online payment redirects to the gateway; orders wait for the result', async () => {
    const [c] = await h.db().query('SELECT * FROM checkouts ORDER BY id DESC LIMIT 1');
    ref = c.gateway_ref; checkoutId = c.id;
    expect(ref).toMatch(/^GW-/);
    const [o] = await h.db().query('SELECT o.*, p.status AS pay FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.checkout_id=?', [checkoutId]);
    expect(o.pay).toBe('pending');
    expect(o.confirm_deadline).toBeNull();
    const page = await buyer.get(`/sandbox-gateway/${ref}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Simulate successful payment');
    const inputs = (page.text.match(/<input[^>]*>/g) || []).join(' ').toLowerCase();
    expect(inputs).not.toMatch(/card|cvv|expiry/); // the gateway page has no card-data fields at all
  });
  test('TC-PAY-02 orders with a pending payment are hidden from the seller', async () => {
    const s = await h.loggedIn(app, 's1@t.test');
    expect((await s.get('/seller/orders')).text).not.toContain(`id="order-${(await h.db().query('SELECT id FROM orders WHERE checkout_id=?', [checkoutId]))[0].id}"`);
  });
  test('TC-PAY-03 callback with a wrong signature is rejected and changes nothing', async () => {
    const res = await h.client(app).agent.post('/payments/callback').send({ ref, result: 'success', signature: 'bad' });
    expect(res.status).toBe(403);
    expect((await h.db().query('SELECT p.status s FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.checkout_id=?', [checkoutId]))[0].s).toBe('pending');
  });
  test('TC-PAY-04 another user cannot open or pay someone else\'s gateway page', async () => {
    const other = await h.loggedIn(app, 'b2@t.test');
    expect((await other.get(`/sandbox-gateway/${ref}`)).status).toBe(403);
    expect((await other.post(`/sandbox-gateway/${ref}`, { result: 'success' })).status).toBe(403);
  });
  test('TC-PAY-05 payment FAILURE releases the reserved stock and restores the cart (retry)', async () => {
    const before = (await stock(b1)).quantity;
    const res = await buyer.post(`/sandbox-gateway/${ref}`, { result: 'failure' });
    expect(res.status).toBe(302);
    const [o] = await h.db().query('SELECT o.status, p.status AS pay FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.checkout_id=?', [checkoutId]);
    expect(o.status).toBe('cancelled');
    expect(o.pay).toBe('failed');
    expect((await stock(b1)).quantity).toBe(before + 1);
    expect((await cartRows())[0].quantity).toBe(1);
    expect((await buyer.get(res.headers.location)).text).toContain('Payment failed');
  });
  test('TC-PAY-06 repeating the callback is idempotent', async () => {
    const before = (await stock(b1)).quantity;
    const sig = SandboxCardGatewayStrategy.sign(ref, 'failure');
    const res = await h.client(app).agent.post('/payments/callback').send({ ref, result: 'failure', signature: sig });
    expect(res.status).toBe(200);
    expect(res.body.alreadyProcessed).toBe(true);
    expect((await stock(b1)).quantity).toBe(before);
  });
  test('TC-PAY-07 retry then payment SUCCESS marks the order paid and starts the 48 h window', async () => {
    await buyer.post('/checkout', { ...addr, paymentMethod: 'card' });
    const [c] = await h.db().query('SELECT * FROM checkouts ORDER BY id DESC LIMIT 1');
    const res = await buyer.post(`/sandbox-gateway/${c.gateway_ref}`, { result: 'success' });
    expect(res.status).toBe(302);
    const [o] = await h.db().query('SELECT o.*, p.status AS pay FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.checkout_id=?', [c.id]);
    expect(o.pay).toBe('paid');
    expect(o.status).toBe('placed');
    expect(o.confirm_deadline).not.toBeNull();
    expect((await buyer.get(res.headers.location)).text).toContain('Thank you for your order');
    expect(await cartRows()).toHaveLength(0);
  });
  test('TC-PAY-08 a signed server-to-server callback is accepted', async () => {
    await buyer.post('/cart/add', { listingId: String(b1), quantity: '1' });
    await buyer.post('/checkout', { ...addr, paymentMethod: 'card' });
    const [c] = await h.db().query('SELECT * FROM checkouts ORDER BY id DESC LIMIT 1');
    const res = await h.client(app).agent.post('/payments/callback').send({ ref: c.gateway_ref, result: 'success', signature: SandboxCardGatewayStrategy.sign(c.gateway_ref, 'success') });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
  test('TC-PAY-09 stock can never go negative: two buyers racing for the last copy', async () => {
    const last = await h.addListing(ids.seller2, ids.catLit, { title: 'Race Book', price: 10, quantity: 1 });
    const x = await h.loggedIn(app, 'b1@t.test'); const y = await h.loggedIn(app, 'b2@t.test');
    await x.post('/cart/add', { listingId: String(last), quantity: '1' });
    await y.post('/cart/add', { listingId: String(last), quantity: '1' });
    const body = { ...addr, paymentMethod: 'cod' };
    const [r1, r2] = await Promise.all([x.post('/checkout', body), y.post('/checkout', body)]);
    expect([r1.status, r2.status].sort()).toEqual([302, 302].sort());
    const n = (await h.db().query('SELECT COUNT(*) n FROM order_items WHERE listing_id=?', [last]))[0].n;
    expect(n).toBe(1);
    expect((await stock(last)).quantity).toBe(0);
  });
});
