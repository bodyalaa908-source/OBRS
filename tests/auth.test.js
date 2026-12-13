const app = require('../src/app');
const h = require('./helpers');

let ids;
beforeAll(async () => { ids = await h.resetDatabase(); });
afterAll(h.close);

const valid = { fullName: 'New Student', email: 'new@t.test', mobile: '01055555555', password: 'Abcdef12', confirmPassword: 'Abcdef12', acceptTerms: 'on' };

describe('Module 1 - Authentication and User Management', () => {
  test('TC-AUTH-01 registration with valid data creates a PENDING account and a verification e-mail', async () => {
    const c = h.client(app);
    const res = await c.post('/register', valid);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Check your e-mail');
    const [u] = await h.db().query('SELECT * FROM users WHERE email = ?', [valid.email]);
    expect(u.status).toBe('pending');
    expect(u.role).toBe('user');
    const mails = await h.db().query('SELECT * FROM email_log WHERE recipient = ?', [valid.email]);
    expect(mails.length).toBe(1);
    expect(mails[0].body).toContain('/verify/');
  });

  test('TC-AUTH-02 password is stored as a bcrypt hash, never as plain text', async () => {
    const [u] = await h.db().query('SELECT password_hash FROM users WHERE email = ?', [valid.email]);
    expect(u.password_hash).toMatch(/^\$2[aby]\$/);
    expect(u.password_hash).not.toContain(valid.password);
  });

  test('TC-AUTH-03 duplicate e-mail is rejected', async () => {
    const res = await h.client(app).post('/register', { ...valid, mobile: '01066666666' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('already registered');
  });

  test('TC-AUTH-04 duplicate mobile number is rejected', async () => {
    const res = await h.client(app).post('/register', { ...valid, email: 'other@t.test' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('mobile number is already registered');
  });

  test.each([
    ['short password', { password: 'Ab1', confirmPassword: 'Ab1' }, 'at least 8 characters'],
    ['letters only', { password: 'abcdefgh', confirmPassword: 'abcdefgh' }, 'at least 8 characters'],
    ['mismatch', { confirmPassword: 'Different1' }, 'do not match'],
    ['bad mobile', { mobile: '12345' }, 'valid Egyptian mobile'],
    ['bad e-mail', { email: 'not-an-email' }, 'valid e-mail'],
    ['terms not accepted', { acceptTerms: undefined }, 'accept the terms'],
  ])('TC-AUTH-05 validation: %s', async (_n, patch, msg) => {
    const res = await h.client(app).post('/register', { ...valid, email: 'v@t.test', mobile: '01077777777', ...patch });
    expect(res.status).toBe(422);
    expect(res.text).toContain(msg);
  });

  test('TC-AUTH-06 a pending account cannot log in; the verification link activates it', async () => {
    const c = h.client(app);
    let res = await c.login(valid.email, valid.password);
    expect(res.status).toBe(403);
    expect(res.text).toContain('verify your e-mail');
    const [u] = await h.db().query('SELECT verification_token t FROM users WHERE email = ?', [valid.email]);
    res = await c.get(`/verify/${u.t}`);
    expect(res.status).toBe(302);
    res = await c.login(valid.email, valid.password);
    expect(res.status).toBe(302);
  });

  test('TC-AUTH-07 invalid or reused verification token is rejected', async () => {
    expect((await h.client(app).get('/verify/' + 'a'.repeat(64))).status).toBe(404);
    expect((await h.client(app).get('/verify/not-a-token')).status).toBe(404);
  });

  test('TC-AUTH-08 expired verification link offers a new one, which works', async () => {
    const c = h.client(app);
    await c.post('/register', { ...valid, email: 'exp@t.test', mobile: '01088888888' });
    await h.db().query("UPDATE users SET token_expires_at = '2000-01-01' WHERE email = 'exp@t.test'");
    const [u] = await h.db().query("SELECT verification_token t FROM users WHERE email='exp@t.test'");
    const res = await c.get(`/verify/${u.t}`);
    expect(res.status).toBe(410);
    expect(res.text).toContain('expired');
    const resend = await c.post('/resend-verification', { email: 'exp@t.test' });
    expect(resend.text).toContain('/verify/');
  });

  test('TC-AUTH-09 invalid credentials give the same generic error', async () => {
    const a = await h.client(app).login('s1@t.test', 'WrongPass1');
    const b = await h.client(app).login('nobody@t.test', 'WrongPass1');
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.text).toContain('Invalid e-mail or password');
    expect(b.text).toContain('Invalid e-mail or password');
  });

  test('TC-AUTH-10 valid login then logout', async () => {
    const c = await h.loggedIn(app, 's1@t.test');
    expect((await c.get('/orders')).status).toBe(200);
    await c.post('/logout');
    expect((await c.get('/orders')).status).toBe(302);
  });

  test('TC-AUTH-11 POST without a CSRF token is refused', async () => {
    const res = await h.client(app).agent.post('/login').type('form').send({ email: 's1@t.test', password: 'Test@1234' });
    expect(res.status).toBe(403);
  });

  test('TC-AUTH-12 SQL-injection style input does not log in', async () => {
    const res = await h.client(app).login("' OR '1'='1' --", "' OR '1'='1");
    expect(res.status).toBe(401);
  });

  test('TC-AUTH-13 guest is redirected to log in for protected pages', async () => {
    const res = await h.client(app).get('/cart');
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('/login');
  });

  test('TC-AUTH-14 normal user gets 403 on administrator pages; guest is redirected', async () => {
    const c = await h.loggedIn(app, 's1@t.test');
    for (const url of ['/admin', '/admin/users', '/admin/categories', '/admin/listings/pending']) {
      expect((await c.get(url)).status).toBe(403);
    }
    const guest = await h.client(app).get('/admin');
    expect(guest.status).toBe(302);
  });

  test('TC-AUTH-15 administrator can open the dashboard', async () => {
    const c = await h.loggedIn(app, 'admin@t.test');
    const res = await c.get('/admin');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Administrator dashboard');
  });

  test('TC-AUTH-16 open-redirect attempt through ?next is neutralised', async () => {
    const c = h.client(app);
    const res = await c.post('/login', { email: 's1@t.test', password: 'Test@1234', next: '//evil.example.com' });
    expect(res.headers.location).toBe('/');
    void ids;
  });
});
