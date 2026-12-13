# OBRS – Online Book Reselling System
Egyptian Chinese University – FCIS – CSC3201 Software Engineering (Phase 2). Group #: ___  Members: ___

A marketplace for second-hand books: browse/search, sell (admin-approved), cart, checkout with one order per seller, sandbox card payment or cash on delivery, courier tracking, 48-hour seller confirmation rule, admin moderation.

**Stack:** HTML, CSS, Bootstrap 5, vanilla JS, EJS · Node.js + Express · MySQL (mysql2, plain SQL) · express-session + bcrypt · Jest + Supertest · PlantUML · Git/GitHub. MVC with a service layer; patterns: Singleton, Repository, Strategy/Factory, Observer.

## Install (Windows + XAMPP)
1. Install Node.js 18+ (nodejs.org) and XAMPP. In XAMPP Control Panel click **Start** next to MySQL.
2. In a terminal inside this folder: `npm install`
3. Copy `.env.example` to `.env` (XAMPP default: user `root`, empty password). Change `SESSION_SECRET` and `PAYMENT_SECRET` to any long random text.
4. `npm run db:setup` (creates database `obrs` and tables) then `npm run db:seed` (demo data). `npm run db:reset` wipes and recreates everything.
5. `npm start` → http://localhost:3000

## Demo accounts
| Role | E-mail | Password |
|---|---|---|
| Admin | admin@obrs.test | Admin@123 |
| Sellers | ahmed@obrs.test, mona@obrs.test | Test@1234 |
| Buyers | sara@obrs.test, omar@obrs.test | Test@1234 |

(Demo data only; change before any real deployment.) With `DEV_SHOW_LINKS=true` the e-mail verification link is shown on screen; all "e-mails" are visible under Admin → E-mail outbox.

## Tests
Tests use a separate database `obrs_test` that is created and wiped automatically (see `tests/env.js`). Run `npm test` – 117 tests.

## Folder structure
`src/config` (DB singleton) · `src/models` (repositories) · `src/services` (business rules) · `src/controllers` · `src/routes` · `src/middleware` · `src/patterns` · `src/views` (EJS) · `public` (css/js) · `database` (SQL, setup, seed) · `tests`.

## Limitations
Sandbox payment (no real gateway, no card data anywhere); e-mails go to an outbox table (no SMTP); in-memory sessions; Arabic partly translated; HTTPS must come from the host.
