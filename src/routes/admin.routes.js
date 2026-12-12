import { Router } from "express";
import authRoutes from "../modules/admin/auth/routes/auth.route.js";
import userRoutes from "../modules/admin/users/routes/index.js";
const router = Router();
router.use("/auth", authRoutes);
router.use("/user", userRoutes);
export default router;
