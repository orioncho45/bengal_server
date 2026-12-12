import { Router } from "express";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import { requirePermission } from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import {
  listTransfers,
  getTransfer,
  createTransfer,
  updateDraft,
  changeStatus,
} from "../controllers/stock-transfer.controller.js";
const router = Router();
router.use(requirePermission(PERMISSION_IDS.STOCK_TRANSFERS));
function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
}
router.get("/stock-transfers", wrap(listTransfers));
router.get("/stock-transfers/:id", wrap(getTransfer));
router.post("/stock-transfers", wrap(createTransfer));
router.patch("/stock-transfers/:id", wrap(updateDraft));
router.post("/stock-transfers/:id/:action", wrap(changeStatus));
export default router;
