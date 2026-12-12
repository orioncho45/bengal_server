import { Router } from "express";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import { requireActionPermission } from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import {
  handleAttendance1,
  handleAttendance2,
  handleAttendance3,
  handleAttendance4,
  handleAttendance5,
  handleAttendance6,
  handleAttendance7,
  handleAttendance8,
  handleAttendance9,
} from "../controllers/attendance.controller.js";
const router = Router();
function bad(message, status = 400) {
  return Object.assign(new Error(message), {
    status,
  });
}
function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
}
function canUse(user, permissionId) {
  return user.isMainAdmin || !user.permissions.includes(permissionId);
}
router.get(
  "/attendance/daily",
  requireActionPermission(PERMISSION_IDS.ATTENDANCE_VIEW),
  wrap(handleAttendance1),
);
router.post(
  "/attendance",
  requireActionPermission(PERMISSION_IDS.ATTENDANCE_MARK),
  wrap(handleAttendance2),
);
router.post(
  "/attendance/bulk",
  (req, res, next) => {
    if (
      canUse(req.user, PERMISSION_IDS.ATTENDANCE_MARK) ||
      canUse(req.user, PERMISSION_IDS.ATTENDANCE_EDIT)
    ) {
      return next();
    }
    return next(bad("Attendance write permission is required.", 403));
  },
  wrap(handleAttendance3),
);
router.put(
  "/attendance/:id",
  requireActionPermission(PERMISSION_IDS.ATTENDANCE_EDIT),
  wrap(handleAttendance4),
);
for (const action of ["check-in", "check-out"]) {
  router.post(
    `/attendance/:id/${action}`,
    requireActionPermission(PERMISSION_IDS.ATTENDANCE_EDIT),
    wrap(handleAttendance5(action)),
  );
}
router.get(
  "/attendance/history",
  requireActionPermission(PERMISSION_IDS.ATTENDANCE_VIEW),
  wrap(handleAttendance6),
);
router.get(
  "/attendance/history/export",
  requireActionPermission(PERMISSION_IDS.ATTENDANCE_VIEW),
  requireActionPermission(PERMISSION_IDS.REPORT_EXPORT),
  wrap(handleAttendance7),
);
router.get(
  "/attendance/monthly",
  requireActionPermission(PERMISSION_IDS.ATTENDANCE_VIEW),
  wrap(handleAttendance8),
);
router.get(
  "/attendance/export",
  requireActionPermission(PERMISSION_IDS.ATTENDANCE_VIEW),
  requireActionPermission(PERMISSION_IDS.REPORT_EXPORT),
  wrap(handleAttendance9),
);
export default router;
