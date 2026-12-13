const listingRepository = require('../models/ListingRepository');
const categoryRepository = require('../models/CategoryRepository');
const userRepository = require('../models/UserRepository');
const events = require('../patterns/EventPublisher');
const { validateListing } = require('../utils/validators');
const { ValidationError, ForbiddenError, NotFoundError, AppError } = require('../utils/errors');

class ListingService {
  async _activeCategoryIds() {
    return (await categoryRepository.active()).map((c) => c.id);
  }

  async _ownedListing(user, id) {
    const listing = await listingRepository.findById(id);
    if (!listing || listing.status === 'removed') throw new NotFoundError('Listing not found.');
    if (listing.seller_id !== user.id) throw new ForbiddenError('You can only manage your own listings.');
    return listing;
  }

  /** UC-11 Create listing (REQ-6, REQ-7, REQ-8): always starts as PENDING. */
  async create(user, body, file) {
    const { errors, values } = validateListing(body, await this._activeCategoryIds());
    if (Object.keys(errors).length) throw new ValidationError('Please correct the highlighted fields.', errors);
    const id = await listingRepository.create({
      ...values, sellerId: user.id, photoPath: file ? `/uploads/${file.filename}` : null });
    await events.publish('listing.created', { actorId: user.id, summary: `Listing #${id} "${values.title}" submitted for approval` });
    return id;
  }

  /** UC-12 Edit (REQ-9). Any edit sends the listing back to PENDING for re-approval. */
  async update(user, id, body, file) {
    const listing = await this._ownedListing(user, id);
    if (await listingRepository.hasOpenOrders(id)) {
      throw new ForbiddenError('This listing belongs to an open order and cannot be edited now.');
    }
    const { errors, values } = validateListing(body, await this._activeCategoryIds());
    if (Object.keys(errors).length) throw new ValidationError('Please correct the highlighted fields.', errors);
    await listingRepository.update(id, { ...values, photoPath: file ? `/uploads/${file.filename}` : null, status: 'pending' });
    await events.publish('listing.updated', { actorId: user.id, summary: `Listing #${id} edited, pending re-approval` });
    return listing;
  }

  async unpublish(user, id) {
    const listing = await this._ownedListing(user, id);
    if (await listingRepository.hasOpenOrders(id)) throw new ForbiddenError('This listing belongs to an open order.');
    if (!['active', 'sold_out'].includes(listing.status)) throw new AppError('Only published listings can be unpublished.', 409);
    await listingRepository.setStatus(id, 'unpublished');
  }

  async republish(user, id) {
    const listing = await this._ownedListing(user, id);
    if (listing.status !== 'unpublished') throw new AppError('Only unpublished listings can be republished.', 409);
    await listingRepository.setStatus(id, listing.quantity > 0 ? 'active' : 'sold_out');
  }

  /** Soft delete: the row is kept (SRS section 6, "never physically deleted"). */
  async remove(user, id) {
    await this._ownedListing(user, id);
    if (await listingRepository.hasOpenOrders(id)) throw new ForbiddenError('This listing belongs to an open order.');
    await listingRepository.setStatus(id, 'removed');
  }

  // ---- administrator moderation (UC-14, REQ-27) ----
  async approve(admin, id) {
    const listing = await listingRepository.findById(id);
    if (!listing) throw new NotFoundError('Listing not found.');
    if (listing.status !== 'pending') throw new AppError('Only pending listings can be approved.', 409);
    await listingRepository.setStatus(id, 'active');
    const seller = await userRepository.findById(listing.seller_id);
    await events.publish('listing.approved', {
      actorId: admin.id, sellerEmail: seller.email, title: listing.title, summary: `Listing #${id} approved by admin` });
  }

  async reject(admin, id, reason) {
    const text = String(reason || '').trim();
    if (text.length < 5) throw new ValidationError('A rejection reason of at least 5 characters is required.', { reason: 'Reason required.' });
    const listing = await listingRepository.findById(id);
    if (!listing) throw new NotFoundError('Listing not found.');
    if (listing.status !== 'pending') throw new AppError('Only pending listings can be rejected.', 409);
    await listingRepository.setStatus(id, 'rejected', text.slice(0, 255));
    const seller = await userRepository.findById(listing.seller_id);
    await events.publish('listing.rejected', {
      actorId: admin.id, sellerEmail: seller.email, title: listing.title, reason: text, summary: `Listing #${id} rejected by admin` });
  }

  async adminRemove(admin, id) {
    const listing = await listingRepository.findById(id);
    if (!listing) throw new NotFoundError('Listing not found.');
    if (await listingRepository.hasOpenOrders(id)) throw new ForbiddenError('This listing belongs to an open order; try again after it is processed.');
    await listingRepository.setStatus(id, 'removed');
    await events.publish('listing.removed', { actorId: admin.id, summary: `Listing #${id} removed by admin` });
  }
}

module.exports = new ListingService();
