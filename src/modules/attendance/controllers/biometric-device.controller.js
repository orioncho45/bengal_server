import bcrypt from "bcrypt";
import prisma from "../../../core/database/prisma.js";
import { dhakaDateKey, parseDateKey } from "../../common/dhaka-time.js";
import { joiningTime, statusAtCheckIn } from "../services/attendance-policy.js";
function bad(message, status = 400) {
  return Object.assign(new Error(message), {
    status,
  });
}
function id(value) {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 1) throw bad("Invalid ID.");
  return result;
}

// Device credentials are independent of user login and navbar selection.
export const recordDeviceAttendance = async (req, res) => {
  const device = await prisma.biometricDevice.findUnique({
    where: {
      code: req.params.code,
    },
  });
  const secret = String(req.get("X-Device-Secret") || "");
  if (
    !device?.isActive ||
    !secret ||
    !(await bcrypt.compare(secret, device.secretHash))
  ) {
    throw bad("Device authentication failed.", 401);
  }
  const salesmanId = id(req.body.salesmanId);
  const salesman = await prisma.salesman.findUnique({
    where: {
      id: salesmanId,
    },
  });
  if (!salesman?.isActive || salesman.branchId !== device.branchId) {
    throw bad("Salesman is not assigned to the device branch.", 409);
  }
  const event = req.body.event;
  if (!["CHECK_IN", "CHECK_OUT"].includes(event))
    throw bad("Invalid attendance event.");
  const at = req.body.at ? new Date(req.body.at) : new Date();
  if (!Number.isFinite(at.getTime())) throw bad("Invalid event timestamp.");
  const date = parseDateKey(dhakaDateKey(at));
  const key = {
    salesmanId_date: {
      salesmanId,
      date,
    },
  };
  const existing = await prisma.salesmanAttendance.findUnique({
    where: key,
  });
  if (event === "CHECK_OUT" && !existing?.checkInAt) {
    throw bad("Check-in is required before check-out.", 409);
  }
  if (event === "CHECK_OUT" && existing.checkInAt > at) {
    throw bad("Check-out cannot precede check-in.", 409);
  }
  if (existing && existing.biometricDeviceId !== device.id) {
    throw bad("Attendance for this date was recorded by another source.", 409);
  }
  const previousEventAt =
    event === "CHECK_IN" ? existing?.checkInAt : existing?.checkOutAt;
  if (previousEventAt) {
    if (previousEventAt.getTime() === at.getTime()) {
      res.json({
        data: existing,
      });
      return;
    }
    throw bad("This attendance event was already recorded.", 409);
  }
  const record = await prisma.salesmanAttendance.upsert({
    where: key,
    create: {
      salesmanId,
      branchId: device.branchId,
      biometricDeviceId: device.id,
      date,
      status:
        event === "CHECK_IN"
          ? statusAtCheckIn(at, await joiningTime())
          : "PRESENT",
      ...(event === "CHECK_IN"
        ? {
            checkInAt: at,
          }
        : {
            checkOutAt: at,
          }),
    },
    update:
      event === "CHECK_IN"
        ? {
            checkInAt: at,
            status: statusAtCheckIn(at, await joiningTime()),
          }
        : {
            checkOutAt: at,
          },
  });
  res.json({
    data: record,
  });
};
export const listDevices = async (req, res) => {
  const records = await prisma.biometricDevice.findMany({
    select: {
      id: true,
      code: true,
      name: true,
      branchId: true,
      isActive: true,
    },
    orderBy: {
      name: "asc",
    },
  });
  res.json({
    data: records,
  });
};
export const registerDevice = async (req, res) => {
  const branchId = req.branchContext.resolveWriteBranch(req.body.branchId);
  const secret = String(req.body.secret || "");
  const code = String(req.body.code || "").trim();
  const name = String(req.body.name || "").trim();
  if (!code || !name) throw bad("Device code and name are required.");
  if (secret.length < 20)
    throw bad("Device secret must be at least 20 characters.");
  const record = await prisma.biometricDevice.create({
    data: {
      code,
      name,
      secretHash: await bcrypt.hash(secret, 12),
      branchId,
    },
    select: {
      id: true,
      code: true,
      name: true,
      branchId: true,
      isActive: true,
    },
  });
  res.status(201).json({
    data: record,
  });
};
export const updateDevice = async (req, res) => {
  const name = String(req.body.name || "").trim();
  if (!name) throw bad("Device name is required.");
  if (req.body.secret && String(req.body.secret).length < 20) {
    throw bad("Device secret must be at least 20 characters.");
  }
  const data = {
    name,
    isActive: req.body.isActive !== false,
    branchId: req.branchContext.resolveWriteBranch(req.body.branchId),
    ...(req.body.secret
      ? {
          secretHash: await bcrypt.hash(String(req.body.secret), 12),
        }
      : {}),
  };
  const record = await prisma.biometricDevice.update({
    where: {
      id: id(req.params.id),
    },
    data,
    select: {
      id: true,
      code: true,
      name: true,
      branchId: true,
      isActive: true,
    },
  });
  res.json({
    data: record,
  });
};
