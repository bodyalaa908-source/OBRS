const BaseRepository = require('./BaseRepository');

// An order is visible to the seller only when payment is valid (paid online or COD),
// never while it is still waiting for the gateway or after the payment failed.
const SELLER_VISIBLE = "p.status IN ('paid','cod_pending','cod_collected','refunded')";

const SELECT = `SELECT o.*, p.method AS payment_method, p.status AS payment_status,
    b.full_name AS buyer_name, b.email AS buyer_email, s.full_name AS seller_name, s.email AS seller_email,
    a.recipient, a.phone AS delivery_phone, a.street, a.city, a.governorate
  FROM orders o
  JOIN payments p ON p.order_id = o.id
  JOIN users b ON b.id = o.buyer_id
  JOIN users s ON s.id = o.seller_id
  JOIN checkouts c ON c.id = o.checkout_id
  JOIN addresses a ON a.id = c.address_id`;

class OrderRepository extends BaseRepository {
  constructor() { super('orders'); }

  async createCheckout({ buyerId, addressId, method, total, gatewayRef }, conn) {
    const r = await this.db.query(
      'INSERT INTO checkouts (buyer_id, address_id, payment_method, total_amount, gateway_ref) VALUES (?,?,?,?,?)',
      [buyerId, addressId, method, total, gatewayRef], conn);
    return r.insertId;
  }

  async createOrder(o, conn) {
    const r = await this.db.query(
      `INSERT INTO orders (checkout_id, buyer_id, seller_id, status, subtotal, delivery_fee, total, placed_at, confirm_deadline)
       VALUES (?,?,?, 'placed', ?,?,?, ?, ?)`,
      [o.checkoutId, o.buyerId, o.sellerId, o.subtotal, o.deliveryFee, o.total, o.placedAt, o.confirmDeadline], conn);
    return r.insertId;
  }

  async addItem({ orderId, listingId, title, unitPrice, quantity }, conn) {
    await this.db.query(
      'INSERT INTO order_items (order_id, listing_id, title, unit_price, quantity) VALUES (?,?,?,?,?)',
      [orderId, listingId, title, unitPrice, quantity], conn);
  }

  async createPayment({ orderId, method, amount, status }, conn) {
    await this.db.query('INSERT INTO payments (order_id, method, amount, status) VALUES (?,?,?,?)',
      [orderId, method, amount, status], conn);
  }

  async setPaymentStatus(orderId, status, refundRef = null, conn = null) {
    await this.db.query('UPDATE payments SET status = ?, refund_ref = COALESCE(?, refund_ref) WHERE order_id = ?',
      [status, refundRef, orderId], conn);
  }

  async findDetailed(id, conn = null) {
    const rows = await this.db.query(`${SELECT} WHERE o.id = ?`, [id], conn);
    return rows[0] || null;
  }

  async lockById(id, conn) {
    const rows = await this.db.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [id], conn);
    return rows[0] || null;
  }

  async items(orderId, conn = null) {
    return this.db.query('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [orderId], conn);
  }

  async byCheckout(checkoutId, conn = null) {
    return this.db.query(`${SELECT} WHERE o.checkout_id = ? ORDER BY o.id`, [checkoutId], conn);
  }

  async findCheckoutByRef(ref) {
    const rows = await this.db.query('SELECT * FROM checkouts WHERE gateway_ref = ?', [ref]);
    return rows[0] || null;
  }

  async findCheckout(id) {
    const rows = await this.db.query('SELECT * FROM checkouts WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async byBuyer(buyerId) {
    return this.db.query(`${SELECT} WHERE o.buyer_id = ? AND p.status <> 'failed' ORDER BY o.placed_at DESC, o.id DESC`, [buyerId]);
  }

  async bySeller(sellerId, status = '') {
    const params = [sellerId];
    let extra = '';
    if (status) { extra = ' AND o.status = ?'; params.push(status); }
    return this.db.query(
      `${SELECT} WHERE o.seller_id = ? AND ${SELLER_VISIBLE}${extra} ORDER BY o.placed_at DESC, o.id DESC`, params);
  }

  async recent(limit = 10) {
    return this.db.query(`${SELECT} ORDER BY o.placed_at DESC, o.id DESC LIMIT ?`, [limit]);
  }

  /** Orders the seller has not confirmed before their deadline (BR-6 / REQ-22). */
  async overdue(now) {
    return this.db.query(
      `SELECT o.id FROM orders o JOIN payments p ON p.order_id = o.id
       WHERE o.status = 'placed' AND o.confirm_deadline IS NOT NULL AND o.confirm_deadline < ?
         AND p.status IN ('paid','cod_pending')`, [now]);
  }

  async update(id, fields, conn = null) {
    const keys = Object.keys(fields);
    const sql = `UPDATE orders SET ${keys.map((k) => `\`${k}\` = ?`).join(', ')} WHERE id = ?`;
    await this.db.query(sql, [...keys.map((k) => fields[k]), id], conn);
  }

  async countByStatus() {
    const rows = await this.db.query('SELECT status, COUNT(*) AS n FROM orders GROUP BY status');
    return Object.fromEntries(rows.map((r) => [r.status, r.n]));
  }

  async revenueTotal() {
    const rows = await this.db.query("SELECT COALESCE(SUM(total),0) AS s FROM orders WHERE status = 'completed'");
    return Number(rows[0].s);
  }
}

module.exports = new OrderRepository();
