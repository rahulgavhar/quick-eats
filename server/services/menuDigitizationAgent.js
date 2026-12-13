import fs from "fs/promises";
import axios from "axios";
import ENV from "../config/env.js";
import Item from "../models/item.model.js";

export const VALID_CATEGORIES = [
  "Appetizer",
  "Main Course",
  "Dessert",
  "Beverage",
  "Side Dish",
  "Salad",
  "Soup",
  "Snack",
  "Breakfast",
  "Lunch",
  "Dinner",
];

export const VALID_FOOD_TYPES = ["Vegetarian", "Non-Vegetarian"];

const NON_VEG_KEYWORDS = [
  "chicken",
  "mutton",
  "lamb",
  "goat",
  "beef",
  "pork",
  "fish",
  "prawn",
  "shrimp",
  "crab",
  "seafood",
  "salmon",
  "tuna",
  "egg",
  "omelette",
  "keema",
  "bacon",
  "ham",
  "salami",
  "pepperoni",
  "turkey",
  "duck",
  "meat",
];

const CATEGORY_HINTS = [
  { category: "Soup", keywords: ["soup", "shorba", "broth", "chowder", "bisque"] },
  { category: "Salad", keywords: ["salad", "caesar", "slaw", "greens", "kachumber"] },
  {
    category: "Beverage",
    keywords: [
      "tea",
      "chai",
      "coffee",
      "latte",
      "espresso",
      "juice",
      "shake",
      "smoothie",
      "lassi",
      "mojito",
      "soda",
      "cola",
      "water",
      "lemonade",
      "cooler",
    ],
  },
  {
    category: "Dessert",
    keywords: [
      "cake",
      "brownie",
      "ice cream",
      "gulab",
      "jamun",
      "halwa",
      "kheer",
      "pastry",
      "pudding",
      "tiramisu",
      "cheesecake",
      "waffle",
      "kulfi",
      "rasmalai",
      "dessert",
      "sweet",
      "mousse",
    ],
  },
  {
    category: "Breakfast",
    keywords: ["idli", "dosa", "poha", "upma", "paratha", "omelette", "pancake", "toast", "breakfast", "waffle"],
  },
  {
    category: "Appetizer",
    keywords: [
      "tikka",
      "kebab",
      "pakora",
      "samosa",
      "manchurian",
      "spring roll",
      "wings",
      "nuggets",
      "nachos",
      "bruschetta",
      "starter",
      "appetizer",
      "chilli paneer",
      "chilli chicken",
      "65",
    ],
  },
  {
    category: "Snack",
    keywords: ["burger", "sandwich", "fries", "momos", "roll", "wrap", "shawarma", "taco", "vada pav", "chaat", "bhel", "maggi"],
  },
  {
    category: "Side Dish",
    keywords: ["naan", "roti", "kulcha", "raita", "papad", "rice", "garlic bread", "dip", "chutney", "fries", "side"],
  },
  {
    category: "Main Course",
    keywords: [
      "biryani",
      "curry",
      "masala",
      "butter",
      "korma",
      "kadai",
      "dal",
      "pasta",
      "pizza",
      "noodles",
      "fried rice",
      "thali",
      "steak",
      "bowl",
      "platter",
      "paneer",
    ],
  },
];

