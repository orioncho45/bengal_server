import { Router } from "express";
import {
  requireMainAdmin,
  requireActionPermission,
} from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import {
  getAttendanceSettings,
  updateAttendanceSettings,
  listHolidays,
  createHoliday,
  deleteHoliday,
} from "../controllers/attendance-settings.controller.js";
const router = Router();
function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
}
router.get("/erp-settings/attendance", wrap(getAttendanceSettings));
router.patch(
  "/erp-settings/attendance",
  requireMainAdmin,
  wrap(updateAttendanceSettings),
);
router.get("/holidays", wrap(listHolidays));
router.post(
  "/holidays",
  requireActionPermission(PERMISSION_IDS.ATTENDANCE_MARK),
  wrap(createHoliday),
);
router.delete(
  "/holidays/:id",
  requireActionPermission(PERMISSION_IDS.ATTENDANCE_EDIT),
  wrap(deleteHoliday),
);
export default router;
