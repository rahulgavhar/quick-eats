import ENV from "../config/env.js";
import { createSafeRedisClient } from "./createSafeRedisClient.js";

const redisClient = await createSafeRedisClient(ENV.REDIS_URL, "Redis (User)");

export default redisClient;
