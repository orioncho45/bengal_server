import { Router } from "express";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import { requireActionPermission } from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import {
  updateRate,
  getSalesmanDashboard,
  getOverview,
  getDaily,
  getPayments,
  createPayment,
  cancelPayment,
  getLedger,
  exportOverview,
} from "../controllers/commission.controller.js";
const router = Router();
function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
}
router.patch(
  "/salesmen/:id/commission-rate",
  requireActionPermission(PERMISSION_IDS.COMMISSION_RATES),
  wrap(updateRate),
);
router.get(
  "/salesmen/:id/dashboard",
  requireActionPermission(PERMISSION_IDS.SALESMEN),
  wrap(getSalesmanDashboard),
);
router.get(
  "/commissions/overview",
  requireActionPermission(PERMISSION_IDS.COMMISSIONS_VIEW),
  wrap(getOverview),
);
router.get(
  "/commissions/daily",
  requireActionPermission(PERMISSION_IDS.COMMISSIONS_VIEW),
  wrap(getDaily),
);
router.get(
  "/commissions/payments",
  requireActionPermission(PERMISSION_IDS.COMMISSIONS_VIEW),
  wrap(getPayments),
);
router.post(
  "/commission-payments",
  requireActionPermission(PERMISSION_IDS.COMMISSION_PAYMENTS_CREATE),
  wrap(createPayment),
);
router.post(
  "/commission-payments/:id/cancel",
  requireActionPermission(PERMISSION_IDS.COMMISSION_PAYMENTS_CANCEL),
  wrap(cancelPayment),
);
router.get(
  "/commissions/ledger",
  requireActionPermission(PERMISSION_IDS.COMMISSION_LEDGER_VIEW),
  wrap(getLedger),
);
router.get(
  "/commissions/export",
  requireActionPermission(PERMISSION_IDS.COMMISSIONS_VIEW),
  requireActionPermission(PERMISSION_IDS.REPORT_EXPORT),
  wrap(exportOverview),
);
export default router;
