const BaseRepository = require('./BaseRepository');

class UserRepository extends BaseRepository {
  constructor() { super('users'); }

  async create({ fullName, email, mobile, passwordHash, role = 'user', status = 'pending', token = null, tokenExpiresAt = null }) {
    const r = await this.db.query(
      `INSERT INTO users (full_name, email, mobile, password_hash, role, status, verification_token, token_expires_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      [fullName, email, mobile, passwordHash, role, status, token, tokenExpiresAt]
    );
    return r.insertId;
  }

  async findByEmail(email) {
    const rows = await this.db.query('SELECT * FROM users WHERE email = ?', [email]);
    return rows[0] || null;
  }

  async findByMobile(mobile) {
    const rows = await this.db.query('SELECT * FROM users WHERE mobile = ?', [mobile]);
    return rows[0] || null;
  }

  async findByToken(token) {
    const rows = await this.db.query('SELECT * FROM users WHERE verification_token = ?', [token]);
    return rows[0] || null;
  }

  async activate(id) {
    await this.db.query(
      "UPDATE users SET status='active', verification_token=NULL, token_expires_at=NULL WHERE id=? AND status='pending'", [id]);
  }

  async setToken(id, token, expiresAt) {
    await this.db.query('UPDATE users SET verification_token=?, token_expires_at=? WHERE id=?', [token, expiresAt, id]);
  }

  async setStatus(id, status) {
    await this.db.query('UPDATE users SET status=? WHERE id=?', [status, id]);
  }

  async search(term = '', status = '') {
    const where = [];
    const params = [];
    if (term) {
      where.push('(full_name LIKE ? OR email LIKE ? OR mobile LIKE ?)');
      params.push(`%${term}%`, `%${term}%`, `%${term}%`);
    }
    if (status) { where.push('status = ?'); params.push(status); }
    return this.db.query(
      `SELECT id, full_name, email, mobile, role, status, created_at FROM users
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC, id DESC LIMIT 200`, params);
  }

  async countByStatus() {
    const rows = await this.db.query('SELECT status, COUNT(*) AS n FROM users GROUP BY status');
    return Object.fromEntries(rows.map((r) => [r.status, r.n]));
  }
}

module.exports = new UserRepository();
