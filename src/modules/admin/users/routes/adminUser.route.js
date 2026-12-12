import { Router } from "express";

import { requireMainAdmin } from "../../security/middlewares/adminAuthorization.middleware.js";
import adminUserController from "../controllers/adminUser.controller.js";

const router = Router();
router.use(requireMainAdmin);

router.get("/", adminUserController.list);
router.get("/:id", adminUserController.get);
router.post("/", adminUserController.create);
router.patch("/:id", adminUserController.update);
router.patch("/:id/decision", adminUserController.decide);
router.patch("/:id/activate", adminUserController.activate);
router.patch("/:id/deactivate", adminUserController.deactivate);
router.put("/:id/permissions", adminUserController.setPermissions);

export default router;
