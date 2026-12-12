import { costData, fixedData } from "../services/cost.service.js";
import { Prisma } from "@prisma/client";
import prisma from "../../../core/database/prisma.js";
import { dhakaDateKey, parseDateKey } from "../../common/dhaka-time.js";
function bad(message, status = 400) {
  return Object.assign(new Error(message), {
    status,
  });
}
function id(value) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1)
    throw bad("A valid ID is required.");
  return number;
}
function page(query) {
  const number = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
  return {
    number,
    limit,
    skip: (number - 1) * limit,
  };
}
function respondPage(res, items, total, number, limit) {
  res.json({
    data: {
      items,
      pagination: {
        total,
        page: number,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    },
  });
}
export const listFixedCosts = async (req, res) => {
  const { number, limit, skip } = page(req.query);
  const keyword = String(req.query.keyword || "")
    .trim()
    .slice(0, 100);
  const where = keyword
    ? {
        name: {
          contains: keyword,
          mode: "insensitive",
        },
      }
    : {};
  where.OR = [
    {
      branchId: null,
    },
    {
      branchId: {
        in: req.branchContext.selectedId
          ? [req.branchContext.selectedId]
          : req.branchContext.branchIds,
      },
    },
  ];
  const [items, total] = await prisma.$transaction([
    prisma.fixedCost.findMany({
      where,
      orderBy: [
        {
          isActive: "desc",
        },
        {
          name: "asc",
        },
      ],
      skip,
      take: limit,
    }),
    prisma.fixedCost.count({
      where,
    }),
  ]);
  respondPage(res, items, total, number, limit);
};
export const createFixedCost = async (req, res) => {
  const branchId = req.body.branchId
    ? req.branchContext.resolveWriteBranch(req.body.branchId)
    : req.branchContext.selectedId;
  if (!branchId && !req.user.isMainAdmin) {
    throw bad(
      "Only the main administrator can create company-wide fixed costs.",
      403,
    );
  }
  const record = await prisma.fixedCost.create({
    data: {
      ...fixedData(req.body),
      branchId,
    },
  });
  res.status(201).json({
    data: record,
  });
};
export const updateFixedCost = async (req, res) => {
  const existing = await prisma.fixedCost.findUnique({
    where: {
      id: id(req.params.id),
    },
  });
  if (!existing) throw bad("Fixed cost not found.", 404);
  if (!existing.branchId && !req.user.isMainAdmin) {
    throw bad(
      "Only the main administrator can change company-wide fixed costs.",
      403,
    );
  }
  if (existing.branchId) req.branchContext.requireAccess(existing.branchId);
  const branchId = Object.hasOwn(req.body, "branchId")
    ? req.body.branchId
      ? req.branchContext.resolveWriteBranch(req.body.branchId)
      : null
    : existing.branchId;
  if (!branchId && !req.user.isMainAdmin) {
    throw bad(
      "Only the main administrator can set a company-wide fixed cost.",
      403,
    );
  }
  const record = await prisma.fixedCost.update({
    where: {
      id: id(req.params.id),
    },
    data: {
      ...fixedData(req.body),
      branchId,
    },
  });
  res.json({
    data: record,
  });
};
export const getCostSummary = async (req, res) => {
  const date = parseDateKey(req.query.date || dhakaDateKey());
  const [fixed, manual] = await Promise.all([
    prisma.fixedCost.aggregate({
      where: {
        isActive: true,
        OR: [
          {
            branchId: null,
          },
          {
            branchId: {
              in: req.branchContext.selectedId
                ? [req.branchContext.selectedId]
                : req.branchContext.branchIds,
            },
          },
        ],
        startDate: {
          lte: date,
        },
        OR: [
          {
            endDate: null,
          },
          {
            endDate: {
              gte: date,
            },
          },
        ],
      },
      _sum: {
        amount: true,
      },
      _count: {
        _all: true,
      },
    }),
    prisma.cost.aggregate({
      where: {
        date,
        isVoided: false,
        ...req.branchContext.filter,
      },
      _sum: {
        amount: true,
      },
      _count: {
        _all: true,
      },
    }),
  ]);
  const fixedAmount = fixed._sum.amount || new Prisma.Decimal(0);
  const manualAmount = manual._sum.amount || new Prisma.Decimal(0);
  res.json({
    data: {
      date: dhakaDateKey(date),
      fixedAmount,
      manualAmount,
      totalAmount: fixedAmount.plus(manualAmount),
      fixedCount: fixed._count._all,
      manualCount: manual._count._all,
    },
  });
};
export const listCosts = async (req, res) => {
  const { number, limit, skip } = page(req.query);
  const date = parseDateKey(req.query.date || dhakaDateKey());
  const keyword = String(req.query.keyword || "")
    .trim()
    .slice(0, 100);
  const where = {
    date,
    isVoided: false,
    ...req.branchContext.filter,
    ...(keyword
      ? {
          name: {
            contains: keyword,
            mode: "insensitive",
          },
        }
      : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.cost.findMany({
      where,
      include: {
        createdBy: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
      },
      orderBy: {
        id: "desc",
      },
      skip,
      take: limit,
    }),
    prisma.cost.count({
      where,
    }),
  ]);
  respondPage(res, items, total, number, limit);
};
export const createCost = async (req, res) => {
  const record = await prisma.cost.create({
    data: {
      ...costData(req.body),
      branchId: req.branchContext.resolveWriteBranch(req.body.branchId),
      createdById: req.user.id,
    },
  });
  res.status(201).json({
    data: record,
  });
};
export const updateCost = async (req, res) => {
  const existing = await prisma.cost.findUnique({
    where: {
      id: id(req.params.id),
    },
  });
  if (!existing) throw bad("Cost not found.", 404);
  if (existing.source !== "MANUAL") {
    throw bad("Commission costs are changed through commission payments.", 409);
  }
  if (existing.branchId) req.branchContext.requireAccess(existing.branchId);
  const record = await prisma.cost.update({
    where: {
      id: id(req.params.id),
    },
    data: costData(req.body),
  });
  res.json({
    data: record,
  });
};
