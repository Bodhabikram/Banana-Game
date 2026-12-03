const config = require('../config');
const userModel = require('../models/userModel');

const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;

function validatePassword(password) {
  if (typeof password !== 'string') {
    return 'Password is required';
  }

  if (password.length < config.passwordMinLength) {
    return `Password must be at least ${config.passwordMinLength} characters`;
  }

  if (Buffer.byteLength(password, 'utf8') > config.passwordMaxBytes) {
    return `Password must be at most ${config.passwordMaxBytes} bytes`;
  }

  return null;
}

function validateRegistration({ username, email, password }) {
  if (typeof username !== 'string' || !USERNAME_PATTERN.test(username)) {
    return 'Username must be 3-20 characters: letters, numbers or underscore';
  }

  if (!userModel.isValidEmail(email)) {
    return 'Enter a valid email address';
  }

  return validatePassword(password);
}

function validateLogin({ identifier, password }) {
  if (typeof identifier !== 'string' || identifier.length === 0) {
    return 'Username/email is required';
  }

  if (identifier.length > 254) {
    return 'Username/email is too long';
  }

  if (typeof password !== 'string' || password.length === 0) {
    return 'Password is required';
  }

  if (Buffer.byteLength(password, 'utf8') > config.passwordMaxBytes) {
    return `Password must be at most ${config.passwordMaxBytes} bytes`;
  }

  return null;
}

module.exports = {
  validateRegistration,
  validateLogin,
  validatePassword,
};
