const bcrypt = require('bcrypt');
const crypto = require('crypto');
const config = require('../config');
const userRepository = require('../models/UserRepository');
const events = require('../patterns/EventPublisher');
const { validateRegistration } = require('../utils/validators');
const { ValidationError, AppError, NotFoundError } = require('../utils/errors');

const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', config.bcryptRounds);
const TOKEN_HOURS = 24;

class AuthService {
  /** UC-01 Register: validates, hashes the password with bcrypt, stores a pending account, "sends" the e-mail. */
  async register(body, baseUrl) {
    const { errors, values } = validateRegistration(body);
    if (!errors.email && await userRepository.findByEmail(values.email)) errors.email = 'This e-mail is already registered.';
    if (!errors.mobile && await userRepository.findByMobile(values.mobile)) errors.mobile = 'This mobile number is already registered.';
    if (Object.keys(errors).length) throw new ValidationError('Please correct the highlighted fields.', errors);

    const passwordHash = await bcrypt.hash(values.password, config.bcryptRounds);
    const token = crypto.randomBytes(32).toString('hex');
    const tokenExpiresAt = new Date(Date.now() + TOKEN_HOURS * 3600 * 1000);
    let id;
    try {
      id = await userRepository.create({ ...values, passwordHash, token, tokenExpiresAt });
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') throw new ValidationError('E-mail or mobile number already registered.', { email: 'Already registered.' });
      throw e;
    }
    const verifyUrl = `${baseUrl}/verify/${token}`;
    await events.publish('user.registered', {
      actorId: id, email: values.email, fullName: values.fullName, verifyUrl, summary: `User registered: ${values.email}` });
    return { userId: id, verifyUrl };
  }

  async verify(token) {
    const user = typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) ? await userRepository.findByToken(token) : null;
    if (!user) throw new NotFoundError('This verification link is invalid or was already used.');
    if (user.token_expires_at && new Date(user.token_expires_at) < new Date()) {
      throw new AppError('This verification link has expired. Request a new one.', 410);
    }
    await userRepository.activate(user.id);
    return user;
  }

  /** Issue a new verification link (alternative flow 5a of UC-01). Returns null when nothing was sent. */
  async resendVerification(email, baseUrl) {
    const user = await userRepository.findByEmail(String(email || '').trim().toLowerCase());
    if (!user || user.status !== 'pending') return null;
    const token = crypto.randomBytes(32).toString('hex');
    await userRepository.setToken(user.id, token, new Date(Date.now() + TOKEN_HOURS * 3600 * 1000));
    const verifyUrl = `${baseUrl}/verify/${token}`;
    await events.publish('user.registered', {
      actorId: user.id, email: user.email, fullName: user.full_name, verifyUrl, summary: `Verification re-sent: ${user.email}` });
    return verifyUrl;
  }

  /** UC-02 Log in. The error message is identical for unknown e-mail and wrong password. */
  async login(email, password) {
    const user = await userRepository.findByEmail(String(email || '').trim().toLowerCase());
    const ok = await bcrypt.compare(String(password || ''), user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) throw new AppError('Invalid e-mail or password.', 401);
    if (user.status === 'pending') throw new AppError('Please verify your e-mail address first. Check your inbox for the link.', 403);
    if (user.status === 'suspended') throw new AppError('Your account has been suspended. Contact the administrator.', 403);
    return user;
  }
}

module.exports = new AuthService();
