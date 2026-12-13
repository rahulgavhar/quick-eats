import dotenv from "dotenv";
dotenv.config();

const APP_KEYS =
  [
    "MONGO_URI",
    "JWT_SECRET",
    "CLIENT_URL",
    "OTP_EMAIL",
    "OTP_EMAIL_PASSWORD",
    "GEO_API_KEY",
    "REDIS_URL",
    "REDIS_RESTAURANT_URL",
    "CLOUDINARY_URL",
    "RAZORPAY_API",
    "RAZORPAY_KEY_SECRET",
    "GEMINI_API_KEY"
  ];

/* 1. Validate required app keys */
for (const key of APP_KEYS) {
  if (!process.env[key]) {
    throw new Error(`Missing required env variable: ${key}`);
  }
}

/* 2. Dynamically map app env */
const appEnv = Object.fromEntries(
  APP_KEYS.map((key) => [key, process.env[key]])
);

const rawGeminiKey = (process.env.GEMINI_API_KEY || "").trim();
const isGroqKeyInGeminiVar = rawGeminiKey.startsWith("gsk_");

/* 3. Normalize platform envs */
const ENV = Object.freeze({
  // App envs first so normalized provider overrides below take precedence
  ...appEnv,

  // Default envs
  PORT: Number(process.env.PORT) || 3000,
  NODE_ENV: process.env.NODE_ENV || "development",

  // Optional AI provider envs (auto-detects Groq gsk_ keys too)
  GEMINI_API_KEY: isGroqKeyInGeminiVar ? "" : rawGeminiKey,
  GEMINI_MODEL: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  GROQ_API_KEY:
    (process.env.GROQ_API_KEY || "").trim() ||
    (isGroqKeyInGeminiVar ? rawGeminiKey : ""),
  GROQ_MODEL: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
  GROQ_VISION_MODEL:
    process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct",
  OPENAI_API_KEY: (process.env.OPENAI_API_KEY || "").trim(),
  OPENAI_MODEL: process.env.OPENAI_MODEL || "gpt-4o-mini",
});

export default ENV;