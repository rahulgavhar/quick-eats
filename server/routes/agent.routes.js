import express from "express";
import {
  discoverWithAgent,
  discoverMoodItems,
  listMoodProfiles,
  digitizeMenuWithAgent,
  bulkCreateDigitizedItems,
  supportOrderWithAgent,
  executeOrderSupportAction,
} from "../controllers/agent.controllers.js";
import { isAuth, authorizeRoles } from "../middlewares/auth.js";
import { agentRateLimiter } from "../middlewares/rateLimiter.js";
import { upload } from "../middlewares/multer.js";

const agentRouter = express.Router();

// Customer Discovery & Voice/Mood Agent routes
agentRouter.get("/moods", isAuth, authorizeRoles(["user"]), listMoodProfiles);
agentRouter.post(
  "/mood",
  isAuth,
  authorizeRoles(["user"]),
  agentRateLimiter,
  discoverMoodItems
);
agentRouter.post(
  "/discover",
  isAuth,
  authorizeRoles(["user"]),
  agentRateLimiter,
  discoverWithAgent
);

// Restaurant Owner AI Menu Digitization routes
agentRouter.post(
  "/menu/digitize",
  isAuth,
  authorizeRoles(["owner"]),
  agentRateLimiter,
  upload.single("menuImage"),
  digitizeMenuWithAgent
);
agentRouter.post(
  "/menu/bulk-save",
  isAuth,
  authorizeRoles(["owner"]),
  bulkCreateDigitizedItems
);

// Customer Proactive Order Support & Live Delivery Assistant routes
agentRouter.post(
  "/support",
  isAuth,
  authorizeRoles(["user"]),
  agentRateLimiter,
  supportOrderWithAgent
);
agentRouter.post(
  "/support/execute",
  isAuth,
  authorizeRoles(["user"]),
  executeOrderSupportAction
);

export default agentRouter;
