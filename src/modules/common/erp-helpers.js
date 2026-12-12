import { Prisma } from "@prisma/client";
import { PERMISSION_IDS } from "../admin/security/permissionIds.js";

export function bad(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

export function wrap(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res)).catch(next);
  };
}

export function int(value, label) {
  const n = Number(value);

  if (!Number.isSafeInteger(n) || n < 1) {
    throw bad(`${label} must be a positive integer.`);
  }

  return n;
}

export function money(value, label) {
  const n = Number(value);

  if (
    !Number.isFinite(n) ||
    n < 0 ||
    Math.abs(Math.round(n * 100) - n * 100) > 1e-7
  ) {
    throw bad(
      `${label} must be a nonnegative amount with at most two decimals.`,
    );
  }

  return new Prisma.Decimal(n.toFixed(2));
}

export function text(value, label, required = false) {
  const result = String(value ?? "").trim();

  if (required && !result) {
    throw bad(`${label} is required.`);
  }

  if (result.length > 255) {
    throw bad(`${label} is too long.`);
  }

  return result || null;
}

export function optionalId(value) {
  return value ? int(value, "ID") : null;
}

export function page(req, allowedSort) {
  const number = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
  const sortBy = allowedSort.includes(req.query.sortBy)
    ? req.query.sortBy
    : "id";
  return {
    number,
    limit,
    orderBy: { [sortBy]: req.query.sortOrder === "asc" ? "asc" : "desc" },
  };
}
export function sendPage(res, items, total, number, limit) {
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

function canSeeCommission(user) {
  return (
    user.isMainAdmin ||
    !user.permissions.includes(PERMISSION_IDS.COMMISSIONS_VIEW)
  );
}

export function visibleRecord(record, type, user) {
  if (canSeeCommission(user)) {
    return record;
  }

  if (
    type === "salesmen" &&
    !user.permissions.includes(PERMISSION_IDS.COMMISSION_RATES)
  ) {
    const { commissionRate, commissionType, commissionBase, ...visible } =
      record;
    return visible;
  }

  if (type === "sale") {
    const {
      commissionRate,
      commissionType,
      commissionBase,
      commissionAmount,
      ...visible
    } = record;
    if (visible.salesman) {
      const {
        commissionRate: salesmanRate,
        commissionType: salesmanType,
        commissionBase: salesmanBase,
        ...salesman
      } = visible.salesman;
      return { ...visible, salesman };
    }
    return visible;
  }

  return record;
}
