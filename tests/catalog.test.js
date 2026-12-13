const app = require('../src/app');
const h = require('./helpers');

let ids;
beforeAll(async () => {
  ids = await h.resetDatabase();
  await h.addListing(ids.seller1, ids.catCS, { title: 'Clean Code', author: 'Robert Martin', isbn: '9780132350884', publisher: 'Prentice', price: 300, condition: 'Good' });
  await h.addListing(ids.seller1, ids.catCS, { title: 'Refactoring', author: 'Martin Fowler', isbn: '9780134757599', publisher: 'Addison', price: 450, condition: 'Like New' });
  await h.addListing(ids.seller2, ids.catLit, { title: 'أولاد حارتنا', author: 'نجيب محفوظ', language: 'Arabic', price: 100, condition: 'Acceptable' });
  await h.addListing(ids.seller2, ids.catLit, { title: 'Hidden Pending Book', status: 'pending' });
  await h.addListing(ids.seller2, ids.catLit, { title: 'Hidden Rejected Book', status: 'rejected' });
});
afterAll(h.close);

const get = (qs) => h.client(app).get(`/books${qs}`);

describe('Module 3 - Search, Browse and Filtering', () => {
  test('TC-SRCH-01 guest sees the catalogue without logging in', async () => {
    const res = await get('');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Clean Code');
  });
  test('TC-SRCH-02 only ACTIVE listings are shown (BR-3)', async () => {
    const res = await get('');
    expect(res.text).not.toContain('Hidden Pending Book');
    expect(res.text).not.toContain('Hidden Rejected Book');
  });
  test.each([
    ['title', '?q=clean', 'Clean Code'], ['author', '?q=Fowler', 'Refactoring'], ['ISBN', '?q=9780134757599', 'Refactoring'],
    ['publisher', '?q=Prentice', 'Clean Code'], ['Arabic keyword', '?q=' + encodeURIComponent('حارتنا'), 'أولاد حارتنا'],
  ])('TC-SRCH-03 keyword search by %s', async (_n, qs, expected) => {
    const res = await get(qs);
    expect(res.text).toContain(expected);
  });
  test('TC-SRCH-04 search with no match shows the empty state', async () => {
    const res = await get('?q=zzzznomatch');
    expect(res.status).toBe(200);
    expect(res.text).toContain('No books match your search.');
  });
  test('TC-SRCH-05 category filter', async () => {
    const res = await get(`?category=${ids.catLit}`);
    expect(res.text).toContain('أولاد حارتنا');
    expect(res.text).not.toContain('Refactoring');
  });
  test('TC-SRCH-06 price range filter (boundary values are inclusive)', async () => {
    let res = await get('?minPrice=300&maxPrice=300');
    expect(res.text).toContain('Clean Code');
    expect(res.text).not.toContain('Refactoring');
    res = await get('?minPrice=301&maxPrice=449');
    expect(res.text).toContain('No books match');
  });
  test('TC-SRCH-07 minimum above maximum shows a warning and does not crash', async () => {
    const res = await get('?minPrice=500&maxPrice=100');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Minimum price cannot be greater');
  });
  test('TC-SRCH-08 condition and language filters', async () => {
    let res = await get('?condition=Like+New');
    expect(res.text).toContain('Refactoring');
    expect(res.text).not.toContain('Clean Code');
    res = await get('?language=Arabic');
    expect(res.text).toContain('أولاد حارتنا');
    expect(res.text).not.toContain('Clean Code');
  });
  test('TC-SRCH-09 sorting by price ascending / descending / newest', async () => {
    const asc = (await get('?sort=price_asc')).text;
    expect(asc.indexOf('أولاد حارتنا')).toBeLessThan(asc.indexOf('Refactoring'));
    const desc = (await get('?sort=price_desc')).text;
    expect(desc.indexOf('Refactoring')).toBeLessThan(desc.indexOf('أولاد حارتنا'));
  });
  test('TC-SRCH-10 results are paged 20 per page (REQ-14)', async () => {
    for (let i = 1; i <= 22; i++) await h.addListing(ids.seller1, ids.catCS, { title: `Bulk Book ${String(i).padStart(2, '0')}`, price: 50 });
    const p1 = await get('?q=Bulk+Book&sort=price_asc');
    expect((p1.text.match(/class="card h-100 book-card"/g) || []).length).toBe(20);
    expect(p1.text).toContain('22 results');
    const p2 = await get('?q=Bulk+Book&sort=price_asc&page=2');
    expect((p2.text.match(/class="card h-100 book-card"/g) || []).length).toBe(2);
  });
  test('TC-SRCH-11 book details page shows the listing data (REQ-15)', async () => {
    const [l] = await h.db().query("SELECT id FROM listings WHERE title='Clean Code'");
    const res = await h.client(app).get(`/books/${l.id}`);
    expect(res.text).toContain('Robert Martin');
    expect(res.text).toContain('Log in to buy'); // guests cannot buy
  });
  test('TC-SRCH-12 SQL injection in the search box is treated as plain text', async () => {
    const res = await get("?q=" + encodeURIComponent("'; DROP TABLE listings; --"));
    expect(res.status).toBe(200);
    expect((await h.db().query('SELECT COUNT(*) n FROM listings'))[0].n).toBeGreaterThan(0);
  });
  test('TC-SRCH-13 HTML in the search box is escaped (XSS)', async () => {
    const res = await get('?q=' + encodeURIComponent('<script>alert(1)</script>'));
    expect(res.text).not.toContain('<script>alert(1)</script>');
  });
  test('TC-SRCH-14 disabled categories hide their listings', async () => {
    await h.db().query('UPDATE categories SET is_active=0 WHERE id=?', [ids.catLit]);
    expect((await get('')).text).not.toContain('أولاد حارتنا');
    await h.db().query('UPDATE categories SET is_active=1 WHERE id=?', [ids.catLit]);
  });
});
