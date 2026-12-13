const config = require('../config');
const listingRepository = require('../models/ListingRepository');
const categoryRepository = require('../models/CategoryRepository');
const authService = require('../services/AuthService');
const { ValidationError, NotFoundError, AppError } = require('../utils/errors');
const { CONDITIONS } = require('../utils/validators');

const baseUrl = (req) => `${req.protocol}://${req.get('host')}`;
const safeNext = (n) => (typeof n === 'string' && /^\/(?!\/)/.test(n) ? n : '/');

exports.home = async (req, res) => {
  const [latest, categories] = await Promise.all([listingRepository.latestActive(8), categoryRepository.active()]);
  res.render('home', { title: 'Home', latest, categories });
};

/** UC-03 Search and Browse (REQ-11..14) */
exports.catalog = async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const categoryId = Number(req.query.category) || null;
  const toPrice = (v) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) && Number(v) >= 0 ? Number(v) : null);
  let minPrice = toPrice(req.query.minPrice);
  let maxPrice = toPrice(req.query.maxPrice);
  let filterError = null;
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    filterError = 'Minimum price cannot be greater than the maximum price.';
    minPrice = null; maxPrice = null;
  }
  const condition = CONDITIONS.includes(req.query.condition) ? req.query.condition : '';
  const language = String(req.query.language || '').slice(0, 30);
  const sort = ['newest', 'price_asc', 'price_desc'].includes(req.query.sort) ? req.query.sort : 'newest';
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);

  const { rows, total } = await listingRepository.search({
    q, categoryId, minPrice, maxPrice, condition, language, sort, page, pageSize: config.pageSize });
  const [categories, languages] = await Promise.all([categoryRepository.active(), listingRepository.languages()]);
  res.render('catalog', {
    title: 'Browse Books', listings: rows, total, page, pages: Math.max(1, Math.ceil(total / config.pageSize)),
    categories, languages, conditions: CONDITIONS, filterError,
    f: { q, category: categoryId || '', minPrice: minPrice ?? '', maxPrice: maxPrice ?? '', condition, language, sort },
  });
};

/** UC-04 View Book Details (REQ-15). Non-active listings are visible only to their seller or an administrator. */
exports.bookDetails = async (req, res) => {
  const listing = await listingRepository.findDetailed(Number(req.params.id));
  const canSee = listing && (listing.status === 'active' || (req.user && (req.user.id === listing.seller_id || req.user.role === 'admin')));
  if (!canSee) throw new NotFoundError('This book is not available.');
  res.render('book', { title: listing.title, listing });
};

exports.help = (req, res) => res.render('help', { title: 'Help' });

exports.setLanguage = (req, res) => {
  req.session.lang = req.params.code === 'ar' ? 'ar' : 'en';
  res.redirect(req.get('Referer') || '/');
};

// ---------------------------------------------------------------- authentication
exports.registerForm = (req, res) => res.render('register', { title: 'Register', errors: {}, values: {} });

exports.register = async (req, res) => {
  try {
    const { verifyUrl } = await authService.register(req.body, baseUrl(req));
    res.render('register-done', { title: 'Check your e-mail', email: String(req.body.email).trim().toLowerCase(), verifyUrl: config.showDevLinks ? verifyUrl : null });
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    const { password, confirmPassword, ...values } = req.body;
    res.status(422).render('register', { title: 'Register', errors: e.fields || {}, values });
  }
};

exports.verify = async (req, res) => {
  try {
    await authService.verify(req.params.token);
    req.flash('success', 'Your account is active. You can log in now.');
    res.redirect('/login');
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    res.status(e.status).render('verify-failed', { title: 'Verification', message: e.message, expired: e.status === 410 });
  }
};

exports.resendForm = (req, res) => res.render('resend', { title: 'Resend verification', verifyUrl: null, sent: false });

exports.resend = async (req, res) => {
  const url = await authService.resendVerification(req.body.email, baseUrl(req));
  // Same answer whether or not the account exists (no account enumeration).
  res.render('resend', { title: 'Resend verification', sent: true, verifyUrl: config.showDevLinks ? url : null });
};

exports.loginForm = (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('login', { title: 'Log in', error: null, email: '', next: safeNext(req.query.next) });
};

exports.login = async (req, res) => {
  try {
    const user = await authService.login(req.body.email, req.body.password);
    const target = user.role === 'admin' && safeNext(req.body.next) === '/' ? '/admin' : safeNext(req.body.next);
    req.session.regenerate((err) => { // new session id on login (session fixation protection)
      if (err) throw err;
      req.session.userId = user.id;
      req.session.flash = { type: 'success', message: `Welcome back, ${user.full_name}.` };
      res.redirect(target);
    });
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    res.status(e.status).render('login', { title: 'Log in', error: e.message, email: String(req.body.email || ''), next: safeNext(req.body.next) });
  }
};

exports.logout = (req, res) => {
  req.session.destroy(() => res.redirect('/'));
};
