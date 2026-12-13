import ENV from "../config/env.js";
import { createSafeRedisClient } from "./createSafeRedisClient.js";

const redisClientRestaurant = await createSafeRedisClient(
  ENV.REDIS_RESTAURANT_URL,
  "Redis (Restaurant)"
);

export default redisClientRestaurant;
