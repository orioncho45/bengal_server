import { Router } from "express";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import { requirePermission } from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import {
  listFixedCosts,
  createFixedCost,
  updateFixedCost,
  getCostSummary,
  listCosts,
  createCost,
  updateCost,
} from "../controllers/cost.controller.js";
const router = Router();
router.use(requirePermission(PERMISSION_IDS.COSTS));
function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
}
router.get("/fixed-costs", wrap(listFixedCosts));
router.post("/fixed-costs", wrap(createFixedCost));
router.patch("/fixed-costs/:id", wrap(updateFixedCost));
router.get("/costs/summary", wrap(getCostSummary));
router.get("/costs", wrap(listCosts));
router.post("/costs", wrap(createCost));
router.patch("/costs/:id", wrap(updateCost));
export default router;
