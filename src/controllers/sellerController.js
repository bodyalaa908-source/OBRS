const listingRepository = require('../models/ListingRepository');
const categoryRepository = require('../models/CategoryRepository');
const orderRepository = require('../models/OrderRepository');
const listingService = require('../services/ListingService');
const orderService = require('../services/OrderService');
const { ValidationError, ForbiddenError, NotFoundError } = require('../utils/errors');
const { CONDITIONS, LANGUAGES } = require('../utils/validators');

const formData = async (extra) => ({
  categories: await categoryRepository.active(), conditions: CONDITIONS, languages: LANGUAGES, errors: {}, values: {}, ...extra });

exports.dashboard = async (req, res) => {
  const listings = await listingRepository.findBySeller(req.user.id);
  const orders = await orderRepository.bySeller(req.user.id);
  const count = (arr, k, v) => arr.filter((x) => x[k] === v).length;
  res.render('seller/dashboard', {
    title: 'Seller dashboard',
    stats: {
      active: count(listings, 'status', 'active'), pending: count(listings, 'status', 'pending'),
      rejected: count(listings, 'status', 'rejected'), toConfirm: count(orders, 'status', 'placed'),
      toShip: count(orders, 'status', 'confirmed'), sold: orders.filter((o) => o.status === 'completed').reduce((s, o) => s + Number(o.subtotal), 0),
    },
    recentOrders: orders.slice(0, 5) });
};

exports.listings = async (req, res) => {
  res.render('seller/listings', { title: 'My listings', listings: await listingRepository.findBySeller(req.user.id) });
};

exports.newForm = async (req, res) => {
  res.render('seller/listing-form', await formData({ title: 'Create listing', listing: null, mode: 'create' }));
};

exports.create = async (req, res) => {
  try {
    if (req.uploadError) throw new ValidationError(req.uploadError, { photo: req.uploadError });
    await listingService.create(req.user, req.body, req.file);
    req.flash('success', 'Listing submitted. It stays Pending until an administrator approves it.');
    res.redirect('/seller/listings');
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    const errors = { ...(e.fields || {}) };
    if (req.uploadError) errors.photo = req.uploadError;
    res.status(422).render('seller/listing-form', await formData({ title: 'Create listing', listing: null, mode: 'create', errors, values: req.body }));
  }
};

async function ownListing(req) {
  const listing = await listingRepository.findById(Number(req.params.id));
  if (!listing || listing.status === 'removed') throw new NotFoundError('Listing not found.');
  if (listing.seller_id !== req.user.id) throw new ForbiddenError('You can only manage your own listings.');
  return listing;
}

exports.editForm = async (req, res) => {
  const listing = await ownListing(req);
  res.render('seller/listing-form', await formData({
    title: 'Edit listing', listing, mode: 'edit', locked: await listingRepository.hasOpenOrders(listing.id),
    values: { ...listing, condition: listing.condition_grade, categoryId: listing.category_id } }));
};

exports.update = async (req, res) => {
  const listing = await ownListing(req);
  try {
    if (req.uploadError) throw new ValidationError(req.uploadError, { photo: req.uploadError });
    await listingService.update(req.user, listing.id, req.body, req.file);
    req.flash('success', 'Listing updated and sent for re-approval.');
    res.redirect('/seller/listings');
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    res.status(422).render('seller/listing-form', await formData({
      title: 'Edit listing', listing, mode: 'edit', errors: e.fields || {}, values: req.body }));
  }
};

exports.unpublish = async (req, res) => { await listingService.unpublish(req.user, Number(req.params.id)); req.flash('info', 'Listing unpublished.'); res.redirect('/seller/listings'); };
exports.republish = async (req, res) => { await listingService.republish(req.user, Number(req.params.id)); req.flash('success', 'Listing is visible again.'); res.redirect('/seller/listings'); };
exports.remove = async (req, res) => { await listingService.remove(req.user, Number(req.params.id)); req.flash('info', 'Listing deleted.'); res.redirect('/seller/listings'); };

// ---------------------------------------------------------------- incoming orders (UC-13)
exports.orders = async (req, res) => {
  const status = ['placed', 'confirmed', 'shipped', 'completed', 'cancelled'].includes(req.query.status) ? req.query.status : '';
  const orders = await orderRepository.bySeller(req.user.id, status);
  for (const o of orders) o.items = await orderRepository.items(o.id);
  res.render('seller/orders', { title: 'Incoming orders', orders, status });
};

exports.confirm = async (req, res) => { await orderService.confirm(req.user, Number(req.params.id)); req.flash('success', 'Order confirmed. Please ship it and enter the tracking details.'); res.redirect('/seller/orders'); };
exports.reject = async (req, res) => { await orderService.reject(req.user, Number(req.params.id), req.body.reason); req.flash('info', 'Order rejected and the stock restored.'); res.redirect('/seller/orders'); };

exports.ship = async (req, res) => {
  try {
    await orderService.ship(req.user, Number(req.params.id), req.body);
    req.flash('success', 'Order marked as shipped.');
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    req.flash('danger', Object.values(e.fields || {}).join(' ') || e.message);
  }
  res.redirect('/seller/orders');
};
