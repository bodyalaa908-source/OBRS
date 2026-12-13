// Concrete observers of the Observer pattern.
const { emailLogRepository, activityLogRepository } = require('../models/MiscRepositories');

/** Writes an e-mail to the email_log outbox (stand-in for SMTP, see SRS section 3.3). */
class EmailNotificationObserver {
  async handle(eventName, p) {
    const mail = this.buildMail(eventName, p);
    if (mail) {
      await emailLogRepository.add(mail.to, mail.subject, mail.body);
    }
  }

  buildMail(eventName, p) {
    switch (eventName) {
      case 'user.registered':
        return { to: p.email, subject: 'Verify your OBRS account',
          body: `Hello ${p.fullName}, open this link to activate your account: ${p.verifyUrl}` };
      case 'listing.approved':
        return { to: p.sellerEmail, subject: 'Your listing was approved',
          body: `Your listing "${p.title}" is now visible to buyers.` };
      case 'listing.rejected':
        return { to: p.sellerEmail, subject: 'Your listing was rejected',
          body: `Your listing "${p.title}" was rejected. Reason: ${p.reason}` };
      case 'order.placed':
        return { to: p.sellerEmail, subject: `New order #${p.orderId}`,
          body: `You received order #${p.orderId}. Please confirm it before ${p.deadline}.` };
      case 'order.confirmed':
        return { to: p.buyerEmail, subject: `Order #${p.orderId} confirmed`, body: 'The seller confirmed your order.' };
      case 'order.shipped':
        return { to: p.buyerEmail, subject: `Order #${p.orderId} shipped`,
          body: `Courier: ${p.courier}, tracking number: ${p.tracking}.` };
      case 'order.cancelled':
        return { to: p.buyerEmail, subject: `Order #${p.orderId} cancelled`, body: `Reason: ${p.reason}.` };
      case 'order.completed':
        return { to: p.sellerEmail, subject: `Order #${p.orderId} completed`, body: 'The buyer confirmed delivery.' };
      case 'user.suspended':
        return { to: p.email, subject: 'Your OBRS account was suspended', body: 'Contact the administrator for details.' };
      default:
        return null;
    }
  }
}

/** Keeps an audit trail shown on the administrator dashboard. */
class ActivityLogObserver {
  async handle(eventName, p) {
    await activityLogRepository.add(eventName, p.actorId, p.summary || eventName);
  }
}

module.exports = { EmailNotificationObserver, ActivityLogObserver };
