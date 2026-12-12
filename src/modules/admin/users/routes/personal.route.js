import { Router } from "express";
import personalController from "../controllers/personal.controller.js";

const router = Router();

router.get("/me", personalController.me);
router.post("/me", personalController.me);
router.patch("/", personalController.updateMe);
router.post("/updateMe", personalController.updateMe);
router.patch("/password", personalController.changePassword);

export default router;
