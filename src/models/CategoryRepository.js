const BaseRepository = require('./BaseRepository');

class CategoryRepository extends BaseRepository {
  constructor() { super('categories'); }

  async all() {
    return this.db.query(
      `SELECT c.*, (SELECT COUNT(*) FROM listings l WHERE l.category_id = c.id AND l.status = 'active') AS active_listings
       FROM categories c ORDER BY c.name`);
  }

  async active() {
    return this.db.query('SELECT * FROM categories WHERE is_active = 1 ORDER BY name');
  }

  async findByName(name) {
    const rows = await this.db.query('SELECT * FROM categories WHERE name = ?', [name]);
    return rows[0] || null;
  }

  async create(name) {
    const r = await this.db.query('INSERT INTO categories (name) VALUES (?)', [name]);
    return r.insertId;
  }

  async rename(id, name) {
    await this.db.query('UPDATE categories SET name = ? WHERE id = ?', [name, id]);
  }

  async setActive(id, isActive) {
    await this.db.query('UPDATE categories SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, id]);
  }
}

module.exports = new CategoryRepository();
