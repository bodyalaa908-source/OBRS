const app = require('../src/app');
const h = require('./helpers');

let ids;
const form = (o = {}) => ({ title: 'Data Structures', author: 'A. Author', isbn: '9780132350884', publisher: 'Pub', edition: '2nd',
  language: 'English', condition: 'Good', price: '250', quantity: '3', description: 'Nice copy', categoryId: String(ids.catCS), ...o });
const countBy = async (title) => (await h.db().query('SELECT COUNT(*) n FROM listings WHERE title = ?', [title]))[0].n;

beforeAll(async () => { ids = await h.resetDatabase(); });
afterAll(h.close);

describe('Module 2 - Book Catalog and Listing Management', () => {
  let seller; let admin;
  beforeAll(async () => { seller = await h.loggedIn(app, 's1@t.test'); admin = await h.loggedIn(app, 'admin@t.test'); });

  test('TC-LST-01 seller creates a listing; it is saved as PENDING and is not public', async () => {
    const res = await seller.post('/seller/listings?_csrf=x', form());
    expect([302]).toContain(res.status);
    const [l] = await h.db().query("SELECT * FROM listings WHERE title='Data Structures'");
    expect(l.status).toBe('pending');
    expect(l.seller_id).toBe(ids.seller1);
    const guest = await h.client(app).get('/books?q=Data+Structures');
    expect(guest.text).not.toContain('Data Structures</a>');
    expect((await h.client(app).get(`/books/${l.id}`)).status).toBe(404);
  });

  test.each([
    ['price zero', { price: '0' }, 'greater than zero'],
    ['negative price', { price: '-5' }, 'greater than zero'],
    ['price not a number', { price: 'abc' }, 'Price is required'],
    ['quantity zero', { quantity: '0' }, 'at least 1'],
    ['quantity fraction', { quantity: '1.5' }, 'whole number'],
    ['missing title', { title: '' }, 'Title is required'],
    ['missing author', { author: '' }, 'Author is required'],
    ['bad ISBN', { isbn: 'abc' }, 'ISBN'],
    ['invalid category', { categoryId: '9999' }, 'valid category'],
    ['invalid condition', { condition: 'Broken' }, 'condition'],
  ])('TC-LST-02 validation rejects: %s', async (_n, patch, msg) => {
    const title = `Invalid ${_n}`;
    const res = await seller.post('/seller/listings?_csrf=x', form({ title: patch.title === '' ? '' : title, ...patch }));
    expect(res.status).toBe(422);
    expect(res.text).toContain(msg);
    expect(await countBy(title)).toBe(0);
  });

  test('TC-LST-03 guest cannot reach the create-listing form (BR-1)', async () => {
    const res = await h.client(app).get('/seller/listings/new');
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('/login');
  });

  test('TC-LST-04 administrator approves the listing; it becomes visible (BR-3)', async () => {
    const [l] = await h.db().query("SELECT id FROM listings WHERE title='Data Structures'");
    const res = await admin.post(`/admin/listings/${l.id}/approve`);
    expect(res.status).toBe(302);
    const [after] = await h.db().query('SELECT status FROM listings WHERE id = ?', [l.id]);
    expect(after.status).toBe('active');
    expect((await h.client(app).get(`/books/${l.id}`)).text).toContain('Data Structures');
    const mail = await h.db().query("SELECT * FROM email_log WHERE subject LIKE '%approved%'");
    expect(mail.length).toBe(1);
  });

  test('TC-LST-05 rejection needs a reason; seller sees the reason', async () => {
    const id = await h.addListing(ids.seller1, ids.catCS, { title: 'To Reject', status: 'pending' });
    await admin.post(`/admin/listings/${id}/reject`, { reason: '' });
    expect((await h.db().query('SELECT status FROM listings WHERE id=?', [id]))[0].status).toBe('pending');
    await admin.post(`/admin/listings/${id}/reject`, { reason: 'Photo missing and description unclear' });
    const [l] = await h.db().query('SELECT status, rejection_reason FROM listings WHERE id=?', [id]);
    expect(l.status).toBe('rejected');
    const page = await seller.get('/seller/listings');
    expect(page.text).toContain('Photo missing and description unclear');
  });

  test('TC-LST-06 non-admin cannot approve (BR-7)', async () => {
    const id = await h.addListing(ids.seller1, ids.catCS, { title: 'Sneaky', status: 'pending' });
    const res = await seller.post(`/admin/listings/${id}/approve`);
    expect(res.status).toBe(403);
    expect((await h.db().query('SELECT status FROM listings WHERE id=?', [id]))[0].status).toBe('pending');
  });

  test('TC-LST-07 editing sends an active listing back to PENDING', async () => {
    const id = await h.addListing(ids.seller1, ids.catCS, { title: 'Editable' });
    const res = await seller.post(`/seller/listings/${id}?_csrf=x`, form({ title: 'Editable v2', price: '99' }));
    expect(res.status).toBe(302);
    const [l] = await h.db().query('SELECT title, price, status FROM listings WHERE id=?', [id]);
    expect(l.title).toBe('Editable v2');
    expect(Number(l.price)).toBe(99);
    expect(l.status).toBe('pending');
  });

  test('TC-LST-08 a seller cannot edit or delete another seller\'s listing', async () => {
    const id = await h.addListing(ids.seller2, ids.catCS, { title: 'Not Yours' });
    expect((await seller.get(`/seller/listings/${id}/edit`)).status).toBe(403);
    expect((await seller.post(`/seller/listings/${id}?_csrf=x`, form())).status).toBe(403);
    expect((await seller.post(`/seller/listings/${id}/delete`)).status).toBe(403);
  });

  test('TC-LST-09 unpublish / republish / delete (soft delete keeps the row)', async () => {
    const id = await h.addListing(ids.seller1, ids.catCS, { title: 'Lifecycle' });
    await seller.post(`/seller/listings/${id}/unpublish`);
    expect((await h.db().query('SELECT status FROM listings WHERE id=?', [id]))[0].status).toBe('unpublished');
    await seller.post(`/seller/listings/${id}/republish`);
    expect((await h.db().query('SELECT status FROM listings WHERE id=?', [id]))[0].status).toBe('active');
    await seller.post(`/seller/listings/${id}/delete`);
    const rows = await h.db().query('SELECT status FROM listings WHERE id=?', [id]);
    expect(rows[0].status).toBe('removed');
  });

  test('TC-LST-10 a listing with an open order cannot be edited or deleted (REQ-9)', async () => {
    const id = await h.addListing(ids.seller1, ids.catCS, { title: 'Busy Listing' });
    const buyer = await h.loggedIn(app, 'b1@t.test');
    await buyer.post('/cart/add', { listingId: String(id), quantity: '1' });
    await buyer.post('/checkout', { addressId: 'new', recipient: 'Buyer One', phone: '01033333333', street: '12 Nile Street', city: 'Cairo', governorate: 'Cairo', paymentMethod: 'cod' });
    expect((await seller.post(`/seller/listings/${id}/delete`)).status).toBe(403);
    expect((await seller.post(`/seller/listings/${id}?_csrf=x`, form())).status).toBe(403);
  });

  test('TC-LST-11 a listing quantity of zero is shown as Sold Out and cannot be bought (REQ-10)', async () => {
    const id = await h.addListing(ids.seller1, ids.catCS, { title: 'Last Copy', quantity: 1 });
    const buyer = await h.loggedIn(app, 'b2@t.test');
    await buyer.post('/cart/add', { listingId: String(id), quantity: '1' });
    await buyer.post('/checkout', { addressId: 'new', recipient: 'Buyer Two', phone: '01044444444', street: '5 Garden Road', city: 'Giza', governorate: 'Giza', paymentMethod: 'cod' });
    const [l] = await h.db().query('SELECT status, quantity FROM listings WHERE id=?', [id]);
    expect(l.quantity).toBe(0);
    expect(l.status).toBe('sold_out');
    expect((await buyer.post('/cart/add', { listingId: String(id), quantity: '1' })).status).toBe(404);
    expect((await h.db().query('SELECT COUNT(*) n FROM cart_items WHERE listing_id=?', [id]))[0].n).toBe(0);
  });

  test('TC-LST-12 photo upload accepts images and rejects other file types', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const token = await seller.token();
    let res = await seller.agent.post(`/seller/listings?_csrf=${token}`).field(form({ title: 'With Photo' })).attach('photo', png, 'cover.png');
    expect(res.status).toBe(302);
    const [l] = await h.db().query("SELECT photo_path FROM listings WHERE title='With Photo'");
    expect(l.photo_path).toMatch(/^\/uploads\/[a-f0-9]+\.png$/);
    res = await seller.agent.post(`/seller/listings?_csrf=${token}`).field(form({ title: 'Bad Photo' })).attach('photo', Buffer.from('<?php echo 1;'), 'shell.php');
    expect(res.status).toBe(422);
    expect(res.text).toContain('JPG, PNG or WEBP');
    expect(await countBy('Bad Photo')).toBe(0);
  });
});
