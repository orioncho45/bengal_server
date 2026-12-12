import bcrypt from "bcrypt";

import ConflictError from "../../../../core/errors/conflict.error.js";
import ForbiddenError from "../../../../core/errors/forbidden.error.js";
import NotFoundError from "../../../../core/errors/notFound.error.js";
import ValidationError from "../../../../core/errors/validation.error.js";
import adminUserRepository from "../repositories/adminUser.repository.js";
import {
  normalizeDeniedPermissions,
  normalizeEmail,
  optionalName,
  requiredName,
  safeUser,
  validatePassword,
} from "../utils/userValidation.js";

const STATUSES = new Set(["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"]);

function userId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1)
    throw new ValidationError("Invalid user ID.");
  return id;
}

async function uniqueEmail(email, excludeId) {
  const duplicate = await adminUserRepository.findFirst({
    where: {
      email,
      ...(excludeId ? { id: { not: Number(excludeId) } } : {}),
    },
  });
  if (duplicate) throw new ConflictError("Email already exists.");
}

class AdminUserService {
  list(query) {
    if (query.status && !STATUSES.has(String(query.status).toUpperCase())) {
      throw new ValidationError("Invalid user status filter.");
    }
    return adminUserRepository.search(query);
  }

  async get(idValue) {
    const user = await adminUserRepository.findById(userId(idValue));
    if (!user) throw new NotFoundError("User not found.");
    return safeUser(user);
  }

  async create(data) {
    const email = normalizeEmail(data.email);
    await uniqueEmail(email);
    const status = String(data.status || "ACTIVE").toUpperCase();
    if (!STATUSES.has(status))
      throw new ValidationError("Invalid user status.");

    const user = await adminUserRepository.create({
      firstName: requiredName(data.firstName),
      lastName: optionalName(data.lastName),
      email,
      password: await bcrypt.hash(validatePassword(data.password), 12),
      status,
      permissions: normalizeDeniedPermissions(data.permissions),
      isMainAdmin: false,
    });
    return safeUser(user);
  }

  async update(idValue, data, actorId) {
    const id = userId(idValue);
    const current = await adminUserRepository.findById(id);
    if (!current) throw new NotFoundError("User not found.");

    const values = {};
    if (data.firstName !== undefined)
      values.firstName = requiredName(data.firstName);
    if (data.lastName !== undefined)
      values.lastName = optionalName(data.lastName);
    if (data.email !== undefined) {
      values.email = normalizeEmail(data.email);
      await uniqueEmail(values.email, id);
    }
    if (data.password) {
      values.password = await bcrypt.hash(validatePassword(data.password), 12);
      values.tokenVersion = { increment: 1 };
    }

    if (current.isMainAdmin) {
      if (data.status !== undefined || data.permissions !== undefined) {
        throw new ForbiddenError(
          "The main administrator cannot be restricted or deactivated.",
        );
      }
    } else {
      if (data.status !== undefined) {
        const status = String(data.status).toUpperCase();
        if (!STATUSES.has(status))
          throw new ValidationError("Invalid user status.");
        values.status = status;
        if (status !== current.status) values.tokenVersion = { increment: 1 };
      }
      if (data.permissions !== undefined) {
        values.permissions = normalizeDeniedPermissions(data.permissions);
      }
    }

    if (id === Number(actorId) && values.status && values.status !== "ACTIVE") {
      throw new ForbiddenError("You cannot deactivate your own account.");
    }

    return safeUser(
      await adminUserRepository.update(id, {
        ...values,
        updatedAt: data.updatedAt,
      }),
    );
  }

  async decide(idValue, data, actorId) {
    const id = userId(idValue);
    const current = await adminUserRepository.findById(id);
    if (!current) throw new NotFoundError("User not found.");
    if (current.isMainAdmin || id === Number(actorId)) {
      throw new ForbiddenError("This administrator request cannot be changed.");
    }

    const decision = String(data.decision ?? "").toUpperCase();
    if (!["APPROVE", "REJECT"].includes(decision)) {
      throw new ValidationError("Decision must be APPROVE or REJECT.");
    }

    return safeUser(
      await adminUserRepository.update(id, {
        status: decision === "APPROVE" ? "ACTIVE" : "REJECTED",
        permissions:
          decision === "APPROVE"
            ? normalizeDeniedPermissions(data.permissions)
            : current.permissions,
        tokenVersion: { increment: 1 },
        updatedAt: data.updatedAt,
      }),
    );
  }

  setActive(id, status, updatedAt, actorId) {
    return this.update(id, { status, updatedAt }, actorId);
  }

  setPermissions(id, permissions, updatedAt, actorId) {
    return this.update(id, { permissions, updatedAt }, actorId);
  }
}

export default new AdminUserService();
