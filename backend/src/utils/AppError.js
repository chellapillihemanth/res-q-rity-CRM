// An error with an HTTP status code. Throw it anywhere in a controller:
//   throw new AppError(404, 'Account not found');
class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

module.exports = AppError;
