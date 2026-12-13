const router = require('express').Router();
const c = require('../controllers/sellerController');
const { asyncHandler: h, requireLogin, requireTrader, uploadPhoto } = require('../middleware');

router.use(requireLogin, requireTrader);

router.get('/', h(c.dashboard));
router.get('/listings', h(c.listings));
router.get('/listings/new', h(c.newForm));
router.post('/listings', uploadPhoto, h(c.create));
router.get('/listings/:id/edit', h(c.editForm));
router.post('/listings/:id', uploadPhoto, h(c.update));
router.post('/listings/:id/unpublish', h(c.unpublish));
router.post('/listings/:id/republish', h(c.republish));
router.post('/listings/:id/delete', h(c.remove));

router.get('/orders', h(c.orders));
router.post('/orders/:id/confirm', h(c.confirm));
router.post('/orders/:id/reject', h(c.reject));
router.post('/orders/:id/ship', h(c.ship));

module.exports = router;
