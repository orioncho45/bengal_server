import { models } from "../config/catalog-models.js";
import { Router } from "express";
import { bad, wrap } from "../../common/erp-helpers.js";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import { requirePermission } from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import {
  handleCatalog1,
  handleCatalog2,
  handleCatalog3,
  handleCatalog4,
  handleCatalog5,
  handleCatalog6,
  handleCatalog7,
  handleCatalog8,
  handleCatalog9,
  handleCatalog10,
} from "../controllers/catalog.controller.js";
const router = Router();
function allowProductSelection(req, res, next) {
  const permissions = req.user.permissions || [];
  if (
    req.user.isMainAdmin ||
    [
      PERMISSION_IDS.PRODUCTS,
      PERMISSION_IDS.PURCHASES,
      PERMISSION_IDS.SALES,
    ].some((id) => !permissions.includes(id))
  ) {
    return next();
  }
  return next(bad("You do not have permission to select products.", 403));
}
router.get("/product-families", allowProductSelection, wrap(handleCatalog1));
router.get(
  "/product-families/variants",
  allowProductSelection,
  wrap(handleCatalog2),
);
router.get(
  "/products/:id/branch-inventory",
  requirePermission(PERMISSION_IDS.PRODUCTS),
  wrap(handleCatalog3),
);
router.get(
  "/products/resolve-sku",
  allowProductSelection,
  wrap(handleCatalog4),
);
router.post(
  "/products/batch",
  requirePermission(PERMISSION_IDS.PRODUCTS),
  wrap(handleCatalog5),
);
for (const [path, config] of Object.entries(models)) {
  const route = Router();
  route.use(requirePermission(config.permission));
  route.get("/", wrap(handleCatalog6(path, config)));
  route.get("/:id", wrap(handleCatalog7(path, config)));
  route.post("/", wrap(handleCatalog8(path, config)));
  route.patch("/:id", wrap(handleCatalog9(path, config)));
  route.delete("/:id", wrap(handleCatalog10(path, config)));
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
