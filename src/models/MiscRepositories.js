const BaseRepository = require('./BaseRepository');

class AddressRepository extends BaseRepository {
  constructor() { super('addresses'); }

  async create(userId, a, conn = null) {
    const r = await this.db.query(
      'INSERT INTO addresses (user_id, recipient, phone, street, city, governorate) VALUES (?,?,?,?,?,?)',
      [userId, a.recipient, a.phone, a.street, a.city, a.governorate], conn);
    return r.insertId;
  }

  async forUser(userId) {
    return this.db.query('SELECT * FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 5', [userId]);
  }
}

class EmailLogRepository extends BaseRepository {
  constructor() { super('email_log'); }

  async add(recipient, subject, body) {
    await this.db.query('INSERT INTO email_log (recipient, subject, body) VALUES (?,?,?)', [recipient, subject, body]);
  }

  async latest(limit = 30) {
    return this.db.query('SELECT * FROM email_log ORDER BY id DESC LIMIT ?', [limit]);
  }

  async latestFor(recipient, limit = 5) {
    return this.db.query('SELECT * FROM email_log WHERE recipient = ? ORDER BY id DESC LIMIT ?', [recipient, limit]);
  }
}

class ActivityLogRepository extends BaseRepository {
  constructor() { super('activity_log'); }

  async add(eventName, actorId, details) {
    await this.db.query('INSERT INTO activity_log (event_name, actor_id, details) VALUES (?,?,?)',
      [eventName, actorId || null, String(details).slice(0, 255)]);
  }

  async recent(limit = 10) {
    return this.db.query('SELECT * FROM activity_log ORDER BY id DESC LIMIT ?', [limit]);
  }
}

module.exports = {
  addressRepository: new AddressRepository(),
  emailLogRepository: new EmailLogRepository(),
  activityLogRepository: new ActivityLogRepository(),
};
