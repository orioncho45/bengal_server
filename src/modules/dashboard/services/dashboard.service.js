import { Prisma } from "@prisma/client";
import prisma from "../../../core/database/prisma.js";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import {
  dhakaDateKey,
  dhakaDayStart,
  nextDateKey,
  parseDateKey,
} from "../../common/dhaka-time.js";

export async function dashboardSummary(user, branchContext) {
  const dayKey = dhakaDateKey();
  const today = parseDateKey(dayKey);
  const dayStart = dhakaDayStart(dayKey);
  const dayEnd = dhakaDayStart(nextDateKey(dayKey));
  const branchFilter = branchContext.filter;
  const canUse = (id) => user.isMainAdmin || !user.permissions.includes(id);
  const empty = {
    _sum: { grandTotal: null, amount: null, quantity: null },
    _count: { _all: 0 },
  };
  const fixedBranches = branchContext.selectedId
    ? [branchContext.selectedId]
    : branchContext.branchIds;

  const [sales, purchases, stock, costs, fixed] = await Promise.all([
    prisma.sale.aggregate({
      where: {
        ...branchFilter,
        status: "POSTED",
        saleDate: { gte: dayStart, lt: dayEnd },
      },
      _sum: { grandTotal: true },
      _count: { _all: true },
    }),
    canUse(PERMISSION_IDS.PURCHASES)
      ? prisma.purchase.aggregate({
          where: {
            ...branchFilter,
            status: "POSTED",
            purchaseDate: { gte: dayStart, lt: dayEnd },
          },
          _sum: { grandTotal: true },
          _count: { _all: true },
        })
      : empty,
    canUse(PERMISSION_IDS.PRODUCTS)
      ? prisma.inventoryBalance.aggregate({
          where: branchFilter,
          _sum: { quantity: true },
        })
      : empty,
    canUse(PERMISSION_IDS.COSTS)
      ? prisma.cost.aggregate({
          where: { ...branchFilter, date: today, isVoided: false },
          _sum: { amount: true },
        })
      : empty,
    canUse(PERMISSION_IDS.COSTS)
      ? prisma.fixedCost.aggregate({
          where: {
            isActive: true,
            startDate: { lte: today },
            AND: [
              { OR: [{ endDate: null }, { endDate: { gte: today } }] },
              { OR: [{ branchId: null }, { branchId: { in: fixedBranches } }] },
            ],
          },
          _sum: { amount: true },
        })
      : empty,
  ]);

  return {
    date: dayKey,
    salesAmount: sales._sum.grandTotal || new Prisma.Decimal(0),
    salesCount: sales._count._all,
    purchaseAmount: purchases._sum.grandTotal || new Prisma.Decimal(0),
    purchaseCount: purchases._count._all,
    stockQuantity: stock._sum.quantity || 0,
    costAmount: new Prisma.Decimal(costs._sum.amount || 0).plus(
      fixed._sum.amount || 0,
    ),
  };
}
