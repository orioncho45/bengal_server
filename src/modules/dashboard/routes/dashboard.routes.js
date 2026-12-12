import { Router } from "express";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import { requirePermission } from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import { getSummary } from "../controllers/dashboard.controller.js";

const router = Router();
router.use(requirePermission(PERMISSION_IDS.SALES));
router.get("/dashboard/summary", (req, res, next) => {
  Promise.resolve(getSummary(req, res)).catch(next);
});

export default router;
