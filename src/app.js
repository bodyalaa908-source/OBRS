// Express application (exported without listening so Supertest can use it).
const path = require('path');
const express = require('express');
const session = require('express-session');
const config = require('./config');
const mw = require('./middleware');
const events = require('./patterns/EventPublisher');
const { EmailNotificationObserver, ActivityLogObserver } = require('./patterns/observers');
const { AppError } = require('./utils/errors');

// Register the Observer pattern subscribers once.
events.clear();
events.subscribe(new EmailNotificationObserver());
events.subscribe(new ActivityLogObserver());

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');

// Static files: our assets and Bootstrap 5 served locally from node_modules (works offline).
app.use('/vendor/bootstrap', express.static(path.join(__dirname, '../node_modules/bootstrap/dist')));
app.use('/vendor/bootstrap-icons', express.static(path.join(__dirname, '../node_modules/bootstrap-icons/font')));
app.use(express.static(path.join(__dirname, '../public')));

app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(express.json({ limit: '100kb' }));

app.use((req, res, next) => { // basic security headers
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  next();
});

app.use(session({
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: config.isProduction, maxAge: 2 * 60 * 60 * 1000 },
}));
app.use(mw.flash);
app.use(mw.csrf);
app.use(mw.asyncHandler(mw.loadUser));
app.use(mw.i18n);

app.use('/', require('./routes/publicRoutes'));
app.use('/', require('./routes/buyerRoutes'));
app.use('/seller', require('./routes/sellerRoutes'));
app.use('/admin', require('./routes/adminRoutes'));

app.use((req, res) => res.status(404).render('errors/error', { title: 'Page not found', status: 404, message: 'The page you are looking for does not exist.' }));

// Central error handler.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  const safe = err instanceof AppError ? err.message : 'Something went wrong. Please try again.';
  // Authorization / missing-resource problems show an error page with the proper status code.
  const showPage = req.method === 'GET' || status === 403 || status === 404 || status >= 500;
  if (showPage) {
    return res.status(status).render('errors/error', { title: status === 403 ? 'Access denied' : 'Error', status, message: safe });
  }
  // Other failed form actions return to the previous page with a message.
  req.flash('danger', safe);
  return res.redirect(req.get('Referer') || '/');
});

module.exports = app;
