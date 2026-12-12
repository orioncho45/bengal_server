import { Router } from "express";

import authController from "../controllers/auth.controller.js";
import personalController from "../../users/controllers/personal.controller.js";

const router = Router();

router.post("/login", authController.login);

router.post(
  "/forgot-password/request",
  personalController.requestPasswordReset,
);

router.post("/forgot-password/reset", personalController.resetPassword);

router.post("/signup", authController.signup);

export default router;
