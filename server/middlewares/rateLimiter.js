import rateLimit, { ipKeyGenerator } from "express-rate-limit";

export const locationRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 15, // limit each user to 15 requests per windowMs
  keyGenerator: (req) => {
    return req.user?.id ?? ipKeyGenerator(req);
  },
  message: {
    message: "Too many requests from this user. Please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // max requests per IP
  message: {
    message: "Too many authentication attempts. Please try again later.",
  },
  keyGenerator: (req) => {
    return ipKeyGenerator(req);
  },
  standardHeaders: true, // return rate limit info in headers
  legacyHeaders: false,
});

export const passwordResetRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // limit each IP to 5 requests per windowMs
  message: {
    message: "Too many password reset attempts. Please try again later.",
  },
  keyGenerator: (req) => {
    return ipKeyGenerator(req);
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const agentRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 40, // limit each user/IP to 40 AI discovery requests per 10 minutes
  keyGenerator: (req) => {
    return req.userId ?? ipKeyGenerator(req);
  },
  message: {
    message: "Too many AI discovery requests. Please wait a moment and try again.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