function normalizeName(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function inferFoodType(name = "", description = "") {
  const combined = `${name} ${description}`.toLowerCase();
  if (NON_VEG_KEYWORDS.some((kw) => new RegExp(`\\b${kw}s?\\b`, "i").test(combined))) {
    return "Non-Vegetarian";
  }
  return "Vegetarian";
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function inferCategory(name = "", description = "", sectionHint = "") {
  const combined = `${sectionHint} ${name} ${description}`.toLowerCase();
  for (const rule of CATEGORY_HINTS) {
    if (
      rule.keywords.some((kw) =>
        new RegExp(`\\b${escapeRegex(kw)}s?\\b`, "i").test(combined)
      )
    ) {
      return rule.category;
    }
  }
  if (/lunch/i.test(sectionHint)) return "Lunch";
  if (/dinner/i.test(sectionHint)) return "Dinner";
  return "Main Course";
}

function inferEmoji(name = "", category = "") {
  const n = name.toLowerCase();
  if (n.includes("pizza")) return "🍕";
  if (n.includes("burger")) return "🍔";
  if (n.includes("taco")) return "🌮";
  if (n.includes("noodle") || n.includes("ramen") || n.includes("chowmein")) return "🍜";
  if (n.includes("sushi")) return "🍣";
  if (n.includes("pasta") || n.includes("spaghetti")) return "🍝";
  if (n.includes("salad") || category === "Salad") return "🥗";
  if (n.includes("soup") || category === "Soup") return "🍲";
  if (n.includes("biryani") || n.includes("curry") || n.includes("masala") || n.includes("dal")) return "🍛";
  if (n.includes("momo") || n.includes("dumpling")) return "🥟";
  if (n.includes("wrap") || n.includes("roll") || n.includes("shawarma")) return "🌯";
  if (n.includes("prawn") || n.includes("shrimp")) return "🍤";
  if (n.includes("cake") || n.includes("brownie") || category === "Dessert") return "🍰";
  if (category === "Beverage" || n.includes("chai") || n.includes("coffee") || n.includes("shake") || n.includes("juice")) return "🥤";
  return "🍽️";
}

function generateDescription(name, foodType, category) {
  const style = foodType === "Vegetarian" ? "Freshly prepared vegetarian" : "Flavorful chef-crafted";
  return `${style} ${name.toLowerCase()} served as a ${category.toLowerCase()}.`;
}

function extractJsonArrayFromText(raw) {
  const text = String(raw || "").trim();
  // Strip markdown code fences if present
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.items)) return parsed.items;
  } catch {
    const start = cleaned.indexOf("[");
    const end = cleaned.lastIndexOf("]");
    if (start !== -1 && end > start) {
      try {
        const sliced = JSON.parse(cleaned.slice(start, end + 1));
        if (Array.isArray(sliced)) return sliced;
      } catch {
        return null;
      }
    }
  }
  return null;
}

const MENU_EXTRACTION_PROMPT = `You are QuickEats Menu Digitization AI.
Analyze the provided restaurant menu (image and/or raw text) and extract every food/beverage menu item into a clean JSON object:
{
  "cuisineGuess": "string",
  "warnings": ["any ambiguous prices, blurry sections, or notes"],
  "items": [
    {
      "name": "Dish Name",
      "price": 12.99,
      "foodType": "Vegetarian" or "Non-Vegetarian",
      "category": one of ["Appetizer", "Main Course", "Dessert", "Beverage", "Side Dish", "Salad", "Soup", "Snack", "Breakfast", "Lunch", "Dinner"],
      "description": "Concise appetizing 1-sentence description (mention portion variants if menu shows e.g. Half/Full)",
      "image": "single matching food emoji like 🍕, 🍛, 🍔, 🥗, 🍰, 🥤",
      "confidence": "high" | "medium" | "low",
      "notes": "optional short note e.g. 'Half/Full price detected; used base price'"
    }
  ]
}
Rules:
1. price MUST be a positive number (if range/variants like 120/180, use the first/base number and note variants in description/notes).
2. foodType MUST be strictly "Vegetarian" or "Non-Vegetarian".
3. category MUST be strictly one of the 11 allowed strings above.
4. Return ONLY valid JSON.`;

