const cartService = require('../services/CartService');
const orderService = require('../services/OrderService');
const orderRepository = require('../models/OrderRepository');
const { addressRepository } = require('../models/MiscRepositories');
const { SandboxCardGatewayStrategy } = require('../patterns/PaymentStrategies');
const { ValidationError, ForbiddenError, NotFoundError } = require('../utils/errors');
const config = require('../config');

const backTo = (req, res, fallback) => res.redirect(req.get('Referer') || fallback);

// ---------------------------------------------------------------- cart (UC-05)
exports.cart = async (req, res) => {
  const cart = await cartService.view(req.user);
  res.render('buyer/cart', { title: 'Your cart', ...cart });
};

exports.cartAdd = async (req, res) => {
  await cartService.add(req.user, Number(req.body.listingId), req.body.quantity || 1);
  req.flash('success', 'Added to your cart.');
  res.redirect(req.body.goto === 'cart' ? '/cart' : (req.get('Referer') || '/cart'));
};

exports.cartUpdate = async (req, res) => {
  await cartService.update(req.user, Number(req.body.listingId), req.body.quantity);
  res.redirect('/cart');
};

exports.cartRemove = async (req, res) => {
  await cartService.remove(req.user, Number(req.body.listingId));
  req.flash('info', 'Item removed from your cart.');
  res.redirect('/cart');
};

// ---------------------------------------------------------------- checkout (UC-06)
exports.checkoutForm = async (req, res) => {
  const cart = await cartService.view(req.user);
  if (!cart.items.length) { req.flash('warning', 'Your cart is empty.'); return res.redirect('/cart'); }
  if (!cart.canCheckout) { req.flash('danger', 'Some items in your cart are no longer available in the quantity you chose.'); return res.redirect('/cart'); }
  const sellers = new Set(cart.items.map((i) => i.seller_id)).size;
  const deliveryTotal = sellers * config.deliveryFee;
  res.render('buyer/checkout', {
    title: 'Checkout', ...cart, addresses: await addressRepository.forUser(req.user.id), sellers, deliveryTotal,
    grandTotal: cart.subtotal + deliveryTotal, errors: {}, values: {} });
};

exports.checkout = async (req, res) => {
  try {
    const result = await orderService.placeOrders(req.user, req.body);
    if (result.redirectUrl) return res.redirect(result.redirectUrl);
    req.flash('success', 'Order placed. You will pay the courier in cash on delivery.');
    res.redirect(`/payment/result/${result.checkoutId}`);
  } catch (e) {
    if (!(e instanceof ValidationError) || !e.fields) throw e;
    const cart = await cartService.view(req.user);
    const sellers = new Set(cart.items.map((i) => i.seller_id)).size;
    res.status(422).render('buyer/checkout', {
      title: 'Checkout', ...cart, addresses: await addressRepository.forUser(req.user.id), sellers,
      deliveryTotal: sellers * config.deliveryFee, grandTotal: cart.subtotal + sellers * config.deliveryFee,
      errors: e.fields, values: req.body });
  }
};

// ---------------------------------------------------------------- sandbox payment gateway (UC-07)
async function ownCheckout(req) {
  const checkout = await orderRepository.findCheckoutByRef(req.params.ref);
  if (!checkout) throw new NotFoundError('Unknown payment reference.');
  if (checkout.buyer_id !== req.user.id) throw new ForbiddenError('This payment belongs to another user.');
  return checkout;
}

exports.gatewayPage = async (req, res) => {
  const checkout = await ownCheckout(req);
  const orders = await orderRepository.byCheckout(checkout.id);
  res.render('buyer/gateway', { title: 'Sandbox payment gateway', checkout, orders, pending: orders.every((o) => o.payment_status === 'pending') });
};

exports.gatewayPay = async (req, res) => {
  const checkout = await ownCheckout(req);
  const result = req.body.result === 'success' ? 'success' : 'failure';
  // The sandbox gateway signs its result exactly as a real gateway would sign a webhook.
  await orderService.handleGatewayCallback(req.params.ref, result, SandboxCardGatewayStrategy.sign(req.params.ref, result));
  res.redirect(`/payment/result/${checkout.id}`);
};

/** Server-to-server webhook (JSON). Rejects any call whose HMAC signature is wrong. */
exports.paymentCallback = async (req, res) => {
  const { ref, result, signature } = req.body || {};
  const out = await orderService.handleGatewayCallback(String(ref), String(result), signature);
  res.json({ ok: true, ...out });
};

exports.paymentResult = async (req, res) => {
  const checkout = await orderRepository.findCheckout(Number(req.params.checkoutId));
  if (!checkout) throw new NotFoundError('Checkout not found.');
  if (checkout.buyer_id !== req.user.id) throw new ForbiddenError('This checkout belongs to another user.');
  const orders = await orderRepository.byCheckout(checkout.id);
  const failed = orders.length > 0 && orders.every((o) => o.payment_status === 'failed');
  res.render('buyer/payment-result', { title: failed ? 'Payment failed' : 'Order confirmation', checkout, orders, failed });
};

// ---------------------------------------------------------------- order history and tracking (UC-08..10)
exports.orders = async (req, res) => {
  res.render('buyer/orders', { title: 'My orders', orders: await orderRepository.byBuyer(req.user.id) });
};

exports.orderDetail = async (req, res) => {
  const order = await orderService.getForBuyer(req.user, Number(req.params.id));
  res.render('buyer/order-detail', { title: `Order #${order.id}`, order });
};

exports.cancel = async (req, res) => {
  await orderService.cancelByBuyer(req.user, Number(req.params.id), req.body.reason);
  req.flash('success', 'Order cancelled. The stock was restored and any online payment is refunded.');
  res.redirect(`/orders/${req.params.id}`);
};

exports.confirmDelivery = async (req, res) => {
  await orderService.confirmDelivery(req.user, Number(req.params.id));
  req.flash('success', 'Thank you! The order is completed.');
  res.redirect(`/orders/${req.params.id}`);
};

exports.backTo = backTo;
