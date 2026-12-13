const router = require('express').Router();
const c = require('../controllers/adminController');
const { asyncHandler: h, requireAdmin } = require('../middleware');

router.use(requireAdmin); // BR-7: only administrators; every request is checked

router.get('/', h(c.dashboard));
router.get('/listings/pending', h(c.pending));
router.get('/listings', h(c.listings));
router.post('/listings/:id/approve', h(c.approve));
router.post('/listings/:id/reject', h(c.reject));
router.post('/listings/:id/remove', h(c.removeListing));

router.get('/users', h(c.users));
router.post('/users/:id/suspend', h(c.suspend));
router.post('/users/:id/reactivate', h(c.reactivate));

router.get('/categories', h(c.categories));
router.post('/categories', h(c.addCategory));
router.post('/categories/:id/rename', h(c.renameCategory));
router.post('/categories/:id/toggle', h(c.toggleCategory));

router.get('/emails', h(c.emails));
router.post('/run-overdue-check', h(c.runOverdueCheck));

module.exports = router;
