import { Router } from "express";

import personalRoutes from "./personal.route.js";
import authenticate from "../../security/middlewares/auth.middleware.js";
import adminUserRoutes from "./adminUser.route.js";
const userRoutes = Router();
userRoutes.use(authenticate);
userRoutes.use("/personal", personalRoutes);
userRoutes.use("/adminUser", adminUserRoutes);
export default userRoutes;
