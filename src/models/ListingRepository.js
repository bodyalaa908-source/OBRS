const BaseRepository = require('./BaseRepository');

const SORTS = {
  newest: 'l.created_at DESC, l.id DESC',
  price_asc: 'l.price ASC, l.id DESC',
  price_desc: 'l.price DESC, l.id DESC',
};

const JOIN = `FROM listings l
  JOIN users u ON u.id = l.seller_id
  JOIN categories c ON c.id = l.category_id`;
const COLS = `l.*, u.full_name AS seller_name, c.name AS category_name`;

class ListingRepository extends BaseRepository {
  constructor() { super('listings'); }

  async create(d) {
    const r = await this.db.query(
      `INSERT INTO listings (seller_id, category_id, isbn, title, author, publisher, edition, language,
        condition_grade, price, quantity, description, photo_path, status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'pending')`,
      [d.sellerId, d.categoryId, d.isbn || null, d.title, d.author, d.publisher || null, d.edition || null,
        d.language, d.condition, d.price, d.quantity, d.description || null, d.photoPath || null]);
    return r.insertId;
  }

  async findDetailed(id) {
    const rows = await this.db.query(`SELECT ${COLS} ${JOIN} WHERE l.id = ?`, [id]);
    return rows[0] || null;
  }

  /** Row lock used inside checkout/cancel transactions so two buyers cannot take the same last copy. */
  async lockById(id, conn) {
    const rows = await this.db.query('SELECT * FROM listings WHERE id = ? FOR UPDATE', [id], conn);
    return rows[0] || null;
  }

  /** Public catalogue search: only ACTIVE listings (BR-3). Returns {rows, total}. */
  async search({ q, categoryId, minPrice, maxPrice, condition, language, sort, page = 1, pageSize = 20 }) {
    const where = ["l.status = 'active'", 'c.is_active = 1'];
    const params = [];
    if (q) {
      where.push('(l.title LIKE ? OR l.author LIKE ? OR l.isbn LIKE ? OR l.publisher LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    if (categoryId) { where.push('l.category_id = ?'); params.push(categoryId); }
    if (minPrice !== undefined && minPrice !== null) { where.push('l.price >= ?'); params.push(minPrice); }
    if (maxPrice !== undefined && maxPrice !== null) { where.push('l.price <= ?'); params.push(maxPrice); }
    if (condition) { where.push('l.condition_grade = ?'); params.push(condition); }
    if (language) { where.push('l.language = ?'); params.push(language); }
    const orderBy = SORTS[sort] || SORTS.newest;
    const offset = (page - 1) * pageSize;
    const rows = await this.db.query(
      `SELECT ${COLS} ${JOIN} WHERE ${where.join(' AND ')} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]);
    const count = await this.db.query(`SELECT COUNT(*) AS n ${JOIN} WHERE ${where.join(' AND ')}`, params);
    return { rows, total: count[0].n };
  }

  async languages() {
    const rows = await this.db.query("SELECT DISTINCT language FROM listings WHERE status='active' ORDER BY language");
    return rows.map((r) => r.language);
  }

  async latestActive(limit = 8) {
    return this.db.query(`SELECT ${COLS} ${JOIN} WHERE l.status='active' ORDER BY l.created_at DESC, l.id DESC LIMIT ?`, [limit]);
  }

  async findBySeller(sellerId) {
    return this.db.query(
      `SELECT ${COLS} ${JOIN} WHERE l.seller_id = ? AND l.status <> 'removed' ORDER BY l.created_at DESC, l.id DESC`, [sellerId]);
  }

  async findByStatus(status) {
    return this.db.query(`SELECT ${COLS} ${JOIN} WHERE l.status = ? ORDER BY l.created_at ASC, l.id ASC`, [status]);
  }

  /** Admin moderation search over all statuses. */
  async adminSearch({ q, status }) {
    const where = ['1=1'];
    const params = [];
    if (q) {
      where.push('(l.title LIKE ? OR l.author LIKE ? OR u.full_name LIKE ?)');
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (status) { where.push('l.status = ?'); params.push(status); }
    return this.db.query(`SELECT ${COLS} ${JOIN} WHERE ${where.join(' AND ')} ORDER BY l.created_at DESC, l.id DESC LIMIT 200`, params);
  }

  async update(id, d) {
    await this.db.query(
      `UPDATE listings SET category_id=?, isbn=?, title=?, author=?, publisher=?, edition=?, language=?,
        condition_grade=?, price=?, quantity=?, description=?, photo_path=COALESCE(?, photo_path),
        status = ?, rejection_reason = NULL
       WHERE id=?`,
      [d.categoryId, d.isbn || null, d.title, d.author, d.publisher || null, d.edition || null, d.language,
        d.condition, d.price, d.quantity, d.description || null, d.photoPath || null, d.status, id]);
  }

  async setStatus(id, status, reason = null, conn = null) {
    await this.db.query('UPDATE listings SET status = ?, rejection_reason = ? WHERE id = ?', [status, reason, id], conn);
  }

  async setQuantity(id, quantity, status, conn) {
    await this.db.query('UPDATE listings SET quantity = ?, status = ? WHERE id = ?', [quantity, status, id], conn);
  }

  /** A listing is "in an open order" while any non-final order contains it (REQ-9). */
  async hasOpenOrders(id) {
    const rows = await this.db.query(
      `SELECT COUNT(*) AS n FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE oi.listing_id = ? AND o.status IN ('placed','confirmed','shipped')`, [id]);
    return rows[0].n > 0;
  }

  async countByStatus() {
    const rows = await this.db.query('SELECT status, COUNT(*) AS n FROM listings GROUP BY status');
    return Object.fromEntries(rows.map((r) => [r.status, r.n]));
  }
}

module.exports = new ListingRepository();
