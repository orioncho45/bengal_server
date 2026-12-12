import prisma from "../../../core/database/prisma.js";

function branchError(message, status = 403) {
  return Object.assign(new Error(message), { status });
}

function positiveId(value, label = "Branch") {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) {
    throw branchError(`${label} must be a positive integer.`, 400);
  }
  return number;
}

export async function branchContext(req, res, next) {
  try {
    const branches = await prisma.branch.findMany({
      where: req.user.isMainAdmin
        ? {}
        : { users: { some: { userId: req.user.id } } },
      select: {
        id: true,
        code: true,
        name: true,
        isDefault: true,
        isActive: true,
      },
      orderBy: { name: "asc" },
    });
    const branchIds = branches.map((branch) => branch.id);
    const header = req.get("X-Branch-Id");
    const selectedId = header && header !== "all" ? positiveId(header) : null;

    if (selectedId && !branchIds.includes(selectedId)) {
      throw branchError("You are not assigned to the selected branch.");
    }

    req.branchContext = {
      branches,
      branchIds,
      selectedId,
      filter: selectedId
        ? { branchId: selectedId }
        : { branchId: { in: branchIds } },
      resolveWriteBranch(value) {
        const branchId = value ? positiveId(value) : selectedId;
        if (!branchId) {
          throw branchError(
            "Select a branch before recording this transaction.",
            400,
          );
        }
        if (!branchIds.includes(branchId)) {
          throw branchError("You are not assigned to this branch.");
        }
        if (!branches.find((branch) => branch.id === branchId)?.isActive) {
          throw branchError("This branch is inactive.", 409);
        }
        return branchId;
      },
      requireAccess(value) {
        const branchId = positiveId(value);
        if (!branchIds.includes(branchId)) {
          throw branchError("You are not assigned to this branch.");
        }
        return branchId;
      },
    };

    next();
  } catch (error) {
    next(error);
  }
}
