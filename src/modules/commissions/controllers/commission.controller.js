import prisma from "../../../core/database/prisma.js";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import {
  cancelCommissionPayment,
  commissionSettings,
  createCommissionPayment,
} from "../services/commission.service.js";
import {
  dhakaDateKey,
  parseDateKey,
  periodFromQuery,
} from "../../common/dhaka-time.js";
function bad(message, status = 400) {
  return Object.assign(new Error(message), {
    status,
  });
}
function id(value, label = "ID") {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) {
    throw bad(`${label} must be a positive integer.`);
  }
  return number;
}
function pagination(query, maximum = 100) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(maximum, Math.max(1, Number(query.limit) || 10));
  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}
function pageResponse(res, items, total, page, limit, extras = {}) {
  res.json({
    data: {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      ...extras,
    },
  });
}
function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}
async function overview(query, branchContext, maximum = 100) {
  const period = periodFromQuery(query);
  const { page, limit, skip } = pagination(query, maximum);
  const keyword = String(query.keyword || "")
    .trim()
    .slice(0, 100);
  const search = keyword
    ? {
        OR: ["name", "code", "phone"].map((field) => ({
          [field]: {
            contains: keyword,
            mode: "insensitive",
          },
        })),
      }
    : {};
  const where = {
    AND: [
      search,
      {
        OR: [
          {
            branchId: {
              in: branchContext.selectedId
                ? [branchContext.selectedId]
                : branchContext.branchIds,
            },
          },
          {
            dailyCommissions: {
              some: {
                ...branchContext.filter,
                date: {
                  gte: period.fromDate,
                  lte: period.toDate,
                },
              },
            },
          },
          {
            commissionPayments: {
              some: {
                ...branchContext.filter,
                paymentDate: {
                  gte: period.fromTimestamp,
                  lt: period.toTimestamp,
                },
              },
            },
          },
        ],
      },
    ],
  };
  const sortBy = ["id", "name", "code", "commissionRate"].includes(query.sortBy)
    ? query.sortBy
    : "name";
  const sortOrder = query.sortOrder === "desc" ? "desc" : "asc";
  const [salesmen, total] = await prisma.$transaction([
    prisma.salesman.findMany({
      where,
      orderBy: {
        [sortBy]: sortOrder,
      },
      skip,
      take: limit,
      select: {
        id: true,
        code: true,
        name: true,
        commissionRate: true,
        commissionType: true,
        commissionBase: true,
        isActive: true,
      },
    }),
    prisma.salesman.count({
      where,
    }),
  ]);
  const salesmanFilter = keyword
    ? {
        salesman: {
          is: search,
        },
      }
    : {};
  const [salesTotals, paymentTotals, balanceTotals] = await Promise.all([
    prisma.dailyCommission.aggregate({
      where: {
        ...salesmanFilter,
        ...branchContext.filter,
        date: {
          gte: period.fromDate,
          lte: period.toDate,
        },
      },
      _sum: {
        totalSales: true,
        totalCommission: true,
        saleCount: true,
      },
    }),
    prisma.commissionPayment.aggregate({
      where: {
        ...salesmanFilter,
        ...branchContext.filter,
        status: "POSTED",
        paymentDate: {
          gte: period.fromTimestamp,
          lt: period.toTimestamp,
        },
      },
      _sum: {
        amount: true,
      },
    }),
    prisma.commissionBalance.aggregate({
      where: {
        salesman: {
          is: where,
        },
      },
      _sum: {
        dueAmount: true,
      },
    }),
  ]);
  const totals = {
    sales: salesTotals._sum.totalSales || 0,
    earned: salesTotals._sum.totalCommission || 0,
    paid: paymentTotals._sum.amount || 0,
    outstanding: balanceTotals._sum.dueAmount || 0,
    saleCount: salesTotals._sum.saleCount || 0,
  };
  const salesmanIds = salesmen.map((salesman) => salesman.id);
  if (!salesmanIds.length) {
    return {
      items: [],
      total,
      page,
      limit,
      period,
      totals,
    };
  }
  const [daily, payments, balances] = await Promise.all([
    prisma.dailyCommission.groupBy({
      by: ["salesmanId"],
      where: {
        salesmanId: {
          in: salesmanIds,
        },
        ...branchContext.filter,
        date: {
          gte: period.fromDate,
          lte: period.toDate,
        },
      },
      _sum: {
        totalSales: true,
        totalCommission: true,
        saleCount: true,
      },
    }),
    prisma.commissionPayment.groupBy({
      by: ["salesmanId"],
      where: {
        salesmanId: {
          in: salesmanIds,
        },
        ...branchContext.filter,
        status: "POSTED",
        paymentDate: {
          gte: period.fromTimestamp,
          lt: period.toTimestamp,
        },
      },
      _sum: {
        amount: true,
      },
    }),
    prisma.commissionBalance.findMany({
      where: {
        salesmanId: {
          in: salesmanIds,
        },
      },
    }),
  ]);
  const dailyById = new Map(daily.map((row) => [row.salesmanId, row._sum]));
  const paymentsById = new Map(
    payments.map((row) => [row.salesmanId, row._sum]),
  );
  const balancesById = new Map(balances.map((row) => [row.salesmanId, row]));
  const items = salesmen.map((salesman) => ({
    ...salesman,
    totalSales: dailyById.get(salesman.id)?.totalSales || 0,
    earned: dailyById.get(salesman.id)?.totalCommission || 0,
    saleCount: dailyById.get(salesman.id)?.saleCount || 0,
    paid: paymentsById.get(salesman.id)?.amount || 0,
    lifetimeEarned: balancesById.get(salesman.id)?.totalEarned || 0,
    lifetimePaid: balancesById.get(salesman.id)?.totalPaid || 0,
    outstanding: balancesById.get(salesman.id)?.dueAmount || 0,
  }));
  return {
    items,
    total,
    page,
    limit,
    period,
    totals,
  };
}
export const updateRate = async (req, res) => {
  const current = await prisma.salesman.findUnique({
    where: {
      id: id(req.params.id),
    },
  });
  if (!current) throw bad("Salesman not found.", 404);
  req.branchContext.requireAccess(current.branchId);
  const salesman = await prisma.salesman.update({
    where: {
      id: id(req.params.id),
    },
    data: commissionSettings(req.body),
  });
  res.json({
    data: salesman,
  });
};
export const getSalesmanDashboard = async (req, res) => {
  const salesmanId = id(req.params.id);
  const salesman = await prisma.salesman.findUnique({
    where: {
      id: salesmanId,
    },
  });
  if (!salesman) {
    throw bad("Salesman not found.", 404);
  }
  req.branchContext.requireAccess(salesman.branchId);
  const canViewCommission =
    req.user.isMainAdmin ||
    !req.user.permissions.includes(PERMISSION_IDS.COMMISSIONS_VIEW);
  const canViewAttendance =
    req.user.isMainAdmin ||
    !req.user.permissions.includes(PERMISSION_IDS.ATTENDANCE_VIEW);
  const today = dhakaDateKey();
  const month = today.slice(0, 7);
  const monthPeriod = periodFromQuery({
    period: "monthly",
    month,
  });
  const monthDateRange = {
    gte: monthPeriod.fromDate,
    lte: monthPeriod.toDate,
  };
  const [todayDaily, monthDaily, balance, todayAttendance, attendanceCounts] =
    await Promise.all([
      canViewCommission
        ? prisma.dailyCommission.aggregate({
            where: {
              salesmanId,
              date: parseDateKey(today),
              ...req.branchContext.filter,
            },
            _sum: {
              totalSales: true,
              totalCommission: true,
            },
          })
        : null,
      canViewCommission
        ? prisma.dailyCommission.aggregate({
            where: {
              salesmanId,
              ...req.branchContext.filter,
              date: monthDateRange,
            },
            _sum: {
              totalSales: true,
              totalCommission: true,
              saleCount: true,
            },
          })
        : null,
      canViewCommission
        ? prisma.commissionBalance.findUnique({
            where: {
              salesmanId,
            },
          })
        : null,
      canViewAttendance
        ? prisma.salesmanAttendance.findUnique({
            where: {
              salesmanId_date: {
                salesmanId,
                date: parseDateKey(today),
              },
            },
          })
        : null,
      canViewAttendance
        ? prisma.salesmanAttendance.groupBy({
            by: ["status"],
            where: {
              salesmanId,
              ...req.branchContext.filter,
              date: monthDateRange,
            },
            _count: {
              _all: true,
            },
          })
        : [],
    ]);
  res.json({
    data: {
      salesman:
        canViewCommission ||
        !req.user.permissions.includes(PERMISSION_IDS.COMMISSION_RATES)
          ? salesman
          : {
              ...salesman,
              commissionRate: undefined,
              commissionType: undefined,
              commissionBase: undefined,
            },
      todaySales: canViewCommission ? todayDaily?._sum.totalSales || 0 : null,
      monthSales: canViewCommission ? monthDaily._sum.totalSales || 0 : null,
      todayCommission: canViewCommission
        ? todayDaily?._sum.totalCommission || 0
        : null,
      monthCommission: canViewCommission
        ? monthDaily._sum.totalCommission || 0
        : null,
      outstanding: canViewCommission ? balance?.dueAmount || 0 : null,
      todayAttendance: canViewAttendance
        ? todayAttendance?.status || null
        : null,
      monthAttendance: canViewAttendance
        ? Object.fromEntries(
            attendanceCounts.map((row) => [row.status, row._count._all]),
          )
        : {},
    },
  });
};
export const getOverview = async (req, res) => {
  const result = await overview(req.query, req.branchContext);
  pageResponse(res, result.items, result.total, result.page, result.limit, {
    period: {
      from: result.period.from,
      to: result.period.to,
    },
    totals: result.totals,
  });
};
export const getDaily = async (req, res) => {
  const period = periodFromQuery(req.query);
  const { page, limit, skip } = pagination(req.query);
  const where = {
    ...req.branchContext.filter,
    date: {
      gte: period.fromDate,
      lte: period.toDate,
    },
    ...(req.query.salesmanId
      ? {
          salesmanId: id(req.query.salesmanId),
        }
      : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.dailyCommission.findMany({
      where,
      include: {
        salesman: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        branch: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
      },
      orderBy: [
        {
          date: "desc",
        },
        {
          salesmanId: "asc",
        },
      ],
      skip,
      take: limit,
    }),
    prisma.dailyCommission.count({
      where,
    }),
  ]);
  pageResponse(
    res,
    items.map((item) => ({
      ...item,
      id: `${item.salesmanId}:${dhakaDateKey(item.date)}:${item.branchId}`,
    })),
    total,
    page,
    limit,
  );
};
export const getPayments = async (req, res) => {
  const period = periodFromQuery(req.query);
  const { page, limit, skip } = pagination(req.query);
  const where = {
    ...req.branchContext.filter,
    paymentDate: {
      gte: period.fromTimestamp,
      lt: period.toTimestamp,
    },
    ...(req.query.salesmanId
      ? {
          salesmanId: id(req.query.salesmanId),
        }
      : {}),
    ...(req.query.status
      ? {
          status: String(req.query.status),
        }
      : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.commissionPayment.findMany({
      where,
      include: {
        salesman: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        branch: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
      },
      orderBy: {
        paymentDate: "desc",
      },
      skip,
      take: limit,
    }),
    prisma.commissionPayment.count({
      where,
    }),
  ]);
  pageResponse(res, items, total, page, limit);
};
export const createPayment = async (req, res) => {
  const branchId = req.branchContext.resolveWriteBranch(req.body.branchId);
  const payment = await createCommissionPayment(
    req.body,
    req.user.id,
    branchId,
  );
  res.status(201).json({
    data: payment,
  });
};
export const cancelPayment = async (req, res) => {
  const existing = await prisma.commissionPayment.findUnique({
    where: {
      id: id(req.params.id),
    },
  });
  if (!existing) throw bad("Payment not found.", 404);
  req.branchContext.requireAccess(existing.branchId);
  const payment = await cancelCommissionPayment(id(req.params.id), req.user.id);
  res.json({
    data: payment,
  });
};
export const getLedger = async (req, res) => {
  const period = periodFromQuery(req.query);
  const { page, limit, skip } = pagination(req.query);
  const where = {
    ...req.branchContext.filter,
    createdAt: {
      gte: period.fromTimestamp,
      lt: period.toTimestamp,
    },
    ...(req.query.salesmanId
      ? {
          salesmanId: id(req.query.salesmanId),
        }
      : {}),
    ...(req.query.type
      ? {
          type: String(req.query.type),
        }
      : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.commissionLedger.findMany({
      where,
      include: {
        salesman: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        branch: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        sale: {
          select: {
            invoiceNumber: true,
          },
        },
        payment: {
          select: {
            paymentNumber: true,
          },
        },
      },
      orderBy: {
        id: "desc",
      },
      skip,
      take: limit,
    }),
    prisma.commissionLedger.count({
      where,
    }),
  ]);
  pageResponse(
    res,
    items.map((item) => ({
      ...item,
      id: String(item.id),
    })),
    total,
    page,
    limit,
  );
};
export const exportOverview = async (req, res) => {
  const result = await overview(
    {
      ...req.query,
      page: 1,
      limit: 5000,
    },
    req.branchContext,
    5000,
  );
  if (result.total > 5000) {
    throw bad("Narrow the filters before exporting more than 5000 salesmen.");
  }
  const header = [
    "Code",
    "Salesman",
    "Period sales",
    "Period earned",
    "Period paid",
    "Lifetime outstanding",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const item of result.items) {
    lines.push(
      [
        item.code,
        item.name,
        item.totalSales,
        item.earned,
        item.paid,
        item.outstanding,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="commissions.csv"',
  );
  res.send(lines.join("\r\n"));
};
