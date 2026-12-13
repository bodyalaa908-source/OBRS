const cartRepository = require('../models/CartRepository');
const listingRepository = require('../models/ListingRepository');
const { ValidationError, ForbiddenError, NotFoundError } = require('../utils/errors');

class CartService {
  _parseQty(value) {
    const qty = Number(value);
    if (!Number.isInteger(qty) || qty < 1) throw new ValidationError('Quantity must be a whole number of at least 1.');
    return qty;
  }

  /** REQ-16 / REQ-17: add to cart, never above stock, never your own listing. */
  async add(user, listingId, quantity = 1) {
    const qty = this._parseQty(quantity);
    const listing = await listingRepository.findById(listingId);
    if (!listing || listing.status !== 'active') throw new NotFoundError('This book is not available.');
    if (listing.seller_id === user.id) throw new ForbiddenError('You cannot buy your own listing.');
    const existing = await cartRepository.find(user.id, listingId);
    const total = qty + (existing ? existing.quantity : 0);
    if (total > listing.quantity) {
      throw new ValidationError(`Only ${listing.quantity} cop${listing.quantity === 1 ? 'y is' : 'ies are'} available.`);
    }
    await cartRepository.setQuantity(user.id, listingId, total);
  }

  async update(user, listingId, quantity) {
    const qty = this._parseQty(quantity);
    const listing = await listingRepository.findById(listingId);
    const existing = await cartRepository.find(user.id, listingId);
    if (!existing || !listing) throw new NotFoundError('Item not in your cart.');
    if (qty > listing.quantity) throw new ValidationError(`Only ${listing.quantity} cop${listing.quantity === 1 ? 'y is' : 'ies are'} available.`);
    await cartRepository.setQuantity(user.id, listingId, qty);
  }

  async remove(user, listingId) {
    await cartRepository.remove(user.id, listingId);
  }

  /** Cart lines plus totals; lines whose listing is no longer purchasable are flagged. */
  async view(user) {
    const items = await cartRepository.items(user.id);
    let subtotal = 0;
    for (const it of items) {
      it.lineTotal = Math.round(it.price * it.quantity * 100) / 100;
      it.available = it.status === 'active' && it.quantity <= it.stock && it.seller_id !== user.id;
      subtotal += it.lineTotal;
    }
    return { items, subtotal: Math.round(subtotal * 100) / 100, canCheckout: items.length > 0 && items.every((i) => i.available) };
  }
}

module.exports = new CartService();
