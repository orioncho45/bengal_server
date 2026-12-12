import { Router } from "express";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import {
  requireActionPermission,
  requirePermission,
} from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import { bad, wrap } from "../../common/erp-helpers.js";
import {
  handleTransactions1,
  handleTransactions2,
  handleTransactions3,
  handleTransactions4,
  handleTransactions5,
  handleTransactions6,
} from "../controllers/transaction.controller.js";
const router = Router();
for (const [path, model, permission] of [
  ["purchases", "purchase", PERMISSION_IDS.PURCHASES],
  ["sales", "sale", PERMISSION_IDS.SALES],
]) {
  const route = Router();
  route.use(requirePermission(permission));
  if (model === "sale") {
    route.post(
      "/pos",
      requireActionPermission(PERMISSION_IDS.SALES * 10 + 4),
      wrap(handleTransactions1(path, model, permission)),
    );
  }
  route.get("/", wrap(handleTransactions2(path, model, permission)));
  route.get("/:id", wrap(handleTransactions3(path, model, permission)));
  route.post(
    "/",
    requireActionPermission(permission * 10 + 4),
    wrap(handleTransactions4(path, model, permission)),
  );
  route.delete("/:id", wrap(handleTransactions5(path, model, permission)));
  route.patch(
    "/:id",
    requireActionPermission(permission * 10 + 2),
    wrap(handleTransactions6(path, model, permission)),
  );
  router.use(`/${path}`, route);
}
router.use((error, req, res, next) => {
  if (error.code === "P2002")
    return next(bad("A record with this unique value already exists.", 409));
  if (error.code === "P2003")
    return next(
      bad("This record is in use or references a missing record.", 409),
    );
  if (error.code === "P2025")
    return next(bad("Record not found or already changed.", 409));
  return next(error);
});
export default router;
