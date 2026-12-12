import prisma from "../../../core/database/prisma.js";
import { parseDateKey } from "../../common/dhaka-time.js";
function bad(message, status = 400) {
  return Object.assign(new Error(message), {
    status,
  });
}
export const getAttendanceSettings = async (req, res) => {
  const setting = await prisma.erpSetting.findUnique({
    where: {
      id: 1,
    },
  });
  res.json({
    data: setting,
  });
};
export const updateAttendanceSettings = async (req, res) => {
  const joiningTime = String(req.body.joiningTime || "");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(joiningTime)) {
    throw bad("Joining time must use HH:mm.");
  }
  const setting = await prisma.erpSetting.update({
    where: {
      id: 1,
    },
    data: {
      joiningTime,
    },
  });
  res.json({
    data: setting,
  });
};
export const listHolidays = async (req, res) => {
  const year = Number(req.query.year) || new Date().getUTCFullYear();
  const month = Number(req.query.month) || new Date().getUTCMonth() + 1;
  if (year < 2000 || year > 2100 || month < 1 || month > 12) {
    throw bad("Invalid calendar month.");
  }
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  const branchIds = req.branchContext.selectedId
    ? [req.branchContext.selectedId]
    : req.branchContext.branchIds;
  const records = await prisma.holiday.findMany({
    where: {
      date: {
        gte: start,
        lt: end,
      },
      OR: [
        {
          branchId: null,
        },
        {
          branchId: {
            in: branchIds,
          },
        },
      ],
    },
    include: {
      branch: {
        select: {
          name: true,
          code: true,
        },
      },
    },
    orderBy: {
      date: "asc",
    },
  });
  res.json({
    data: records,
  });
};
export const createHoliday = async (req, res) => {
  const date = parseDateKey(req.body.date);
  const name = String(req.body.name || "").trim();
  if (!name || name.length > 100) throw bad("Holiday name is required.");
  const branchId = req.body.branchId
    ? req.branchContext.resolveWriteBranch(req.body.branchId)
    : null;
  if (!branchId && !req.user.isMainAdmin) {
    throw bad(
      "Only the main administrator can set company-wide holidays.",
      403,
    );
  }
  const existing = await prisma.holiday.findFirst({
    where: {
      date,
      branchId,
    },
  });
  if (existing)
    throw bad("A holiday already exists for this date and branch.", 409);
  const record = await prisma.holiday.create({
    data: {
      date,
      name,
      branchId,
    },
  });
  res.status(201).json({
    data: record,
  });
};
export const deleteHoliday = async (req, res) => {
  const holidayId = Number(req.params.id);
  if (!Number.isSafeInteger(holidayId)) throw bad("Invalid holiday ID.");
  const existing = await prisma.holiday.findUnique({
    where: {
      id: holidayId,
    },
  });
  if (!existing) throw bad("Holiday not found.", 404);
  if (existing.branchId) req.branchContext.requireAccess(existing.branchId);
  else if (!req.user.isMainAdmin)
    throw bad(
      "Only the main administrator can remove company-wide holidays.",
      403,
    );
  await prisma.holiday.delete({
    where: {
      id: holidayId,
    },
  });
  res.status(204).end();
};
