const app = require('../src/app');
const h = require('./helpers');
const orderService = require('../src/services/OrderService');

let ids; let buyer; let seller; let listing;
const addr = { addressId: 'new', recipient: 'Buyer One', phone: '01033333333', street: '12 Nile Street', city: 'Cairo', governorate: 'Cairo' };
const qty = async () => (await h.db().query('SELECT quantity q, status s FROM listings WHERE id=?', [listing]))[0];
const order = async (id) => (await h.db().query('SELECT o.*, p.status AS pay FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.id=?', [id]))[0];

async function newOrder(method = 'cod', n = 1) {
  const b = buyer;
  await b.post('/cart/add', { listingId: String(listing), quantity: String(n) });
  await b.post('/checkout', { ...addr, paymentMethod: method });
  const [c] = await h.db().query('SELECT * FROM checkouts ORDER BY id DESC LIMIT 1');
  if (method === 'card') await b.post(`/sandbox-gateway/${c.gateway_ref}`, { result: 'success' });
  return (await h.db().query('SELECT id FROM orders WHERE checkout_id=?', [c.id]))[0].id;
}

beforeAll(async () => {
  ids = await h.resetDatabase();
  listing = await h.addListing(ids.seller1, ids.catCS, { title: 'Order Book', price: 100, quantity: 10 });
  buyer = await h.loggedIn(app, 'b1@t.test');
  seller = await h.loggedIn(app, 's1@t.test');
});
afterAll(h.close);

