import prisma from "../../../core/database/prisma.js";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import {
  dhakaDateKey,
  monthDates,
  parseDateKey,
  periodFromQuery,
} from "../../common/dhaka-time.js";
import { serializableTransaction } from "../../common/transaction.js";
import { joiningTime, statusAtCheckIn } from "../services/attendance-policy.js";
const statuses = ["PRESENT", "ABSENT", "LATE", "HALF_DAY", "LEAVE", "HOLIDAY"];
function bad(message, status = 400) {
  return Object.assign(new Error(message), {
    status,
  });
}
function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
}
function id(value, label = "ID") {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) {
    throw bad(`${label} must be a positive integer.`);
  }
  return number;
}
function paging(query, maximum = 100) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(maximum, Math.max(1, Number(query.limit) || 10));
  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}
function sendPage(res, items, total, page, limit, extras = {}) {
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
function parseTimestamp(value, label) {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(String(value))) {
    throw bad(`${label} must include a timezone offset.`);
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw bad(`${label} is invalid.`);
  }
  return date;
}
function attendanceValues(input, existing = {}, cutoff = "09:00") {
  let status = input.status ?? existing.status;
  if (!statuses.includes(status)) {
    throw bad("A valid attendance status is required.");
  }
  const checkInAt =
    input.checkInAt === undefined
      ? existing.checkInAt || null
      : parseTimestamp(input.checkInAt, "Check-in");
  const checkOutAt =
    input.checkOutAt === undefined
      ? existing.checkOutAt || null
      : parseTimestamp(input.checkOutAt, "Check-out");
  if (checkInAt && !["HOLIDAY", "LEAVE", "HALF_DAY"].includes(status)) {
    status = statusAtCheckIn(checkInAt, cutoff);
  }
  if (checkOutAt && !checkInAt) {
    throw bad("Check-in is required before check-out.");
  }
  if (checkInAt && checkOutAt && checkOutAt < checkInAt) {
    throw bad("Check-out cannot be before check-in.");
  }
  const notes =
    input.notes === undefined
      ? existing.notes || null
      : String(input.notes || "").trim() || null;
  if (notes && notes.length > 255) {
    throw bad("Notes must be at most 255 characters.");
  }
  return {
    status,
    checkInAt,
    checkOutAt,
    notes,
  };
}
function workMinutes(record) {
  if (!record?.checkInAt || !record?.checkOutAt) {
    return null;
  }
  return Math.floor(
    (new Date(record.checkOutAt) - new Date(record.checkInAt)) / 60000,
  );
}
function canUse(user, permissionId) {
  return user.isMainAdmin || !user.permissions.includes(permissionId);
}
function dailySummary(activeCount, grouped) {
  const counts = Object.fromEntries(statuses.map((status) => [status, 0]));
  for (const row of grouped) {
    counts[row.status] = row._count._all;
  }
  return {
    ...counts,
    UNMARKED: Math.max(
      0,
      activeCount - grouped.reduce((sum, row) => sum + row._count._all, 0),
    ),
  };
}
async function monthlyReport(query, branchContext, maximum = 100) {
  const month = String(query.month || dhakaDateKey().slice(0, 7));
  const dates = monthDates(month);
  const first = parseDateKey(dates[0]);
  const last = parseDateKey(dates.at(-1));
  const { page, limit, skip } = paging(query, maximum);
  const keyword = String(query.keyword || "")
    .trim()
    .slice(0, 100);
  const where = {
    isActive: true,
    branchId: {
      in: branchContext.selectedId
        ? [branchContext.selectedId]
        : branchContext.branchIds,
    },
    ...(query.salesmanId
      ? {
          id: id(query.salesmanId, "Salesman"),
        }
      : {}),
    ...(keyword
      ? {
          OR: ["name", "code"].map((field) => ({
            [field]: {
              contains: keyword,
              mode: "insensitive",
            },
          })),
        }
      : {}),
  };
  const [salesmen, total] = await prisma.$transaction([
    prisma.salesman.findMany({
      where,
      orderBy: {
        name: "asc",
      },
      skip,
      take: limit,
      select: {
        id: true,
        code: true,
        name: true,
        branchId: true,
      },
    }),
    prisma.salesman.count({
      where,
    }),
  ]);
  const records = await prisma.salesmanAttendance.findMany({
    where: {
      ...branchContext.filter,
      salesmanId: {
        in: salesmen.map((salesman) => salesman.id),
      },
      date: {
        gte: first,
        lte: last,
      },
    },
  });
  const holidays = await prisma.holiday.findMany({
    where: {
      date: {
        gte: first,
        lte: last,
      },
      OR: [
        {
          branchId: null,
        },
        {
          branchId: {
            in: branchContext.selectedId
              ? [branchContext.selectedId]
              : branchContext.branchIds,
          },
        },
      ],
    },
  });
  const isHoliday = (date, branchId) =>
    holidays.some(
      (holiday) =>
        dhakaDateKey(holiday.date) === date &&
        (holiday.branchId === null || holiday.branchId === branchId),
    );
  const bySalesman = new Map();
  for (const record of records) {
    const entries = bySalesman.get(record.salesmanId) || new Map();
    entries.set(dhakaDateKey(record.date), record);
    bySalesman.set(record.salesmanId, entries);
  }
  const items = salesmen.map((salesman) => {
    const recordsByDate = bySalesman.get(salesman.id) || new Map();
    const counts = Object.fromEntries(statuses.map((status) => [status, 0]));
    let workingMinutes = 0;
    const days = Object.fromEntries(
      dates.map((date) => {
        const record = recordsByDate.get(date);
        if (record) {
          counts[record.status] += 1;
          workingMinutes += workMinutes(record) || 0;
        }
        if (!record && isHoliday(date, salesman.branchId)) counts.HOLIDAY += 1;
        return [
          date,
          record?.status ||
            (isHoliday(date, salesman.branchId) ? "HOLIDAY" : null),
        ];
      }),
    );
    return {
      ...salesman,
      days,
      counts: {
        ...counts,
        UNMARKED:
          dates.length -
          recordsByDate.size -
          dates.filter(
            (date) =>
              isHoliday(date, salesman.branchId) && !recordsByDate.has(date),
          ).length,
      },
      workingMinutes,
    };
  });
  return {
    items,
    total,
    page,
    limit,
    dates,
    month,
  };
}
export const handleAttendance1 = async (req, res) => {
  const key = req.query.date || dhakaDateKey();
  const date = parseDateKey(key);
  const { page, limit, skip } = paging(req.query);
  const keyword = String(req.query.keyword || "")
    .trim()
    .slice(0, 100);
  const where = {
    isActive: true,
    branchId: {
      in: req.branchContext.selectedId
        ? [req.branchContext.selectedId]
        : req.branchContext.branchIds,
    },
    ...(keyword
      ? {
          OR: ["name", "code"].map((field) => ({
            [field]: {
              contains: keyword,
              mode: "insensitive",
            },
          })),
        }
      : {}),
  };
  const [salesmen, total, activeCount, grouped] = await Promise.all([
    prisma.salesman.findMany({
      where,
      orderBy: {
        name: "asc",
      },
      skip,
      take: limit,
      include: {
        attendance: {
          where: {
            date,
            ...req.branchContext.filter,
          },
          take: 1,
        },
      },
    }),
    prisma.salesman.count({
      where,
    }),
    prisma.salesman.count({
      where,
    }),
    prisma.salesmanAttendance.groupBy({
      by: ["status"],
      where: {
        date,
        ...req.branchContext.filter,
        salesman: {
          is: {
            isActive: true,
          },
        },
      },
      _count: {
        _all: true,
      },
    }),
  ]);
  const holidays = await prisma.holiday.findMany({
    where: {
      date,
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
    },
  });
  const allSalesmen = await prisma.salesman.findMany({
    where,
    select: {
      id: true,
      branchId: true,
    },
  });
  const marked = await prisma.salesmanAttendance.findMany({
    where: {
      date,
      ...req.branchContext.filter,
    },
    select: {
      salesmanId: true,
    },
  });
  const markedIds = new Set(marked.map((item) => item.salesmanId));
  const isHoliday = (branchId) =>
    holidays.some(
      (holiday) => holiday.branchId === null || holiday.branchId === branchId,
    );
  const automaticHolidays = allSalesmen.filter(
    (salesman) => !markedIds.has(salesman.id) && isHoliday(salesman.branchId),
  ).length;
  const items = salesmen.map((salesman) => {
    const record = salesman.attendance[0];
    return {
      id: salesman.id,
      salesmanId: salesman.id,
      branchId: salesman.branchId,
      code: salesman.code,
      name: salesman.name,
      attendanceId: record?.id || null,
      status:
        record?.status || (isHoliday(salesman.branchId) ? "HOLIDAY" : null),
      checkInAt: record?.checkInAt || null,
      checkOutAt: record?.checkOutAt || null,
      notes: record?.notes || null,
      workingMinutes: workMinutes(record),
    };
  });
  sendPage(res, items, total, page, limit, {
    date: key,
    summary: {
      ...dailySummary(activeCount, grouped),
      HOLIDAY:
        (grouped.find((item) => item.status === "HOLIDAY")?._count._all || 0) +
        automaticHolidays,
      UNMARKED: Math.max(0, activeCount - markedIds.size - automaticHolidays),
    },
  });
};
export const handleAttendance2 = async (req, res) => {
  const salesmanId = id(req.body.salesmanId, "Salesman");
  const branchId = req.branchContext.resolveWriteBranch(req.body.branchId);
  const salesman = await prisma.salesman.findUnique({
    where: {
      id: salesmanId,
    },
  });
  if (!salesman || salesman.branchId !== branchId) {
    throw bad("Salesman is not assigned to this branch.", 409);
  }
  const date = parseDateKey(req.body.date || dhakaDateKey());
  const values = attendanceValues(req.body, {}, await joiningTime());
  const record = await prisma.salesmanAttendance.create({
    data: {
      salesmanId,
      branchId,
      date,
      ...values,
      createdById: req.user.id,
      updatedById: req.user.id,
    },
  });
  res.status(201).json({
    data: {
      ...record,
      workingMinutes: workMinutes(record),
    },
  });
};
export const handleAttendance3 = async (req, res) => {
  const date = parseDateKey(req.body.date || dhakaDateKey());
  const items = req.body.items;
  if (!Array.isArray(items) || !items.length || items.length > 500) {
    throw bad("Bulk attendance requires 1 to 500 records.");
  }
  const salesmanIds = items.map((item) => id(item.salesmanId, "Salesman"));
  const branchId = req.branchContext.resolveWriteBranch(req.body.branchId);
  const assigned = await prisma.salesman.count({
    where: {
      id: {
        in: salesmanIds,
      },
      branchId,
    },
  });
  if (assigned !== salesmanIds.length) {
    throw bad("Every salesman must be assigned to this branch.", 409);
  }
  if (new Set(salesmanIds).size !== salesmanIds.length) {
    throw bad("A salesman can appear only once in a bulk request.");
  }
  const records = await serializableTransaction(async (tx) => {
    const cutoff = await joiningTime();
    const existing = await tx.salesmanAttendance.findMany({
      where: {
        date,
        salesmanId: {
          in: salesmanIds,
        },
      },
    });
    for (const record of existing) {
      if (record.branchId) req.branchContext.requireAccess(record.branchId);
    }
    const byId = new Map(existing.map((record) => [record.salesmanId, record]));
    if (
      existing.length < items.length &&
      !canUse(req.user, PERMISSION_IDS.ATTENDANCE_MARK)
    ) {
      throw bad("Marking new attendance requires mark permission.", 403);
    }
    if (existing.length && !canUse(req.user, PERMISSION_IDS.ATTENDANCE_EDIT)) {
      throw bad("Editing existing attendance requires edit permission.", 403);
    }
    const result = [];
    for (const item of items) {
      const previous = byId.get(Number(item.salesmanId));
      const values = attendanceValues(item, previous, cutoff);
      if (previous) {
        result.push(
          await tx.salesmanAttendance.update({
            where: {
              id: previous.id,
            },
            data: {
              ...values,
              updatedById: req.user.id,
            },
          }),
        );
      } else {
        result.push(
          await tx.salesmanAttendance.create({
            data: {
              salesmanId: Number(item.salesmanId),
              branchId,
              date,
              ...values,
              createdById: req.user.id,
              updatedById: req.user.id,
            },
          }),
        );
      }
    }
    return result;
  });
  res.json({
    data: records.map((record) => ({
      ...record,
      workingMinutes: workMinutes(record),
    })),
  });
};
export const handleAttendance4 = async (req, res) => {
  const recordId = id(req.params.id);
  const previous = await prisma.salesmanAttendance.findUnique({
    where: {
      id: recordId,
    },
  });
  if (!previous) {
    throw bad("Attendance record not found.", 404);
  }
  if (previous.branchId) req.branchContext.requireAccess(previous.branchId);
  const record = await prisma.salesmanAttendance.update({
    where: {
      id: recordId,
    },
    data: {
      ...attendanceValues(req.body, previous, await joiningTime()),
      updatedById: req.user.id,
    },
  });
  res.json({
    data: {
      ...record,
      workingMinutes: workMinutes(record),
    },
  });
};
export const handleAttendance5 = (action) => async (req, res) => {
  const recordId = id(req.params.id);
  const previous = await prisma.salesmanAttendance.findUnique({
    where: {
      id: recordId,
    },
  });
  if (!previous) {
    throw bad("Attendance record not found.", 404);
  }
  if (previous.branchId) req.branchContext.requireAccess(previous.branchId);
  const key = action === "check-in" ? "checkInAt" : "checkOutAt";
  const values = attendanceValues(
    {
      [key]: req.body.at || new Date().toISOString(),
    },
    previous,
    await joiningTime(),
  );
  const record = await prisma.salesmanAttendance.update({
    where: {
      id: recordId,
    },
    data: {
      ...values,
      updatedById: req.user.id,
    },
  });
  res.json({
    data: {
      ...record,
      workingMinutes: workMinutes(record),
    },
  });
};
export const handleAttendance6 = async (req, res) => {
  const period = periodFromQuery(req.query);
  const { page, limit, skip } = paging(req.query);
  const status = req.query.status ? String(req.query.status) : null;
  if (status && !statuses.includes(status)) {
    throw bad("Invalid attendance status.");
  }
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
    ...(status
      ? {
          status,
        }
      : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.salesmanAttendance.findMany({
      where,
      include: {
        salesman: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        createdBy: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
        updatedBy: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
      },
      orderBy: [
        {
          date: "desc",
        },
        {
          id: "desc",
        },
      ],
      skip,
      take: limit,
    }),
    prisma.salesmanAttendance.count({
      where,
    }),
  ]);
  sendPage(
    res,
    items.map((record) => ({
      ...record,
      workingMinutes: workMinutes(record),
    })),
    total,
    page,
    limit,
  );
};
export const handleAttendance7 = async (req, res) => {
  const period = periodFromQuery(req.query);
  const status = req.query.status ? String(req.query.status) : null;
  if (status && !statuses.includes(status)) {
    throw bad("Invalid attendance status.");
  }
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
    ...(status
      ? {
          status,
        }
      : {}),
  };
  const total = await prisma.salesmanAttendance.count({
    where,
  });
  if (total > 10000) {
    throw bad("Narrow the filters before exporting more than 10000 records.");
  }
  const records = await prisma.salesmanAttendance.findMany({
    where,
    include: {
      salesman: {
        select: {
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
        id: "desc",
      },
    ],
  });
  const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const header = [
    "Date",
    "Salesman code",
    "Salesman",
    "Status",
    "Check-in UTC",
    "Check-out UTC",
    "Working minutes",
    "Notes",
  ];
  const lines = [header.map(escape).join(",")];
  for (const record of records) {
    lines.push(
      [
        dhakaDateKey(record.date),
        record.salesman.code,
        record.salesman.name,
        record.status,
        record.checkInAt?.toISOString() || "",
        record.checkOutAt?.toISOString() || "",
        workMinutes(record) ?? "",
        record.notes || "",
      ]
        .map(escape)
        .join(","),
    );
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="attendance-history.csv"',
  );
  res.send(lines.join("\r\n"));
};
export const handleAttendance8 = async (req, res) => {
  const report = await monthlyReport(req.query, req.branchContext);
  sendPage(res, report.items, report.total, report.page, report.limit, {
    dates: report.dates,
    month: report.month,
  });
};
export const handleAttendance9 = async (req, res) => {
  const report = await monthlyReport(
    {
      ...req.query,
      page: 1,
      limit: 5000,
    },
    req.branchContext,
    5000,
  );
  if (report.total > 5000) {
    throw bad("Narrow the filters before exporting more than 5000 salesmen.");
  }
  const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const header = [
    "Code",
    "Salesman",
    ...report.dates,
    ...statuses,
    "Unmarked",
    "Working hours",
  ];
  const lines = [header.map(escape).join(",")];
  for (const item of report.items) {
    lines.push(
      [
        item.code,
        item.name,
        ...report.dates.map((date) => item.days[date] || ""),
        ...statuses.map((status) => item.counts[status]),
        item.counts.UNMARKED,
        (item.workingMinutes / 60).toFixed(2),
      ]
        .map(escape)
        .join(","),
    );
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="attendance.csv"');
  res.send(lines.join("\r\n"));
};
