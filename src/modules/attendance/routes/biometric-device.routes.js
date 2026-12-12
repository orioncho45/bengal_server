import { Router } from "express";
import authenticate from "../../admin/security/middlewares/auth.middleware.js";
import { branchContext } from "../../branches/middlewares/branch-context.js";
import { requireMainAdmin } from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import {
  recordDeviceAttendance,
  listDevices,
  registerDevice,
  updateDevice,
} from "../controllers/biometric-device.controller.js";
const router = Router();
function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
}
// Device credentials are independent of user login and navbar selection.
router.post("/devices/:code/attendance", wrap(recordDeviceAttendance));
router.use("/biometric-devices", authenticate, branchContext, requireMainAdmin);
router.get("/biometric-devices", wrap(listDevices));
router.post("/biometric-devices", wrap(registerDevice));
router.patch("/biometric-devices/:id", wrap(updateDevice));
export default router;
