import prisma from "../../../core/database/prisma.js";

export async function joiningTime() {
  const setting = await prisma.erpSetting.findUnique({ where: { id: 1 } });
  return setting?.joiningTime || "09:00";
}

export function statusAtCheckIn(checkInAt, cutoff) {
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(checkInAt);
  return time > cutoff ? "LATE" : "PRESENT";
}
