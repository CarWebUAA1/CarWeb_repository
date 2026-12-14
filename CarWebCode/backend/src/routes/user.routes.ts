import { Router } from "express";
import * as users from "../controllers/user.controller.js";
import { managerOnly, staffOnly } from "../middlewares/auth.middleware.js";
import { loginLimiter } from "../middlewares/rateLimit.js";
import * as rules from "../validators/user.validators.js";

const router = Router();

router.post("/login", loginLimiter, rules.loginRules, users.login);
router.get("/", ...managerOnly, rules.listStaffRules, users.listStaff);
router.post("/", ...managerOnly, rules.registerStaffRules, users.registerStaff);
router.put("/:id", ...managerOnly, rules.updateStaffRules, users.updateStaff);
router.delete("/:id", ...managerOnly, rules.staffIdRules, users.deleteStaff);
router.get("/me/profile", ...staffOnly, users.getOwnProfile);
router.put("/me/profile", ...staffOnly, rules.updateOwnProfileRules, users.updateOwnProfile);

export default router;
