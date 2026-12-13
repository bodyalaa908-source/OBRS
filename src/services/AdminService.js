const userRepository = require('../models/UserRepository');
const categoryRepository = require('../models/CategoryRepository');
const listingRepository = require('../models/ListingRepository');
const orderRepository = require('../models/OrderRepository');
const { activityLogRepository } = require('../models/MiscRepositories');
const events = require('../patterns/EventPublisher');
const { validateCategoryName } = require('../utils/validators');
const { ValidationError, ForbiddenError, NotFoundError, AppError } = require('../utils/errors');

class AdminService {
  async dashboard() {
    const [users, listings, orders, revenue, activity] = await Promise.all([
      userRepository.countByStatus(), listingRepository.countByStatus(), orderRepository.countByStatus(),
      orderRepository.revenueTotal(), activityLogRepository.recent(8)]);
    return { users, listings, orders, revenue, activity };
  }

  /** UC-15 / REQ-28 */
  async suspendUser(admin, userId) {
    const user = await userRepository.findById(userId);
    if (!user) throw new NotFoundError('User not found.');
    if (user.id === admin.id) throw new ForbiddenError('You cannot suspend your own account.');
    if (user.role === 'admin') throw new ForbiddenError('Administrator accounts cannot be suspended.');
    if (user.status !== 'active') throw new AppError('Only active accounts can be suspended.', 409);
    await userRepository.setStatus(userId, 'suspended');
    await events.publish('user.suspended', { actorId: admin.id, email: user.email, summary: `User ${user.email} suspended` });
  }

  async reactivateUser(admin, userId) {
    const user = await userRepository.findById(userId);
    if (!user) throw new NotFoundError('User not found.');
    if (user.status !== 'suspended') throw new AppError('Only suspended accounts can be reactivated.', 409);
    await userRepository.setStatus(userId, 'active');
    await events.publish('user.reactivated', { actorId: admin.id, summary: `User ${user.email} reactivated` });
  }

  /** UC-16 / REQ-29 */
  async addCategory(name) {
    const { error, value } = validateCategoryName(name);
    if (error) throw new ValidationError(error, { name: error });
    if (await categoryRepository.findByName(value)) throw new ValidationError('This category already exists.', { name: 'Already exists.' });
    return categoryRepository.create(value);
  }

  async renameCategory(id, name) {
    const { error, value } = validateCategoryName(name);
    if (error) throw new ValidationError(error, { name: error });
    if (!(await categoryRepository.findById(id))) throw new NotFoundError('Category not found.');
    const same = await categoryRepository.findByName(value);
    if (same && same.id !== Number(id)) throw new ValidationError('This category already exists.', { name: 'Already exists.' });
    await categoryRepository.rename(id, value);
  }

  async setCategoryActive(id, isActive) {
    if (!(await categoryRepository.findById(id))) throw new NotFoundError('Category not found.');
    await categoryRepository.setActive(id, isActive);
  }
}

module.exports = new AdminService();
