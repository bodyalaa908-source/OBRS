const config = require('../config');
const Database = require('../config/Database');
const cartRepository = require('../models/CartRepository');
const listingRepository = require('../models/ListingRepository');
const orderRepository = require('../models/OrderRepository');
const { addressRepository } = require('../models/MiscRepositories');
const events = require('../patterns/EventPublisher');
const { PaymentStrategyFactory, SandboxCardGatewayStrategy } = require('../patterns/PaymentStrategies');
const { validateAddress, validateShipping } = require('../utils/validators');
const { ValidationError, ForbiddenError, NotFoundError, AppError } = require('../utils/errors');

const db = Database.getInstance();
const round2 = (n) => Math.round(n * 100) / 100;
const hoursFrom = (date, h) => new Date(date.getTime() + h * 3600 * 1000);

class OrderService {
  // ------------------------------------------------------------------ checkout (UC-06)
  /**
   * Creates ONE order per seller (BR-5), reserves the stock (REQ-20) and starts the payment.
   * Everything happens in a single database transaction (NFR-S2): either all orders exist or none.
   */
  async placeOrders(buyer, body) {
    const method = body.paymentMethod;
    if (!['card', 'cod'].includes(method)) throw new ValidationError('Choose a payment method.', { paymentMethod: 'Choose a payment method.' });

    let newAddress = null;
    let existingAddressId = null;
    if (body.addressId && body.addressId !== 'new') {
      const owned = (await addressRepository.forUser(buyer.id)).find((a) => a.id === Number(body.addressId));
      if (!owned) throw new ForbiddenError('Invalid delivery address.');
      existingAddressId = owned.id;
    } else {
      const { errors, values } = validateAddress(body);
      if (Object.keys(errors).length) throw new ValidationError('Please correct the delivery address.', errors);
      newAddress = values;
    }

    const strategy = PaymentStrategyFactory.create(method); // FACTORY -> STRATEGY
    const payment = strategy.initiate();
    const now = new Date();

    const result = await db.withTransaction(async (conn) => {
      const items = await cartRepository.items(buyer.id, conn);
      if (!items.length) throw new ValidationError('Your cart is empty.');

      // Lock every listing row, then re-check availability against the *current* stock.
      const locked = [];
      for (const it of items) {
        const listing = await listingRepository.lockById(it.listing_id, conn);
        if (!listing || listing.status !== 'active') throw new ValidationError(`"${it.title}" is no longer available. Remove it from your cart.`);
        if (listing.seller_id === buyer.id) throw new ForbiddenError('You cannot buy your own listing.');
        if (it.quantity > listing.quantity) {
          throw new ValidationError(`Only ${listing.quantity} cop${listing.quantity === 1 ? 'y' : 'ies'} of "${it.title}" left. Reduce the quantity in your cart.`);
        }
        locked.push({ cartItem: it, listing });
      }

      const addressId = existingAddressId || await addressRepository.create(buyer.id, newAddress, conn);

      // Group the cart lines by seller.
      const bySeller = new Map();
      for (const l of locked) {
        if (!bySeller.has(l.listing.seller_id)) bySeller.set(l.listing.seller_id, []);
        bySeller.get(l.listing.seller_id).push(l);
      }
      const grandTotal = round2([...bySeller.values()].reduce(
        (sum, lines) => sum + lines.reduce((s, l) => s + l.listing.price * l.cartItem.quantity, 0) + config.deliveryFee, 0));

      const checkoutId = await orderRepository.createCheckout(
        { buyerId: buyer.id, addressId, method, total: grandTotal, gatewayRef: payment.gatewayRef }, conn);

      const orderIds = [];
      for (const [sellerId, lines] of bySeller) {
        const subtotal = round2(lines.reduce((s, l) => s + l.listing.price * l.cartItem.quantity, 0));
        const total = round2(subtotal + config.deliveryFee);
        // For COD the seller's 48 h confirmation window starts now; for cards it starts when payment succeeds.
        const confirmDeadline = payment.paymentStatus === 'cod_pending' ? hoursFrom(now, config.confirmWindowHours) : null;
        const orderId = await orderRepository.createOrder({
          checkoutId, buyerId: buyer.id, sellerId, subtotal, deliveryFee: config.deliveryFee, total, placedAt: now, confirmDeadline }, conn);
        await orderRepository.createPayment({ orderId, method, amount: total, status: payment.paymentStatus }, conn);
        for (const l of lines) {
          await orderRepository.addItem({
            orderId, listingId: l.listing.id, title: l.listing.title, unitPrice: l.listing.price, quantity: l.cartItem.quantity }, conn);
          const left = l.listing.quantity - l.cartItem.quantity;       // reserve stock
          await listingRepository.setQuantity(l.listing.id, left, left === 0 ? 'sold_out' : 'active', conn); // REQ-10
        }
        orderIds.push(orderId);
      }
      await cartRepository.clear(buyer.id, conn);
      return { checkoutId, orderIds };
    });

    if (payment.paymentStatus === 'cod_pending') {
      for (const id of result.orderIds) await this._announcePlaced(id, buyer.id);
    }
    return { ...result, redirectUrl: payment.redirectUrl };
  }

