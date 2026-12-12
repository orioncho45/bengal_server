import { createHash, randomInt } from "node:crypto";
import bcrypt from "bcrypt";

import prisma from "../../../../core/database/prisma.js";
import ConflictError from "../../../../core/errors/conflict.error.js";
import NotFoundError from "../../../../core/errors/notFound.error.js";
import TooManyRequestsError from "../../../../core/errors/tooManyRequests.error.js";
import UnauthorizedError from "../../../../core/errors/unauthorized.error.js";
import ValidationError from "../../../../core/errors/validation.error.js";
import authService from "../../auth/services/auth.service.js";
import emailService from "../../auth/services/email.service.js";
import PersonalRepository from "../repositories/personal.repository.js";
import {
  normalizeEmail,
  optionalName,
  requiredName,
  safeUser,
  validatePassword,
} from "../utils/userValidation.js";

function resetHash(code) {
  return createHash("sha256")
    .update(`${code}:${process.env.JWT_SECRET}`)
    .digest("hex");
}

class PersonalService {
  async getMe(id) {
    const user = await PersonalRepository.findById(id);
    if (!user) throw new NotFoundError("User not found.");
    return safeUser(user);
  }

  async updateMe(id, data) {
    const current = await PersonalRepository.findById(id);
    if (!current) throw new NotFoundError("User not found.");

    const firstName =
      data.firstName === undefined
        ? current.firstName
        : requiredName(data.firstName);
    const lastName =
      data.lastName === undefined
        ? current.lastName
        : optionalName(data.lastName);
    const email =
      data.email === undefined ? current.email : normalizeEmail(data.email);

    if (email !== current.email) {
      const duplicate = await PersonalRepository.findFirst({
        where: { email },
      });
      if (duplicate) throw new ConflictError("Email already exists.");
    }

    const updated = await PersonalRepository.update(id, {
      firstName,
      lastName,
      email,
      updatedAt: data.updatedAt,
    });
    return authService.issueSession(updated);
  }

  async changePassword(id, data) {
    const current = await PersonalRepository.findById(id);
    if (!current) throw new NotFoundError("User not found.");

    const matched = await bcrypt.compare(
      String(data.currentPassword ?? ""),
      current.password,
    );
    if (!matched) throw new UnauthorizedError("Current password is incorrect.");

    const newPassword = validatePassword(data.newPassword, "New password");
    if (await bcrypt.compare(newPassword, current.password)) {
      throw new ValidationError(
        "New password must be different from the current password.",
      );
    }

    const updated = await PersonalRepository.update(id, {
      password: await bcrypt.hash(newPassword, 12),
      tokenVersion: { increment: 1 },
      updatedAt: data.updatedAt,
    });
    return authService.issueSession(updated);
  }

  async requestPasswordReset(emailValue) {
    const email = normalizeEmail(emailValue);
    const user = await PersonalRepository.findFirst({
      where: { email },
      include: { passwordResetCode: true },
    });

    // Always return the same success response for unknown email addresses.
    if (!user) return;

    const now = new Date();
    if (
      user.passwordResetCode &&
      now.getTime() - user.passwordResetCode.createdAt.getTime() < 60_000
    ) {
      throw new TooManyRequestsError(
        "Wait one minute before requesting another code.",
      );
    }

    const code = String(randomInt(100000, 1000000));
    await prisma.passwordResetCode.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        codeHash: resetHash(code),
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      },
      update: {
        codeHash: resetHash(code),
        expiresAt: new Date(now.getTime() + 10 * 60_000),
        attempts: 0,
        createdAt: now,
      },
    });

    try {
      await emailService.sendPasswordResetCode({
        email: user.email,
        firstName: user.firstName,
        code,
      });
    } catch (error) {
      await prisma.passwordResetCode.deleteMany({ where: { userId: user.id } });
      throw error;
    }
  }

  async resetPassword(data) {
    const email = normalizeEmail(data.email);
    const code = String(data.code ?? "").trim();
    if (!/^\d{6}$/.test(code)) {
      throw new ValidationError("Enter the six-digit reset code.");
    }
    const newPassword = validatePassword(data.newPassword, "New password");
    const user = await PersonalRepository.findFirst({
      where: { email },
      include: { passwordResetCode: true },
    });
    const reset = user?.passwordResetCode;

    if (!reset || reset.expiresAt <= new Date() || reset.attempts >= 5) {
      throw new ValidationError("The reset code is invalid or expired.");
    }
    if (reset.codeHash !== resetHash(code)) {
      await prisma.passwordResetCode.update({
        where: { userId: user.id },
        data: { attempts: { increment: 1 } },
      });
      throw new ValidationError("The reset code is invalid or expired.");
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          password: await bcrypt.hash(newPassword, 12),
          tokenVersion: { increment: 1 },
        },
      }),
      prisma.passwordResetCode.delete({ where: { userId: user.id } }),
    ]);
  }
}

export default new PersonalService();
