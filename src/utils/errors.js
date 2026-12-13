// Error types used by services so controllers can show a friendly message with the right HTTP status.
class AppError extends Error {
  constructor(message, status = 400, fields = null) {
    super(message);
    this.status = status;
    this.fields = fields; // optional per-field validation messages
  }
}
class ValidationError extends AppError { constructor(message, fields) { super(message, 422, fields); } }
class ForbiddenError extends AppError { constructor(message = 'You are not allowed to do this.') { super(message, 403); } }
class NotFoundError extends AppError { constructor(message = 'Not found.') { super(message, 404); } }

module.exports = { AppError, ValidationError, ForbiddenError, NotFoundError };
