import ForbiddenError from "../../../../core/errors/forbidden.error.js";

export function requireMainAdmin(req, res, next) {
  if (!req.user?.isMainAdmin) {
    return next(
      new ForbiddenError("Only the main administrator can manage admin users."),
    );
  }
  return next();
}

export function requirePermission(permissionId) {
  const id = Number(permissionId);
  return (req, res, next) => {
    if (req.user?.isMainAdmin) return next();
    const actionOffset = req.path.endsWith("/post")
      ? 4
      : req.path.endsWith("/reverse")
        ? 5
        : req.method === "POST"
          ? 1
          : ["PUT", "PATCH"].includes(req.method)
            ? 2
            : req.method === "DELETE"
              ? 3
              : 0;
    if (
      req.user?.permissions?.includes(id) ||
      (actionOffset && req.user?.permissions?.includes(id * 10 + actionOffset))
    ) {
      return next(
        new ForbiddenError("You do not have permission to use this feature."),
      );
    }
    return next();
  };
}

export function requireActionPermission(actionId) {
  const id = Number(actionId);
  return (req, res, next) => {
    if (req.user?.isMainAdmin || !req.user?.permissions?.includes(id))
      return next();
    return next(
      new ForbiddenError("You do not have permission to perform this action."),
    );
  };
}
