const BaseRepository = require('./BaseRepository');

class CartRepository extends BaseRepository {
  constructor() { super('cart_items'); }

  async items(userId, conn = null) {
    return this.db.query(
      `SELECT ci.id, ci.listing_id, ci.quantity, l.title, l.author, l.price, l.quantity AS stock, l.status,
              l.photo_path, l.seller_id, u.full_name AS seller_name
       FROM cart_items ci JOIN listings l ON l.id = ci.listing_id JOIN users u ON u.id = l.seller_id
       WHERE ci.user_id = ? ORDER BY ci.added_at, ci.id`, [userId], conn);
  }

  async find(userId, listingId) {
    const rows = await this.db.query('SELECT * FROM cart_items WHERE user_id=? AND listing_id=?', [userId, listingId]);
    return rows[0] || null;
  }

  async setQuantity(userId, listingId, quantity, conn = null) {
    await this.db.query(
      `INSERT INTO cart_items (user_id, listing_id, quantity) VALUES (?,?,?)
       ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)`, [userId, listingId, quantity], conn);
  }

  async remove(userId, listingId) {
    await this.db.query('DELETE FROM cart_items WHERE user_id=? AND listing_id=?', [userId, listingId]);
  }

  async clear(userId, conn = null) {
    await this.db.query('DELETE FROM cart_items WHERE user_id=?', [userId], conn);
  }

  async count(userId) {
    const rows = await this.db.query('SELECT COALESCE(SUM(quantity),0) AS n FROM cart_items WHERE user_id=?', [userId]);
    return Number(rows[0].n);
  }
}

module.exports = new CartRepository();
