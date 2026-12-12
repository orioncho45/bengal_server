import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

import authRepository from "../repositories/auth.repository.js";
import ConflictError from "../../../../core/errors/conflict.error.js";
import ForbiddenError from "../../../../core/errors/forbidden.error.js";
import UnauthorizedError from "../../../../core/errors/unauthorized.error.js";
import {
  normalizeEmail,
  optionalName,
  requiredName,
  safeUser,
  validatePassword,
} from "../../users/utils/userValidation.js";

class AuthService {
  generateToken(user) {
    return jwt.sign(
      {
        id: user.id,
        uuid: user.uuid,
        tokenVersion: user.tokenVersion,
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" },
    );
  }

  findByEmail(email) {
    return authRepository.findByEmail(normalizeEmail(email));
  }

  async signup(data) {
    const email = normalizeEmail(data.email);
    const firstName = requiredName(data.firstName);
    const lastName = optionalName(data.lastName);
    const password = validatePassword(data.password);

    if (await authRepository.findByEmail(email)) {
      throw new ConflictError("Email already exists.");
    }

    const user = await authRepository.create({
      firstName,
      lastName,
      email,
      password: await bcrypt.hash(password, 12),
      status: "PENDING",
      permissions: [],
      isMainAdmin: false,
    });

    return safeUser(user);
  }

  async login(emailValue, password, systemFetched = false) {
    const user = await authRepository.findByEmail(normalizeEmail(emailValue));

    if (!user) {
      throw new UnauthorizedError("Invalid email or password.");
    }

    if (!systemFetched) {
      const matched = await bcrypt.compare(
        String(password ?? ""),
        user.password,
      );
      if (!matched) throw new UnauthorizedError("Invalid email or password.");
    }

    if (user.status === "PENDING") {
      throw new ForbiddenError(
        "Your administrator request is awaiting approval.",
      );
    }
    if (user.status === "REJECTED") {
      throw new ForbiddenError("Your administrator request was rejected.");
    }
    if (user.status !== "ACTIVE") {
      throw new ForbiddenError("This administrator account is suspended.");
    }

    return this.issueSession(user);
  }

  issueSession(user) {
    return {
      user: safeUser(user),
      token: this.generateToken(user),
    };
  }
}

export default new AuthService();
