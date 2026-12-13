const userRepository = require('../models/UserRepository');
const categoryRepository = require('../models/CategoryRepository');
const listingRepository = require('../models/ListingRepository');
const orderRepository = require('../models/OrderRepository');
const { emailLogRepository } = require('../models/MiscRepositories');
const listingService = require('../services/ListingService');
const adminService = require('../services/AdminService');
const orderService = require('../services/OrderService');
const { ValidationError } = require('../utils/errors');

exports.dashboard = async (req, res) => {
  res.render('admin/dashboard', { title: 'Administrator dashboard', ...(await adminService.dashboard()), recentOrders: await orderRepository.recent(6) });
};

exports.pending = async (req, res) => {
  res.render('admin/pending', { title: 'Pending listings', listings: await listingRepository.findByStatus('pending') });
};

exports.listings = async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const status = ['pending', 'active', 'rejected', 'unpublished', 'sold_out', 'removed'].includes(req.query.status) ? req.query.status : '';
  res.render('admin/listings', { title: 'Listing moderation', listings: await listingRepository.adminSearch({ q, status }), q, status });
};

exports.approve = async (req, res) => { await listingService.approve(req.user, Number(req.params.id)); req.flash('success', 'Listing approved and published.'); res.redirect(req.get('Referer') || '/admin/listings/pending'); };

exports.reject = async (req, res) => {
  try {
    await listingService.reject(req.user, Number(req.params.id), req.body.reason);
    req.flash('info', 'Listing rejected. The seller can see the reason.');
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    req.flash('danger', e.message);
  }
  res.redirect('/admin/listings/pending');
};

exports.removeListing = async (req, res) => { await listingService.adminRemove(req.user, Number(req.params.id)); req.flash('info', 'Listing removed.'); res.redirect(req.get('Referer') || '/admin/listings'); };

exports.users = async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const status = ['pending', 'active', 'suspended'].includes(req.query.status) ? req.query.status : '';
  res.render('admin/users', { title: 'User management', users: await userRepository.search(q, status), q, status });
};

exports.suspend = async (req, res) => { await adminService.suspendUser(req.user, Number(req.params.id)); req.flash('success', 'User suspended. They can no longer log in.'); res.redirect(req.get('Referer') || '/admin/users'); };
exports.reactivate = async (req, res) => { await adminService.reactivateUser(req.user, Number(req.params.id)); req.flash('success', 'User reactivated.'); res.redirect(req.get('Referer') || '/admin/users'); };

exports.categories = async (req, res) => {
  res.render('admin/categories', { title: 'Category management', categories: await categoryRepository.all() });
};

exports.addCategory = async (req, res) => {
  try { await adminService.addCategory(req.body.name); req.flash('success', 'Category added.'); }
  catch (e) { if (!(e instanceof ValidationError)) throw e; req.flash('danger', e.message); }
  res.redirect('/admin/categories');
};

exports.renameCategory = async (req, res) => {
  try { await adminService.renameCategory(Number(req.params.id), req.body.name); req.flash('success', 'Category renamed.'); }
  catch (e) { if (!(e instanceof ValidationError)) throw e; req.flash('danger', e.message); }
  res.redirect('/admin/categories');
};

exports.toggleCategory = async (req, res) => {
  await adminService.setCategoryActive(Number(req.params.id), req.body.active === '1');
  req.flash('info', req.body.active === '1' ? 'Category enabled.' : 'Category disabled. Existing listings are hidden from browsing.');
  res.redirect('/admin/categories');
};

exports.emails = async (req, res) => {
  res.render('admin/emails', { title: 'E-mail outbox', emails: await emailLogRepository.latest(30) });
};

exports.runOverdueCheck = async (req, res) => {
  const n = await orderService.cancelOverdueOrders();
  req.flash('info', n ? `${n} overdue order(s) were cancelled and their stock restored.` : 'No overdue orders found.');
  res.redirect('/admin');
};
