import prisma from "../../../core/database/prisma.js";

export async function summarizeByBranch(where, branchIds) {
  const [balances, branches] = await Promise.all([
    prisma.inventoryBalance.groupBy({
      by: ["branchId"],
      where,
      _sum: { quantity: true },
      _count: { productId: true },
    }),
    prisma.branch.findMany({
      where: { id: { in: branchIds } },
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const totals = new Map(balances.map((item) => [item.branchId, item]));
  return branches.map((branch) => ({
    ...branch,
    quantity: totals.get(branch.id)?._sum.quantity || 0,
    productCount: totals.get(branch.id)?._count.productId || 0,
  }));
}

export async function findBalances(where, skip, take) {
  const [items, total] = await prisma.$transaction([
    prisma.inventoryBalance.findMany({
      where,
      include: {
        product: { select: { id: true, sku: true, name: true } },
        branch: true,
      },
      orderBy: [{ branchId: "asc" }, { productId: "asc" }],
      skip,
      take,
    }),
    prisma.inventoryBalance.count({ where }),
  ]);
  return { items, total };
}

export async function findMovements(where, skip, take) {
  const [items, total] = await prisma.$transaction([
    prisma.inventoryMovement.findMany({
      where,
      include: {
        product: { select: { sku: true, name: true } },
        branch: true,
      },
      orderBy: { id: "desc" },
      skip,
      take,
    }),
    prisma.inventoryMovement.count({ where }),
  ]);
  return { items, total };
}

export function findBalancesForExport(where) {
  return prisma.inventoryBalance.findMany({
    where,
    include: {
      product: { select: { sku: true, name: true } },
      branch: true,
    },
    orderBy: [{ branchId: "asc" }, { productId: "asc" }],
    take: 10001,
  });
}
