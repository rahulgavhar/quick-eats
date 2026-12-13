import { createClient } from "redis";

/**
 * Create a fault-tolerant Redis client that will not crash server startup
 * or hang controller requests if Redis is unreachable or offline.
 */
export async function createSafeRedisClient(url, label = "Redis") {
  const client = createClient({
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries) => {
        if (retries >= 3) {
          return false; // Stop retrying so requests don't stall on a dead host
        }
        return Math.min(retries * 500, 2000);
      },
    },
  });

  client.on("error", (err) => {
    console.error(`${label} error:`, err.code || err.message || err);
  });

  try {
    await client.connect();
    console.log(`${label} connected`);
  } catch (err) {
    console.warn(
      `${label} unavailable (${err.code || err.message}). Continuing without cache.`
    );
  }

  return client;
}
