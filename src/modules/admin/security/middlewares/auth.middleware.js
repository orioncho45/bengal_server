import jwt from "jsonwebtoken";

import prisma from "../../../../core/database/prisma.js";
import ForbiddenError from "../../../../core/errors/forbidden.error.js";
import UnauthorizedError from "../../../../core/errors/unauthorized.error.js";

const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return next(new UnauthorizedError("Authorization header is required."));
  }
  if (!authHeader.startsWith("Bearer ")) {
    return next(new UnauthorizedError("Invalid authorization format."));
  }

  try {
    const payload = jwt.verify(
      authHeader.slice("Bearer ".length),
      process.env.JWT_SECRET,
    );
    const user = await prisma.user.findUnique({
      where: { id: Number(payload.id) },
      select: {
        id: true,
        uuid: true,
        firstName: true,
        lastName: true,
        email: true,
        status: true,
        permissions: true,
        isMainAdmin: true,
        tokenVersion: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user || user.tokenVersion !== payload.tokenVersion) {
      return next(new UnauthorizedError("Invalid or expired token."));
    }
    if (user.status !== "ACTIVE") {
      return next(
        new ForbiddenError("This administrator account is not active."),
      );
    }

    req.user = user;
    return next();
  } catch (error) {
    if (error?.statusCode) return next(error);
    return next(new UnauthorizedError("Invalid or expired token."));
  }
};

export default authenticate;
