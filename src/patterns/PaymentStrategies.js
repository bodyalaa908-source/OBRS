// DESIGN PATTERN 4 - STRATEGY (+ FACTORY below)
// Each payment method is a "strategy" with the same three methods. The checkout service calls
// strategy.initiate() / strategy.refund() without any `if (method === 'card')` branching, so a
// new method (e.g. mobile wallet) is just one more class plus one line in the factory.
const crypto = require('crypto');
const config = require('../config');

class PaymentStrategy {
  /** @returns {{ paymentStatus: string, redirectUrl: string|null, gatewayRef: string|null }} */
  initiate() { throw new Error('initiate() not implemented'); }
  /** @returns {{ refunded: boolean, refundRef: string|null }} */
  refund() { throw new Error('refund() not implemented'); }
}

/** Cash on Delivery: nothing is charged now; the courier collects cash on receipt. */
class CashOnDeliveryStrategy extends PaymentStrategy {
  initiate() {
    return { paymentStatus: 'cod_pending', redirectUrl: null, gatewayRef: null };
  }

  refund() {
    return { refunded: false, refundRef: null }; // no money was taken, so nothing to refund
  }
}

/**
 * Sandbox card gateway. It imitates a hosted payment page: our application never sees or stores
 * card data. The gateway reports the result with an HMAC-signed callback (SRS 3.4).
 */
class SandboxCardGatewayStrategy extends PaymentStrategy {
  initiate() {
    const gatewayRef = `GW-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    return { paymentStatus: 'pending', redirectUrl: `/sandbox-gateway/${gatewayRef}`, gatewayRef };
  }

  refund() {
    return { refunded: true, refundRef: `RF-${crypto.randomBytes(6).toString('hex').toUpperCase()}` };
  }

  static sign(gatewayRef, result) {
    return crypto.createHmac('sha256', config.gatewaySecret).update(`${gatewayRef}:${result}`).digest('hex');
  }

  static verify(gatewayRef, result, signature) {
    if (typeof signature !== 'string') return false;
    const expected = Buffer.from(SandboxCardGatewayStrategy.sign(gatewayRef, result));
    const given = Buffer.from(signature);
    return expected.length === given.length && crypto.timingSafeEqual(expected, given);
  }
}

// FACTORY: chooses the right strategy from the method name stored/received by the application.
class PaymentStrategyFactory {
  static create(method) {
    switch (method) {
      case 'card': return new SandboxCardGatewayStrategy();
      case 'cod': return new CashOnDeliveryStrategy();
      default: throw new Error(`Unsupported payment method: ${method}`);
    }
  }
}

module.exports = { PaymentStrategy, CashOnDeliveryStrategy, SandboxCardGatewayStrategy, PaymentStrategyFactory };