async function callGeminiMenuExtractor({ base64Image, mimeType, rawText }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${ENV.GEMINI_MODEL}:generateContent?key=${ENV.GEMINI_API_KEY}`;

  const parts = [{ text: MENU_EXTRACTION_PROMPT }];
  if (rawText && String(rawText).trim()) {
    parts.push({ text: `Additional menu text/notes:\n${String(rawText).trim().slice(0, 8000)}` });
  }
  if (base64Image && mimeType) {
    parts.push({
      inlineData: {
        mimeType,
        data: base64Image,
      },
    });
  }

  const response = await axios.post(
    endpoint,
    {
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    },
    { timeout: 30000 }
  );

  const text =
    response.data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || "")
      .join("\n") || "";

  const parsed = JSON.parse(
    text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim()
  );
  return {
    items: Array.isArray(parsed?.items) ? parsed.items : extractJsonArrayFromText(text) || [],
    cuisineGuess: parsed?.cuisineGuess || "",
    warnings: Array.isArray(parsed?.warnings) ? parsed.warnings : [],
  };
}

async function callOpenAICompatibleMenuExtractor({
  endpoint,
  apiKey,
  model,
  base64Image,
  mimeType,
  rawText,
}) {
  const content = [{ type: "text", text: MENU_EXTRACTION_PROMPT }];
  if (rawText && String(rawText).trim()) {
    content.push({
      type: "text",
      text: `Menu text:\n${String(rawText).trim().slice(0, 8000)}`,
    });
  }
  if (base64Image && mimeType) {
    content.push({
      type: "image_url",
      image_url: {
        url: `data:${mimeType};base64,${base64Image}`,
      },
    });
  }

  const response = await axios.post(
    endpoint,
    {
      model,
      messages: [{ role: "user", content }],
      response_format: { type: "json_object" },
      temperature: 0.2,
      max_tokens: 2000,
    },
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    }
  );

  const text = response.data?.choices?.[0]?.message?.content || "{}";
  const parsed = JSON.parse(text);
  return {
    items: Array.isArray(parsed?.items) ? parsed.items : [],
    cuisineGuess: parsed?.cuisineGuess || "",
    warnings: Array.isArray(parsed?.warnings) ? parsed.warnings : [],
  };
}

/**
 * Deterministic menu text parser fallback for pasted menus / OCR text
 * when no Vision LLM API key is configured.
 */
function parseRawMenuTextFallback(rawText) {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let currentSection = "";
  const items = [];
  const warnings = [];

  for (const line of lines) {
    // Detect section headers (short lines with no digits)
    if (!/\d/.test(line) && line.length <= 36) {
      currentSection = line.replace(/[:\-_=]+/g, "").trim();
      continue;
    }

    // Match dish name + optional separator + price (supports ₹, $, Rs, or multi-price like 120/180)
    const match = line.match(
      /^(.+?)(?:\s*[-–—:.]{2,}|\s*[-–—|]\s*|\s+)(?:₹|rs\.?|inr|\$)?\s*(\d+(?:\.\d{1,2})?)(?:\s*\/\s*(\d+(?:\.\d{1,2})?))?(?:\s*(?:only|\/-))?$/i
    );

    if (!match) continue;

    const rawName = match[1].replace(/[.\-–—:]+$/g, "").trim();
    const basePrice = Number(match[2]);
    const altPrice = match[3] ? Number(match[3]) : null;

    if (!rawName || rawName.length < 2 || !Number.isFinite(basePrice) || basePrice <= 0) {
      continue;
    }

    const foodType = inferFoodType(rawName, currentSection);
    const category = inferCategory(rawName, "", currentSection);
    const emoji = inferEmoji(rawName, category);

    let description = generateDescription(rawName, foodType, category);
    let notes = "";
    let confidence = "high";

    if (altPrice) {
      description = `${description} Available in multiple portions ($${basePrice} / $${altPrice}).`;
      notes = `Multiple prices detected (${basePrice}/${altPrice}); used ${basePrice}`;
      confidence = "medium";
    }

    items.push({
      name: rawName,
      price: basePrice,
      foodType,
      category,
      description,
      image: emoji,
      confidence,
      notes,
    });
  }

  if (items.length === 0) {
    warnings.push(
      "Could not detect dish-price pairs from the pasted text. Try formatting lines like 'Paneer Tikka - 12.99'."
    );
  }

  return { items, cuisineGuess: "", warnings };
}

function normalizeExtractedItems(rawItems, existingItems = []) {
  const existingNormalized = existingItems.map((ex) => ({
    name: ex.name,
    norm: normalizeName(ex.name),
  }));

  const seenInBatch = new Set();
  const normalized = [];

  for (const raw of rawItems) {
    const name = String(raw?.name || "").trim();
    const price = Number(raw?.price);
    if (!name || !Number.isFinite(price) || price < 0) continue;

    const foodType = VALID_FOOD_TYPES.includes(raw?.foodType)
      ? raw.foodType
      : inferFoodType(name, raw?.description || "");

    const category = VALID_CATEGORIES.includes(raw?.category)
      ? raw.category
      : inferCategory(name, raw?.description || "");

    const description =
      String(raw?.description || "").trim() ||
      generateDescription(name, foodType, category);

    const image =
      String(raw?.image || "").trim() || inferEmoji(name, category);

    const norm = normalizeName(name);
    const matchedExisting = existingNormalized.find(
      (ex) =>
        ex.norm === norm ||
        (norm.length >= 5 && ex.norm.includes(norm)) ||
        (ex.norm.length >= 5 && norm.includes(ex.norm))
    );

    const isBatchDuplicate = seenInBatch.has(norm);
    seenInBatch.add(norm);

    const isDuplicate = Boolean(matchedExisting) || isBatchDuplicate;
    const duplicateOf = matchedExisting
      ? matchedExisting.name
      : isBatchDuplicate
      ? name
      : null;

    normalized.push({
      name,
      price: Number(price.toFixed(2)),
      foodType,
      category,
      description,
      image,
      confidence: ["high", "medium", "low"].includes(raw?.confidence)
        ? raw.confidence
        : "medium",
      notes: String(raw?.notes || "").trim(),
      isDuplicate,
      duplicateOf,
      selected: !isDuplicate,
    });
  }

  return normalized;
}

/**
 * Digests a menu image and/or raw menu text into structured, deduplicated Item drafts
 * ready for Owner review and confirmation.
 */
export async function runMenuDigitizationAgent({
  restaurantId,
  filePath = null,
  mimeType = null,
  rawText = "",
}) {
  let base64Image = null;
  let mode = "local-fallback";
  let extraction = { items: [], cuisineGuess: "", warnings: [] };

  try {
    if (filePath) {
      const buffer = await fs.readFile(filePath);
      base64Image = buffer.toString("base64");
    }

    if (ENV.GEMINI_API_KEY) {
      try {
        extraction = await callGeminiMenuExtractor({
          base64Image,
          mimeType,
          rawText,
        });
        mode = "gemini";
      } catch (err) {
        console.warn("Gemini menu digitization failed:", err.message);
        if (rawText && String(rawText).trim()) {
          extraction = parseRawMenuTextFallback(rawText);
          extraction.warnings.unshift(
            "Vision AI request failed; parsed pasted menu text with local fallback."
          );
        } else {
          extraction.warnings.push(
            `Vision AI request failed (${err.message}). You can paste menu text below as an alternative.`
          );
        }
      }
    } else if (ENV.GROQ_API_KEY) {
      try {
        extraction = await callOpenAICompatibleMenuExtractor({
          endpoint: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: ENV.GROQ_API_KEY,
          model: base64Image ? ENV.GROQ_VISION_MODEL : ENV.GROQ_MODEL,
          base64Image,
          mimeType,
          rawText,
        });
        mode = "groq";
      } catch (err) {
        console.warn("Groq menu digitization failed:", err.message);
        if (rawText && String(rawText).trim()) {
          extraction = parseRawMenuTextFallback(rawText);
          extraction.warnings.unshift(
            "Groq AI request failed; parsed pasted menu text with local fallback."
          );
        } else {
          extraction.warnings.push(
            `Groq vision model (${ENV.GROQ_VISION_MODEL}) is not enabled for this API key. Paste menu text below, or add a Google AI Studio (AIza...) GEMINI_API_KEY / OpenAI key for image OCR.`
          );
        }
      }
    } else if (ENV.OPENAI_API_KEY) {
      try {
        extraction = await callOpenAICompatibleMenuExtractor({
          endpoint: "https://api.openai.com/v1/chat/completions",
          apiKey: ENV.OPENAI_API_KEY,
          model: ENV.OPENAI_MODEL,
          base64Image,
          mimeType,
          rawText,
        });
        mode = "openai";
      } catch (err) {
        console.warn("OpenAI menu digitization failed:", err.message);
        if (rawText && String(rawText).trim()) {
          extraction = parseRawMenuTextFallback(rawText);
          extraction.warnings.unshift(
            "Vision AI request failed; parsed pasted menu text with local fallback."
          );
        } else {
          extraction.warnings.push(
            `Vision AI request failed (${err.message}). You can paste menu text below as an alternative.`
          );
        }
      }
    } else {
      if (rawText && String(rawText).trim()) {
        extraction = parseRawMenuTextFallback(rawText);
      } else if (base64Image) {
        extraction.warnings.push(
          "Image OCR/Vision extraction requires GEMINI_API_KEY or OPENAI_API_KEY in server/.env. Paste menu text to extract immediately using local mode, or add an API key."
        );
      }
    }

    const existingItems = restaurantId
      ? await Item.find({ restaurantId }).select({ name: 1, price: 1, category: 1 }).lean()
      : [];

    const normalizedItems = normalizeExtractedItems(
      extraction.items,
      existingItems
    );

    const duplicateCount = normalizedItems.filter((i) => i.isDuplicate).length;

    return {
      mode,
      cuisineGuess: extraction.cuisineGuess || "",
      warnings: extraction.warnings || [],
      items: normalizedItems,
      summary: {
        extractedCount: normalizedItems.length,
        duplicateCount,
        existingMenuCount: existingItems.length,
      },
    };
  } finally {
    if (filePath) {
      try {
        await fs.unlink(filePath);
      } catch (unlinkErr) {
        console.error("Failed to delete temporary menu upload:", unlinkErr.message);
      }
    }
  }
}
