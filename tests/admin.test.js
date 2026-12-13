const app = require('../src/app');
const h = require('./helpers');

let ids; let admin;
beforeAll(async () => { ids = await h.resetDatabase(); admin = await h.loggedIn(app, 'admin@t.test'); });
afterAll(h.close);
const status = async (id) => (await h.db().query('SELECT status s FROM users WHERE id=?', [id]))[0].s;

describe('Module 7 - Administrator Management', () => {
  test('TC-ADM-01 admin suspends a user; the suspended user cannot log in', async () => {
    const res = await admin.post(`/admin/users/${ids.buyer2}/suspend`);
    expect(res.status).toBe(302);
    expect(await status(ids.buyer2)).toBe('suspended');
    const login = await h.client(app).login('b2@t.test');
    expect(login.status).toBe(403);
    expect(login.text).toContain('suspended');
  });
  test('TC-ADM-02 suspension takes effect immediately for an already logged-in session', async () => {
    const c = await h.loggedIn(app, 's2@t.test');
    expect((await c.get('/orders')).status).toBe(200);
    await admin.post(`/admin/users/${ids.seller2}/suspend`);
    expect((await c.get('/orders')).status).toBe(302);
  });
  test('TC-ADM-03 admin reactivates a user who can log in again', async () => {
    await admin.post(`/admin/users/${ids.buyer2}/reactivate`);
    expect(await status(ids.buyer2)).toBe('active');
    expect((await h.client(app).login('b2@t.test')).status).toBe(302);
  });
  test('TC-ADM-04 administrators cannot be suspended, nor can the admin suspend themselves', async () => {
    expect((await admin.post(`/admin/users/${ids.admin}/suspend`)).status).toBe(403);
    expect(await status(ids.admin)).toBe('active');
  });
  test('TC-ADM-05 user search by name / e-mail / status', async () => {
    let res = await admin.get('/admin/users?q=Seller+One');
    expect(res.text).toContain('s1@t.test');
    expect(res.text).not.toContain('b1@t.test');
    res = await admin.get('/admin/users?status=suspended');
    expect(res.text).toContain('s2@t.test');
  });
  test('TC-ADM-06 normal user cannot suspend anyone', async () => {
    const c = await h.loggedIn(app, 'b1@t.test');
    expect((await c.post(`/admin/users/${ids.seller1}/suspend`)).status).toBe(403);
    expect(await status(ids.seller1)).toBe('active');
  });
  test('TC-ADM-07 add, rename and disable a category', async () => {
    await admin.post('/admin/categories', { name: 'Physics' });
    let [c] = await h.db().query("SELECT * FROM categories WHERE name='Physics'");
    expect(c.is_active).toBe(1);
    await admin.post(`/admin/categories/${c.id}/rename`, { name: 'Applied Physics' });
    [c] = await h.db().query('SELECT * FROM categories WHERE id=?', [c.id]);
    expect(c.name).toBe('Applied Physics');
    await admin.post(`/admin/categories/${c.id}/toggle`, { active: '0' });
    [c] = await h.db().query('SELECT * FROM categories WHERE id=?', [c.id]);
    expect(c.is_active).toBe(0);
    const seller = await h.loggedIn(app, 's1@t.test');
    expect((await seller.get('/seller/listings/new')).text).not.toContain('Applied Physics');
  });
  test('TC-ADM-08 duplicate or too-short category names are rejected', async () => {
    await admin.post('/admin/categories', { name: 'Literature' });
    await admin.post('/admin/categories', { name: 'X' });
    expect((await h.db().query("SELECT COUNT(*) n FROM categories WHERE name='Literature'"))[0].n).toBe(1);
    expect((await h.db().query("SELECT COUNT(*) n FROM categories WHERE name='X'"))[0].n).toBe(0);
  });
  test('TC-ADM-09 admin removes any listing (moderation)', async () => {
    const id = await h.addListing(ids.seller1, ids.catCS, { title: 'Bad Listing' });
    await admin.post(`/admin/listings/${id}/remove`);
    expect((await h.db().query('SELECT status s FROM listings WHERE id=?', [id]))[0].s).toBe('removed');
    expect((await h.client(app).get(`/books/${id}`)).status).toBe(404);
  });
  test('TC-ADM-10 dashboard, pending queue, listings, users, categories and e-mail pages all render', async () => {
    for (const url of ['/admin', '/admin/listings/pending', '/admin/listings', '/admin/users', '/admin/categories', '/admin/emails']) {
      expect((await admin.get(url)).status).toBe(200);
    }
  });
  test('TC-ADM-11 admin POST without CSRF token is refused', async () => {
    const res = await admin.agent.post(`/admin/users/${ids.buyer}/suspend`).type('form').send({});
    expect(res.status).toBe(403);
    expect(await status(ids.buyer)).toBe('active');
  });
});