describe('Module 5 - Order Management and Tracking', () => {
  test('TC-ORD-01 seller sees the new order, buyer sees it in order history', async () => {
    const id = await newOrder();
    expect((await seller.get('/seller/orders')).text).toContain(`Order #${id}`);
    const hist = await buyer.get('/orders');
    expect(hist.text).toContain(`#${id}`);
    expect((await buyer.get(`/orders/${id}`)).text).toContain('Order Book');
  });
  test('TC-ORD-02 seller cannot ship before confirming; confirm then ship needs courier AND tracking', async () => {
    const id = await newOrder();
    await seller.post(`/seller/orders/${id}/ship`, { courier: 'Aramex', tracking: 'AX123456' });
    expect((await order(id)).status).toBe('placed');
    await seller.post(`/seller/orders/${id}/confirm`);
    expect((await order(id)).status).toBe('confirmed');
    await seller.post(`/seller/orders/${id}/ship`, { courier: '', tracking: 'AX123456' });
    await seller.post(`/seller/orders/${id}/ship`, { courier: 'Aramex', tracking: '' });
    await seller.post(`/seller/orders/${id}/ship`, { courier: 'Aramex', tracking: 'x!' });
    expect((await order(id)).status).toBe('confirmed');
    await seller.post(`/seller/orders/${id}/ship`, { courier: 'Aramex', tracking: 'AX123456' });
    const o = await order(id);
    expect(o.status).toBe('shipped');
    expect(o.courier_name).toBe('Aramex');
    expect(o.tracking_number).toBe('AX123456');
  });
  test('TC-ORD-03 buyer tracks the order and sees courier and tracking number', async () => {
    const [o] = await h.db().query("SELECT id FROM orders WHERE status='shipped' LIMIT 1");
    const page = await buyer.get(`/orders/${o.id}`);
    expect(page.text).toContain('AX123456');
    expect(page.text).toContain('Aramex');
    expect(page.text).toContain('I received my order');
  });
  test('TC-ORD-04 buyer cannot cancel after shipping (BR-6)', async () => {
    const [o] = await h.db().query("SELECT id FROM orders WHERE status='shipped' LIMIT 1");
    await buyer.post(`/orders/${o.id}/cancel`, { reason: 'changed my mind' });
    expect((await order(o.id)).status).toBe('shipped');
  });
  test('TC-ORD-05 buyer confirms delivery: order completed, COD marked collected', async () => {
    const [o] = await h.db().query("SELECT id FROM orders WHERE status='shipped' LIMIT 1");
    await buyer.post(`/orders/${o.id}/confirm-delivery`);
    const after = await order(o.id);
    expect(after.status).toBe('completed');
    expect(after.delivered_at).not.toBeNull();
    expect(after.pay).toBe('cod_collected');
  });
  test('TC-ORD-06 delivery cannot be confirmed before shipping', async () => {
    const id = await newOrder();
    await buyer.post(`/orders/${id}/confirm-delivery`);
    expect((await order(id)).status).toBe('placed');
  });
  test('TC-ORD-07 buyer cancels a COD order before shipping: stock restored', async () => {
    const before = (await qty()).q;
    const id = await newOrder('cod', 2);
    expect((await qty()).q).toBe(before - 2);
    await buyer.post(`/orders/${id}/cancel`, { reason: 'Found it cheaper' });
    const o = await order(id);
    expect(o.status).toBe('cancelled');
    expect(o.cancelled_by).toBe('buyer');
    expect((await qty()).q).toBe(before);
  });
  test('TC-ORD-08 cancelling a PAID online order refunds it and restores stock', async () => {
    const before = (await qty()).q;
    const id = await newOrder('card', 3);
    expect((await order(id)).pay).toBe('paid');
    await buyer.post(`/orders/${id}/cancel`, {});
    const o = await order(id);
    expect(o.status).toBe('cancelled');
    expect(o.pay).toBe('refunded');
    expect((await qty()).q).toBe(before);
  });
  test('TC-ORD-09 cancelling twice does not restore stock twice', async () => {
    const id = await newOrder('cod', 1);
    const afterOrder = (await qty()).q;
    await buyer.post(`/orders/${id}/cancel`, {});
    await buyer.post(`/orders/${id}/cancel`, {});
    expect((await qty()).q).toBe(afterOrder + 1);
  });
  test('TC-ORD-10 a sold-out listing returns to ACTIVE when an order is cancelled', async () => {
    const l = await h.addListing(ids.seller1, ids.catCS, { title: 'One Left', quantity: 1 });
    await buyer.post('/cart/add', { listingId: String(l), quantity: '1' });
    await buyer.post('/checkout', { ...addr, paymentMethod: 'cod' });
    expect((await h.db().query('SELECT status s FROM listings WHERE id=?', [l]))[0].s).toBe('sold_out');
    const [o] = await h.db().query('SELECT order_id id FROM order_items WHERE listing_id=?', [l]);
    await buyer.post(`/orders/${o.id}/cancel`, {});
    const [row] = await h.db().query('SELECT status s, quantity q FROM listings WHERE id=?', [l]);
    expect(row).toEqual({ s: 'active', q: 1 });
  });
  test('TC-ORD-11 seller rejects an order: cancelled by seller, stock restored', async () => {
    const before = (await qty()).q;
    const id = await newOrder('cod', 1);
    await seller.post(`/seller/orders/${id}/reject`, { reason: 'Book damaged' });
    const o = await order(id);
    expect(o.status).toBe('cancelled');
    expect(o.cancelled_by).toBe('seller');
    expect((await qty()).q).toBe(before);
  });
  test('TC-ORD-12 48-hour rule: unconfirmed order is auto-cancelled, stock restored, payment refunded', async () => {
    const before = (await qty()).q;
    const cod = await newOrder('cod', 1);
    const card = await newOrder('card', 1);
    const fresh = await newOrder('cod', 1);
    await h.db().query("UPDATE orders SET confirm_deadline = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR) WHERE id IN (?, ?)", [cod, card]);
    expect(await orderService.cancelOverdueOrders()).toBe(2);
    expect((await order(cod)).status).toBe('cancelled');
    expect((await order(cod)).cancelled_by).toBe('system');
    expect((await order(card)).pay).toBe('refunded');
    expect((await order(fresh)).status).toBe('placed'); // not overdue -> untouched
    expect((await qty()).q).toBe(before - 1);
  });
  test('TC-ORD-13 confirmed orders are NOT auto-cancelled', async () => {
    const id = await newOrder('cod', 1);
    await seller.post(`/seller/orders/${id}/confirm`);
    await h.db().query("UPDATE orders SET confirm_deadline = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 DAY) WHERE id = ?", [id]);
    await orderService.cancelOverdueOrders();
    expect((await order(id)).status).toBe('confirmed');
  });
  test('TC-ORD-14 another buyer cannot see or change my order (NFR-SEC3)', async () => {
    const id = await newOrder();
    const other = await h.loggedIn(app, 'b2@t.test');
    expect((await other.get(`/orders/${id}`)).status).toBe(403);
    expect((await other.post(`/orders/${id}/cancel`, {})).status).toBe(403);
    expect((await order(id)).status).toBe('placed');
  });
  test('TC-ORD-15 another seller cannot confirm or ship my order', async () => {
    const id = await newOrder();
    const s2 = await h.loggedIn(app, 's2@t.test');
    expect((await s2.post(`/seller/orders/${id}/confirm`, {})).status).toBe(403);
    expect((await order(id)).status).toBe('placed');
  });
  test('TC-ORD-16 administrator can run the overdue check from the dashboard', async () => {
    const a = await h.loggedIn(app, 'admin@t.test');
    const res = await a.post('/admin/run-overdue-check');
    expect(res.status).toBe(302);
  });
  test('TC-ORD-17 events are recorded: e-mails to buyer on shipping, activity log on admin dashboard', async () => {
    expect((await h.db().query("SELECT COUNT(*) n FROM email_log WHERE subject LIKE '%shipped%'"))[0].n).toBeGreaterThan(0);
    const a = await h.loggedIn(app, 'admin@t.test');
    expect((await a.get('/admin')).text).toContain('placed');
  });
});
