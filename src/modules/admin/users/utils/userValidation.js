import ValidationError from "../../../../core/errors/validation.error.js";

export function normalizeEmail(value) {
  const email = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ValidationError("Enter a valid email address.");
  }
  return email;
}

export function requiredName(value, label = "First name") {
  const name = String(value ?? "").trim();
  if (!name) throw new ValidationError(`${label} is required.`);
  if (name.length > 100) throw new ValidationError(`${label} is too long.`);
  return name;
}

export function optionalName(value, label = "Last name") {
  if (value === undefined || value === null || value === "") return null;
  return requiredName(value, label);
}

export function validatePassword(value, label = "Password") {
  const password = String(value ?? "");
  if (password.length < 8) {
    throw new ValidationError(`${label} must be at least 8 characters.`);
  }
  if (password.length > 128) {
    throw new ValidationError(`${label} must be 128 characters or fewer.`);
  }
  return password;
}

export function normalizeDeniedPermissions(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new ValidationError(
      "Permissions must be an array of disabled permission IDs.",
    );
  }
  const ids = value.map(Number);
  if (ids.some((id) => !Number.isInteger(id) || id < 1)) {
    throw new ValidationError(
      "Every permission ID must be a positive integer.",
    );
  }
  return [...new Set(ids)];
}

export function safeUser(user) {
  if (!user) return user;
  const { password, tokenVersion, passwordResetCode, ...safe } = user;
  return safe;
}