  async _announcePlaced(orderId, actorId) {
    const o = await orderRepository.findDetailed(orderId);
    await events.publish('order.placed', {
      actorId, orderId, sellerEmail: o.seller_email, deadline: o.confirm_deadline ? new Date(o.confirm_deadline).toISOString() : '',
      summary: `Order #${orderId} placed (${o.payment_method})` });
  }

  // ------------------------------------------------------------------ payment result (UC-07)
  /**
   * Called when the gateway reports the result. The HMAC signature is verified first (SRS 3.4).
   * Idempotent: a repeated callback does nothing.
   */
  async handleGatewayCallback(gatewayRef, result, signature) {
    if (!['success', 'failure'].includes(result) || !SandboxCardGatewayStrategy.verify(gatewayRef, result, signature)) {
      throw new ForbiddenError('Invalid payment signature.');
    }
    const checkout = await orderRepository.findCheckoutByRef(gatewayRef);
    if (!checkout) throw new NotFoundError('Unknown payment reference.');

    const now = new Date();
    const outcome = await db.withTransaction(async (conn) => {
      const orders = await orderRepository.byCheckout(checkout.id, conn);
      if (!orders.length || orders.some((o) => o.payment_status !== 'pending')) return { changed: false, orders };
      for (const o of orders) {
        if (result === 'success') {
          await orderRepository.setPaymentStatus(o.id, 'paid', null, conn);
          await orderRepository.update(o.id, { confirm_deadline: hoursFrom(now, config.confirmWindowHours) }, conn);
        } else {
          await orderRepository.setPaymentStatus(o.id, 'failed', null, conn);
          await this._cancelInside(o.id, 'system', 'Payment failed', conn, { skipRefund: true });
          // Put the books back in the cart so the buyer can retry (REQ: "offers a retry").
          for (const it of await orderRepository.items(o.id, conn)) {
            const listing = await listingRepository.findById(it.listing_id, conn);
            if (listing && listing.status === 'active' && listing.quantity >= 1) {
              await cartRepository.setQuantity(checkout.buyer_id, it.listing_id, Math.min(it.quantity, listing.quantity), conn);
            }
          }
        }
      }
      return { changed: true, orders };
    });

    if (outcome.changed) {
      if (result === 'success') for (const o of outcome.orders) await this._announcePlaced(o.id, checkout.buyer_id);
      else await events.publish('payment.failed', { actorId: checkout.buyer_id, summary: `Payment failed for checkout #${checkout.id}` });
    }
    return { success: result === 'success', checkoutId: checkout.id, alreadyProcessed: !outcome.changed };
  }

  // ------------------------------------------------------------------ seller actions (UC-13)
  async _sellerOrder(seller, orderId) {
    const order = await orderRepository.findDetailed(orderId);
    if (!order) throw new NotFoundError('Order not found.');
    if (order.seller_id !== seller.id) throw new ForbiddenError('This order belongs to another seller.');
    return order;
  }

  async confirm(seller, orderId) {
    const order = await this._sellerOrder(seller, orderId);
    if (order.status !== 'placed' || !['paid', 'cod_pending'].includes(order.payment_status)) {
      throw new AppError('Only newly placed, valid orders can be confirmed.', 409);
    }
    await orderRepository.update(orderId, { status: 'confirmed', confirmed_at: new Date() });
    await events.publish('order.confirmed', { actorId: seller.id, orderId, buyerEmail: order.buyer_email, summary: `Order #${orderId} confirmed` });
  }

  async reject(seller, orderId, reason) {
    const order = await this._sellerOrder(seller, orderId);
    if (order.status !== 'placed') throw new AppError('Only newly placed orders can be rejected.', 409);
    const text = String(reason || '').trim() || 'Rejected by the seller';
    await this.cancelByActor(orderId, 'seller', text.slice(0, 200));
  }

  /** REQ-23 / business rule: courier and tracking details are mandatory. */
  async ship(seller, orderId, body) {
    const order = await this._sellerOrder(seller, orderId);
    const { errors, values } = validateShipping(body);
    if (Object.keys(errors).length) throw new ValidationError('Courier name and tracking number are required.', errors);
    if (order.status !== 'confirmed') throw new AppError('Confirm the order before shipping it.', 409);
    await orderRepository.update(orderId, {
      status: 'shipped', courier_name: values.courier, tracking_number: values.tracking, shipped_at: new Date() });
    await events.publish('order.shipped', {
      actorId: seller.id, orderId, buyerEmail: order.buyer_email, courier: values.courier, tracking: values.tracking,
      summary: `Order #${orderId} shipped via ${values.courier}` });
  }

