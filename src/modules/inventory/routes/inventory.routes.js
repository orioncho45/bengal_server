import { Router } from "express";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import {
  requireActionPermission,
  requirePermission,
} from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import {
  exportBalances,
  getBalances,
  getMovements,
  getSummary,
} from "../controllers/inventory.controller.js";

const router = Router();
const handle = (controller) => (req, res, next) =>
  Promise.resolve(controller(req, res)).catch(next);

router.use(requirePermission(PERMISSION_IDS.PRODUCTS));
router.get("/inventory/summary", handle(getSummary));
router.get("/inventory/balances", handle(getBalances));
router.get("/inventory/movements", handle(getMovements));
router.get(
  "/inventory/export",
  requireActionPermission(PERMISSION_IDS.REPORT_EXPORT),
  handle(exportBalances),
);

export default router;
