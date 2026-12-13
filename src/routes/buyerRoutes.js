const router = require('express').Router();
const c = require('../controllers/buyerController');
const { asyncHandler: h, requireLogin, requireTrader } = require('../middleware');

// Guests cannot buy (BR-1); administrators do not trade. Guards are applied per path so they never
// intercept other routers mounted at '/'.
const guard = [requireLogin, requireTrader];
for (const path of ['/cart', '/checkout', '/sandbox-gateway', '/payment', '/orders']) router.use(path, guard);

router.get('/cart', h(c.cart));
router.post('/cart/add', h(c.cartAdd));
router.post('/cart/update', h(c.cartUpdate));
router.post('/cart/remove', h(c.cartRemove));

router.get('/checkout', h(c.checkoutForm));
router.post('/checkout', h(c.checkout));

router.get('/sandbox-gateway/:ref', h(c.gatewayPage));
router.post('/sandbox-gateway/:ref', h(c.gatewayPay));
router.get('/payment/result/:checkoutId', h(c.paymentResult));

router.get('/orders', h(c.orders));
router.get('/orders/:id', h(c.orderDetail));
router.post('/orders/:id/cancel', h(c.cancel));
router.post('/orders/:id/confirm-delivery', h(c.confirmDelivery));

module.exports = router;
