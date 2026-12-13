const crypto = require('crypto');
const path = require('path');
const multer = require('multer');
const userRepository = require('../models/UserRepository');
const cartRepository = require('../models/CartRepository');
const { AppError, ForbiddenError } = require('../utils/errors');
const translations = require('../i18n');
const config = require('../config');

/** Loads the logged-in user from the database on EVERY request, so a suspension takes effect immediately. */
async function loadUser(req, res, next) {
  req.user = null;
  if (req.session.userId) {
    const user = await userRepository.findById(req.session.userId);
    if (user && user.status === 'active') {
      delete user.password_hash;
      req.user = user;
    } else {
      delete req.session.userId;
    }
  }
  res.locals.currentUser = req.user;
  res.locals.cartCount = req.user ? await cartRepository.count(req.user.id) : 0;
  next();
}

/** One-time messages that survive a redirect ("Listing created"). */
function flash(req, res, next) {
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  req.flash = (type, message) => { req.session.flash = { type, message }; };
  next();
}

/** CSRF protection (NFR-SEC4): every state-changing request must carry the session's secret token. */
function csrf(req, res, next) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(24).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.path === '/payments/callback') return next(); // server-to-server call, protected by an HMAC signature instead
  const sent = (req.body && req.body._csrf) || req.query._csrf || req.get('x-csrf-token');
  const a = Buffer.from(String(sent || ''));
  const b = Buffer.from(req.session.csrfToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return next(new ForbiddenError('Invalid or missing security token. Reload the page and try again.'));
  }
  next();
}

/** Language switch (English / Arabic with right-to-left layout) and view helpers. */
function i18n(req, res, next) {
  const lang = req.session.lang === 'ar' ? 'ar' : 'en';
  res.locals.lang = lang;
  res.locals.dir = lang === 'ar' ? 'rtl' : 'ltr';
  res.locals.t = (text) => (lang === 'ar' && translations.ar[text]) || text;
  res.locals.egp = (n) => `${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EGP`;
  res.locals.fmtDate = (d) => (d ? new Date(d).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '-');
  res.locals.config = { deliveryFee: config.deliveryFee };
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Coloured status badge for listings, orders, payments and users (output with <%- %>).
  res.locals.badge = (status) => `<span class="badge status-${esc(status)}">${esc(String(status).replace(/_/g, ' '))}</span>`;
  res.locals.hue = (id) => (Number(id) * 47) % 360; // stable colour for generated book covers
  next();
}

const requireLogin = (req, res, next) => {
  if (req.user) return next();
  req.flash('warning', 'Please log in to continue.');
  const next_ = req.method === 'GET' ? `?next=${encodeURIComponent(req.originalUrl)}` : '';
  return res.redirect(`/login${next_}`);
};

const requireAdmin = (req, res, next) => {
  if (!req.user) return requireLogin(req, res, next);
  if (req.user.role !== 'admin') return next(new ForbiddenError('Administrator access is required.'));
  next();
};

/** Administrators moderate; they do not trade. Keeps buyer/seller pages for normal users. */
const requireTrader = (req, res, next) => {
  if (req.user && req.user.role === 'admin') return next(new ForbiddenError('Administrators cannot buy or sell.'));
  next();
};

// ---- photo upload (REQ-6): only JPG/PNG/WEBP, max 2 MB, random file name ----
const storage = multer.diskStorage({
  destination: path.join(__dirname, '../../public/uploads'),
  filename: (req, file, cb) => cb(null, `${crypto.randomBytes(12).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
});
const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ok = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype) && /\.(jpe?g|png|webp)$/i.test(file.originalname);
    cb(ok ? null : new AppError('Photo must be a JPG, PNG or WEBP image.', 422), ok);
  },
}).single('photo');

function uploadPhoto(req, res, next) {
  upload(req, res, (err) => {
    if (!err) return next();
    req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'Photo must be 2 MB or smaller.' : err.message;
    next();
  });
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { loadUser, flash, csrf, i18n, requireLogin, requireAdmin, requireTrader, uploadPhoto, asyncHandler };
