const app = require('./app');
const config = require('./config');
const orderService = require('./services/OrderService');

app.listen(config.port, () => {
  console.log(`OBRS running on http://localhost:${config.port}`);
});

// BR-6: every 15 minutes cancel orders the seller did not confirm within 48 hours.
setInterval(async () => {
  try {
    const n = await orderService.cancelOverdueOrders();
    if (n) console.log(`[auto-cancel] cancelled ${n} overdue order(s)`);
  } catch (e) {
    console.error('[auto-cancel] failed:', e.message);
  }
}, 15 * 60 * 1000);
