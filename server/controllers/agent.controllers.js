import {
  runFoodDiscoveryAgent,
  discoverByMood,
} from "../services/discoveryAgent.js";
import { MOOD_PROFILES } from "../services/discoveryAgentTools.js";
import {
  runMenuDigitizationAgent,
  VALID_CATEGORIES,
  VALID_FOOD_TYPES,
} from "../services/menuDigitizationAgent.js";
import {
  runOrderSupportAgent,
  executeConfirmedSupportAction,
} from "../services/orderSupportAgent.js";
import RestaurantProfile from "../models/restaurantProfile.model.js";
import Item from "../models/item.model.js";
import fs from "fs/promises";

/**
 * POST /api/agent/discover
 * Conversational + Voice Food Discovery & Cart Builder Agent
 */
export const discoverWithAgent = async (req, res) => {
  try {
    const {
      message,
      history = [],
      mood = "",
      inputMode = "text",
      coords = null,
      radiusKm = 5,
      nearbyRestaurantIds = [],
    } = req.body || {};

    if ((!message || !String(message).trim()) && !mood) {
      return res.status(400).json({
        message: "Please enter a food craving, voice transcript, or select a mood.",
      });
    }

    const effectiveMessage =
      message && String(message).trim()
        ? String(message).trim().slice(0, 800)
        : `Suggest dishes for a ${mood} mood nearby`;

    const result = await runFoodDiscoveryAgent(
      {
        message: effectiveMessage,
        history: Array.isArray(history) ? history : [],
        mood,
        inputMode,
      },
      {
        userId: req.userId,
        coords,
        radiusKm,
        nearbyRestaurantIds: Array.isArray(nearbyRestaurantIds)
          ? nearbyRestaurantIds
          : [],
      }
    );

    return res.status(200).json(result);
  } catch (error) {
    console.error("Error in discoverWithAgent:", error);
    return res.status(500).json({ message: "Failed to process AI discovery request." });
  }
};

/**
 * POST /api/agent/mood
 * Fast Mood-Based Discovery endpoint
 */
export const discoverMoodItems = async (req, res) => {
  try {
    const {
      mood = "comfort",
      foodType,
      maxPrice,
      coords = null,
      radiusKm = 5,
      nearbyRestaurantIds = [],
    } = req.body || {};

    if (!MOOD_PROFILES[mood]) {
      return res.status(400).json({
        message: "Invalid mood selected.",
        availableMoods: Object.keys(MOOD_PROFILES),
      });
    }

    const result = await discoverByMood(
      {
        mood,
        foodType,
        maxPrice,
        radiusKm,
        nearbyRestaurantIds: Array.isArray(nearbyRestaurantIds)
          ? nearbyRestaurantIds
          : [],
      },
      coords
    );

    return res.status(200).json(result);
  } catch (error) {
    console.error("Error in discoverMoodItems:", error);
    return res.status(500).json({ message: "Failed to fetch mood recommendations." });
  }
};

/**
 * GET /api/agent/moods
 * Return available mood presets for the frontend discovery bar
 */
export const listMoodProfiles = async (_req, res) => {
  const moods = Object.values(MOOD_PROFILES).map(({ id, label, description }) => ({
    id,
    label,
    description,
  }));
  return res.status(200).json({ moods });
};

/**
 * POST /api/agent/menu/digitize
 * Owner-only AI Menu Digitization pipeline (menu image and/or raw menu text -> structured JSON drafts)
 */