  // ------------------------------------------------------------------ buyer actions (UC-08..10)
  async _buyerOrder(buyer, orderId) {
    const order = await orderRepository.findDetailed(orderId);
    if (!order) throw new NotFoundError('Order not found.');
    if (order.buyer_id !== buyer.id) throw new ForbiddenError('This order belongs to another user.');
    return order;
  }

  async getForBuyer(buyer, orderId) {
    const order = await this._buyerOrder(buyer, orderId);
    order.items = await orderRepository.items(orderId);
    return order;
  }

  async getForSeller(seller, orderId) {
    const order = await this._sellerOrder(seller, orderId);
    order.items = await orderRepository.items(orderId);
    return order;
  }

  /** UC-09 / REQ-25: only before the order is shipped. */
  async cancelByBuyer(buyer, orderId, reason) {
    const order = await this._buyerOrder(buyer, orderId);
    if (!['placed', 'confirmed'].includes(order.status)) {
      throw new AppError(order.status === 'cancelled' ? 'This order is already cancelled.' : 'An order cannot be cancelled after it has been shipped.', 409);
    }
    await this.cancelByActor(orderId, 'buyer', String(reason || '').trim().slice(0, 200) || 'Cancelled by the buyer');
  }

  /** UC-10 / REQ-26: delivery confirmation completes the order. */
  async confirmDelivery(buyer, orderId) {
    const order = await this._buyerOrder(buyer, orderId);
    if (order.status !== 'shipped') throw new AppError('Only shipped orders can be confirmed as delivered.', 409);
    await db.withTransaction(async (conn) => {
      await orderRepository.update(orderId, { status: 'completed', delivered_at: new Date() }, conn);
      if (order.payment_status === 'cod_pending') await orderRepository.setPaymentStatus(orderId, 'cod_collected', null, conn);
    });
    await events.publish('order.completed', { actorId: buyer.id, orderId, sellerEmail: order.seller_email, summary: `Order #${orderId} completed` });
  }

  // ------------------------------------------------------------------ cancellation core (BR-6)
  async cancelByActor(orderId, by, reason) {
    await db.withTransaction((conn) => this._cancelInside(orderId, by, reason, conn));
    const o = await orderRepository.findDetailed(orderId);
    await events.publish('order.cancelled', {
      actorId: null, orderId, buyerEmail: o.buyer_email, reason, summary: `Order #${orderId} cancelled by ${by}: ${reason}` });
  }

  /**
   * Cancels an unshipped order inside an existing transaction: restores stock, refunds an online payment.
   * The order row is locked first so two simultaneous cancellations cannot restore stock twice.
   */
  async _cancelInside(orderId, by, reason, conn, { skipRefund = false } = {}) {
    const order = await orderRepository.lockById(orderId, conn);
    if (!order) throw new NotFoundError('Order not found.');
    if (!['placed', 'confirmed'].includes(order.status)) throw new AppError('This order can no longer be cancelled.', 409);

    for (const it of await orderRepository.items(orderId, conn)) {
      const listing = await listingRepository.lockById(it.listing_id, conn);
      const restored = listing.quantity + it.quantity;
      await listingRepository.setQuantity(it.listing_id, restored, listing.status === 'sold_out' ? 'active' : listing.status, conn);
    }
    if (!skipRefund) {
      const detailed = await orderRepository.findDetailed(orderId, conn);
      if (detailed.payment_status === 'paid') {
        const refund = PaymentStrategyFactory.create(detailed.payment_method).refund();
        if (refund.refunded) await orderRepository.setPaymentStatus(orderId, 'refunded', refund.refundRef, conn);
      }
    }
    await orderRepository.update(orderId, { status: 'cancelled', cancel_reason: reason, cancelled_by: by, cancelled_at: new Date() }, conn);
  }

  /**
   * BR-6: orders the seller did not confirm within 48 hours are cancelled automatically.
   * `now` is a parameter so the rule can be tested without waiting two days.
   */
  async cancelOverdueOrders(now = new Date()) {
    const overdue = await orderRepository.overdue(now);
    let cancelled = 0;
    for (const { id } of overdue) {
      try {
        await this.cancelByActor(id, 'system', 'Seller did not confirm within 48 hours');
        cancelled += 1;
      } catch (e) {
        console.error(`[auto-cancel] order ${id}:`, e.message);
      }
    }
    return cancelled;
  }
}

module.exports = new OrderService();
