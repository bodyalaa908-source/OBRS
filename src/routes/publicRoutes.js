const router = require('express').Router();
const c = require('../controllers/publicController');
const b = require('../controllers/buyerController');
const { asyncHandler: h } = require('../middleware');

router.get('/', h(c.home));
router.get('/books', h(c.catalog));
router.get('/books/:id', h(c.bookDetails));
router.get('/help', c.help);
router.get('/lang/:code', c.setLanguage);

router.get('/register', c.registerForm);
router.post('/register', h(c.register));
router.get('/verify/:token', h(c.verify));
router.get('/resend-verification', c.resendForm);
router.post('/resend-verification', h(c.resend));
router.get('/login', c.loginForm);
router.post('/login', h(c.login));
router.post('/logout', c.logout);

// Server-to-server payment webhook (no session; protected by an HMAC signature)
router.post('/payments/callback', h(b.paymentCallback));

module.exports = router;
