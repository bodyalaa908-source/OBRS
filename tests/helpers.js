// Shared helpers for the Jest/Supertest suites. Every test file gets a freshly created test database.
const request = require('supertest');
const bcrypt = require('bcrypt');
const setup = require('../database/setup');
const Database = require('../src/config/Database');

const db = () => Database.getInstance();

async function resetDatabase() {
  await setup({ drop: true, dbName: process.env.DB_NAME });
  const hash = await bcrypt.hash('Test@1234', 4);
  const mk = async (name, email, mobile, role = 'user', status = 'active') =>
    (await db().query('INSERT INTO users (full_name,email,mobile,password_hash,role,status) VALUES (?,?,?,?,?,?)',
      [name, email, mobile, hash, role, status])).insertId;
  const ids = {
    admin: await mk('Admin One', 'admin@t.test', '01000000001', 'admin'),
    seller1: await mk('Seller One', 's1@t.test', '01011111111'),
    seller2: await mk('Seller Two', 's2@t.test', '01022222222'),
    buyer: await mk('Buyer One', 'b1@t.test', '01033333333'),
    buyer2: await mk('Buyer Two', 'b2@t.test', '01044444444'),
  };
  const cat = async (n) => (await db().query('INSERT INTO categories (name) VALUES (?)', [n])).insertId;
  ids.catCS = await cat('Computer Science');
  ids.catLit = await cat('Literature');
  return ids;
}

async function addListing(sellerId, categoryId, o = {}) {
  const r = await db().query(
    `INSERT INTO listings (seller_id,category_id,isbn,title,author,publisher,language,condition_grade,price,quantity,status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [sellerId, categoryId, o.isbn || null, o.title || 'Test Book', o.author || 'Test Author', o.publisher || 'Test Pub',
      o.language || 'English', o.condition || 'Good', o.price || 100, o.quantity ?? 5, o.status || 'active']);
  return r.insertId;
}

const csrfOf = (html) => (html.match(/name="_csrf" value="([a-f0-9]+)"/) || [])[1];

/** A Supertest agent that remembers cookies and automatically adds the CSRF token to POST bodies. */
function client(app) {
  const agent = request.agent(app);
  const api = { agent };
  api.token = async () => csrfOf((await agent.get('/register')).text);
  api.get = (url) => agent.get(url);
  api.post = async (url, body = {}) => {
    const _csrf = await api.token(); // fetch the token first so the session cookie is attached to the POST
    return agent.post(url).type('form').send({ _csrf, ...body });
  };
  api.login = async (email, password = 'Test@1234') => api.post('/login', { email, password });
  return api;
}

async function loggedIn(app, email) {
  const c = client(app);
  const res = await c.login(email);
  if (res.status !== 302) throw new Error(`login failed for ${email}: ${res.status}`);
  return c;
}

const close = () => db().close();

module.exports = { resetDatabase, addListing, client, loggedIn, csrfOf, db, close };