export const digitizeMenuWithAgent = async (req, res) => {
  const filePath = req.file?.path || null;
  const mimeType = req.file?.mimetype || null;

  try {
    const rawText = req.body?.rawText || "";

    if (!filePath && !String(rawText).trim()) {
      return res.status(400).json({
        message: "Please upload a menu card image or paste menu text to digitize.",
      });
    }

    const allowedImageTypes = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/gif",
    ];
    if (filePath && !allowedImageTypes.includes(String(mimeType).toLowerCase())) {
      try {
        await fs.unlink(filePath);
      } catch {
        // ignore cleanup error
      }
      return res.status(400).json({
        message: "Unsupported image format. Please upload JPG, PNG, or WEBP.",
      });
    }

    const profile = await RestaurantProfile.findOne({ owner: req.userId }).lean();
    if (!profile) {
      if (filePath) {
        try {
          await fs.unlink(filePath);
        } catch {
          // ignore
        }
      }
      return res.status(404).json({
        message: "Please create your restaurant before digitizing a menu.",
      });
    }

    const result = await runMenuDigitizationAgent({
      restaurantId: profile.restaurantId,
      filePath,
      mimeType,
      rawText,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error("Error in digitizeMenuWithAgent:", error);
    return res.status(500).json({
      message: "Failed to digitize menu. Please try again.",
    });
  }
};

/**
 * POST /api/agent/menu/bulk-save
 * Save owner-verified menu items from the digitization review table into MongoDB
 */
export const bulkCreateDigitizedItems = async (req, res) => {
  try {
    const { items } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        message: "Please provide at least one verified menu item to save.",
      });
    }

    const profile = await RestaurantProfile.findOne({ owner: req.userId });
    if (!profile) {
      return res.status(404).json({
        message: "Restaurant profile not found for this owner.",
      });
    }

    const sanitizedDocs = [];
    for (const entry of items.slice(0, 60)) {
      const name = String(entry?.name || "").trim();
      const description = String(entry?.description || "").trim();
      const price = Number(entry?.price);
      const foodType = VALID_FOOD_TYPES.includes(entry?.foodType)
        ? entry.foodType
        : "Vegetarian";
      const category = VALID_CATEGORIES.includes(entry?.category)
        ? entry.category
        : "Main Course";
      const image = String(entry?.image || "🍽️").trim() || "🍽️";

      if (!name || !description || !Number.isFinite(price) || price < 0) {
        continue;
      }

      sanitizedDocs.push({
        name,
        description,
        price: Number(price.toFixed(2)),
        restaurantId: profile.restaurantId,
        foodType,
        category,
        image,
      });
    }

    if (sanitizedDocs.length === 0) {
      return res.status(400).json({
        message:
          "None of the submitted items passed validation (name, description, and valid price are required).",
      });
    }

    const createdItems = await Item.insertMany(sanitizedDocs);
    const createdIds = createdItems.map((doc) => doc._id);

    await RestaurantProfile.findByIdAndUpdate(profile._id, {
      $push: { items: { $each: createdIds } },
    });

    return res.status(201).json({
      message: `Added ${createdItems.length} menu item(s) successfully.`,
      count: createdItems.length,
      items: createdItems,
    });
  } catch (error) {
    console.error("Error in bulkCreateDigitizedItems:", error);
    return res.status(500).json({
      message: "Failed to save digitized menu items.",
    });
  }
};

/**
 * POST /api/agent/support
 * Proactive Order Support & Live Delivery Assistant
 */
export const supportOrderWithAgent = async (req, res) => {
  try {
    const { message, orderId = null, history = [] } = req.body || {};

    if (!message || !String(message).trim()) {
      return res.status(400).json({
        message: "Please enter a question about your order or delivery.",
      });
    }

    const result = await runOrderSupportAgent(
      {
        message: String(message).trim().slice(0, 800),
        orderId,
        history: Array.isArray(history) ? history : [],
      },
      { userId: req.userId, orderId }
    );

    return res.status(200).json(result);
  } catch (error) {
    console.error("Error in supportOrderWithAgent:", error);
    return res.status(500).json({
      message: "Failed to check order support status.",
    });
  }
};

/**
 * POST /api/agent/support/execute
 * Execute a user-confirmed order support action (cancel_order or nudge_dispatch)
 */
export const executeOrderSupportAction = async (req, res) => {
  try {
    const { actionType, orderId } = req.body || {};

    if (!actionType || !orderId) {
      return res.status(400).json({
        message: "actionType and orderId are required.",
      });
    }

    const result = await executeConfirmedSupportAction({
      userId: req.userId,
      actionType,
      orderId,
    });

    return res.status(result.statusCode || 200).json(result);
  } catch (error) {
    console.error("Error in executeOrderSupportAction:", error);
    return res.status(500).json({
      message: "Failed to execute support action.",
    });
  }
};
