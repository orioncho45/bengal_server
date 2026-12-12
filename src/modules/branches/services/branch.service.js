import prisma from "../../../core/database/prisma.js";

export const listBranches = () =>
  prisma.branch.findMany({ orderBy: { name: "asc" } });
export const findBranch = (id) => prisma.branch.findUnique({ where: { id } });
export const createBranch = (data) => prisma.branch.create({ data });
export const updateBranch = (id, data) =>
  prisma.branch.update({ where: { id }, data });

export async function assignedBranchIds(userId) {
  const assignments = await prisma.userBranch.findMany({
    where: { userId },
    select: { branchId: true },
  });
  return assignments.map((assignment) => assignment.branchId);
}

export async function replaceAssignments(userId, branchIds) {
  const [user, activeCount] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.branch.count({ where: { id: { in: branchIds }, isActive: true } }),
  ]);
  if (!user) return { error: "User not found.", status: 404 };
  if (activeCount !== branchIds.length) {
    return { error: "Every assigned branch must be active.", status: 400 };
  }
  await prisma.$transaction(async (tx) => {
    await tx.userBranch.deleteMany({ where: { userId } });
    await tx.userBranch.createMany({
      data: branchIds.map((branchId) => ({ userId, branchId })),
    });
  });
  return { data: branchIds };
}
