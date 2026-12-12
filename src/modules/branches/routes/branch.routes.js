import { Router } from "express";
import { requireMainAdmin } from "../../admin/security/middlewares/adminAuthorization.middleware.js";
import {
  assignUser,
  authorized,
  create,
  list,
  update,
  userAssignments,
} from "../controllers/branch.controller.js";

const router = Router();
const handle = (controller) => (req, res, next) =>
  Promise.resolve(controller(req, res)).catch(next);

router.get("/branches/authorized", authorized);
router.get("/branches", requireMainAdmin, handle(list));
router.post("/branches", requireMainAdmin, handle(create));
router.patch("/branches/:id", requireMainAdmin, handle(update));
router.get("/users/:id/branches", requireMainAdmin, handle(userAssignments));
router.put("/users/:id/branches", requireMainAdmin, handle(assignUser));

export default router;
