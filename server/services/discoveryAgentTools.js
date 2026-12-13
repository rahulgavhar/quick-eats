import mongoose from "mongoose";
import Restaurant from "../models/restaurant.model.js";
import RestaurantProfile from "../models/restaurantProfile.model.js";
import Item from "../models/item.model.js";
import User from "../models/user.model.js";

const EARTH_RADIUS_M = 6378137;

/**
 * Shared mood-to-culinary-signal profiles used by both the Mood Discovery UI
 * and the Conversational Food Discovery Agent.
 */
export const MOOD_PROFILES = {
  comfort: {
    id: "comfort",
    label: "Comfort Food",
    description: "Warm, hearty classics and soul-satisfying favorites",
    keywords: [
      "biryani",
      "butter",
      "masala",
      "pasta",
      "mac",
      "cheese",
      "curry",
      "dal",
      "khichdi",
      "noodles",
      "paneer",
      "soup",
      "pizza",
      "burger",
      "ramen",
    ],
    categories: ["Main Course", "Soup", "Dinner", "Lunch"],
  },
  spicy: {
    id: "spicy",
    label: "Spicy Craving",
    description: "Bold, fiery, and flavor-packed dishes",
    keywords: [
      "spicy",
      "chili",
      "chilli",
      "masala",
      "tikka",
      "schezwan",
      "tandoori",
      "pepper",
      "peri",
      "vindaloo",
      "65",
      "hot",
      "garlic",
      "kadai",
      "kolhapuri",
    ],
    categories: ["Appetizer", "Main Course", "Snack"],
  },
  healthy: {
    id: "healthy",
    label: "Healthy & Light",
    description: "Fresh, balanced, and protein-rich choices",
    keywords: [
      "salad",
      "soup",
      "grilled",
      "bowl",
      "oat",
      "protein",
      "fresh",
      "steamed",
      "idli",
      "sprout",
      "quinoa",
      "fruit",
      "juice",
      "smoothie",
      "roasted",
    ],
    categories: ["Salad", "Soup", "Breakfast"],
  },
  late_night: {
    id: "late_night",
    label: "Late-Night Bite",
    description: "Quick cravings, crispy snacks, and midnight favorites",
    keywords: [
      "burger",
      "pizza",
      "fries",
      "momos",
      "roll",
      "wrap",
      "shawarma",
      "noodles",
      "sandwich",
      "taco",
      "wings",
      "maggi",
      "brownie",
      "shake",
    ],
    categories: ["Snack", "Appetizer", "Dessert", "Beverage"],
  },
  sweet: {
    id: "sweet",
    label: "Sweet Tooth",
    description: "Desserts, shakes, and indulgent sweet treats",
    keywords: [
      "cake",
      "dessert",
      "brownie",
      "shake",
      "ice cream",
      "gulab",
      "jamun",
      "halwa",
      "pastry",
      "chocolate",
      "sweet",
      "waffle",
      "pancake",
      "lassi",
      "kulfi",
    ],
    categories: ["Dessert", "Beverage"],
  },
  party: {
    id: "party",
    label: "Group / Feast",
    description: "Shareable platters, combos, and crowd-pleasers",
    keywords: [
      "combo",
      "platter",
      "thali",
      "pizza",
      "biryani",
      "bucket",
      "family",
      "meal",
      "feast",
      "wings",
      "nachos",
      "fries",
    ],
    categories: ["Main Course", "Appetizer", "Dinner", "Side Dish"],
  },
};

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return (EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))) / 1000;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeMoodKey(mood) {
  if (!mood) return null;
  const key = String(mood).toLowerCase().trim().replace(/[\s-]+/g, "_");
  if (MOOD_PROFILES[key]) return key;
  if (key.includes("comfort") || key.includes("cozy") || key.includes("rain")) return "comfort";
  if (key.includes("spic") || key.includes("hot") || key.includes("fiery")) return "spicy";
  if (key.includes("health") || key.includes("light") || key.includes("fit") || key.includes("diet")) return "healthy";
  if (key.includes("late") || key.includes("night") || key.includes("midnight") || key.includes("snack")) return "late_night";
  if (key.includes("sweet") || key.includes("dessert") || key.includes("sugar")) return "sweet";
  if (key.includes("party") || key.includes("group") || key.includes("feast") || key.includes("friend")) return "party";
  return null;
}

/**
 * Find open restaurants near given coordinates (or fallback to provided IDs / top rated).
 */
export async function findNearbyRestaurants({
  lat,
  lon,
  radiusKm = 5,
  cuisine,
  nearbyRestaurantIds = [],
  limit = 15,
}) {
  const hasCoords =
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lon)) &&
    Math.abs(Number(lat)) <= 90 &&
    Math.abs(Number(lon)) <= 180;

  let restaurants = [];

  if (hasCoords) {
    const latitude = Number(lat);
    const longitude = Number(lon);
    const cappedRadiusMeters = Math.min(Math.max(Number(radiusKm) || 5, 1), 25) * 1000;
    const radiusRadians = cappedRadiusMeters / EARTH_RADIUS_M;

    restaurants = await Restaurant.find({
      isOpen: true,
      location: {
        $geoWithin: {
          $centerSphere: [[longitude, latitude], radiusRadians],
        },
      },
    })
      .select({ _id: 1, name: 1, city: 1, state: 1, location: 1, rating: 1, isOpen: 1 })
      .limit(40)
      .lean();
  }

  // Fallback to explicit nearbyRestaurantIds from client context if geospatial returned empty
  if (restaurants.length === 0 && Array.isArray(nearbyRestaurantIds) && nearbyRestaurantIds.length > 0) {
    const validIds = nearbyRestaurantIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (validIds.length > 0) {
      restaurants = await Restaurant.find({ _id: { $in: validIds }, isOpen: true })
        .select({ _id: 1, name: 1, city: 1, state: 1, location: 1, rating: 1, isOpen: 1 })
        .lean();
    }
  }

  // Last-resort fallback if user has no GPS enabled yet
  if (restaurants.length === 0 && !hasCoords) {
    restaurants = await Restaurant.find({ isOpen: true })
      .sort({ rating: -1 })
      .select({ _id: 1, name: 1, city: 1, state: 1, location: 1, rating: 1, isOpen: 1 })
      .limit(20)
      .lean();
  }

  if (restaurants.length === 0) {
    return { restaurants: [], totalFound: 0 };
  }

  const restaurantIds = restaurants.map((r) => r._id);
  const profiles = await RestaurantProfile.find({ restaurantId: { $in: restaurantIds } })
    .select({ restaurantId: 1, cuisine: 1, address: 1, image: 1 })
    .lean();

  const profileMap = new Map(profiles.map((p) => [String(p.restaurantId), p]));

  let enriched = restaurants.map((r) => {
    const profile = profileMap.get(String(r._id));
    const coords = r.location?.coordinates;
    const distanceKm =
      hasCoords && Array.isArray(coords) && coords.length >= 2
        ? Number(haversineKm(Number(lat), Number(lon), coords[1], coords[0]).toFixed(2))
        : null;

    return {
      id: String(r._id),
      name: r.name,
      city: r.city,
      state: r.state,
      rating: r.rating,
      cuisine: profile?.cuisine || "Multi-Cuisine",
      address: profile?.address || "",
      image: profile?.image || "",
      distanceKm,
    };
  });

  if (cuisine && String(cuisine).trim()) {
    const regex = new RegExp(escapeRegex(String(cuisine).trim()), "i");
    const cuisineMatches = enriched.filter(
      (r) => regex.test(r.cuisine) || regex.test(r.name)
    );
    if (cuisineMatches.length > 0) {
      enriched = cuisineMatches;
    }
  }

  enriched.sort((a, b) => {
    if (a.distanceKm !== null && b.distanceKm !== null) {
      return a.distanceKm - b.distanceKm;
    }
    return (b.rating || 0) - (a.rating || 0);
  });

  return {
    restaurants: enriched.slice(0, limit),
    totalFound: enriched.length,
  };
}

/**
 * Search and rank menu items across nearby restaurants by query, mood, price, diet, and category.
 */
export async function searchMenuItems({
  restaurantIds = [],
  lat,
  lon,
  radiusKm = 5,
  query = "",
  mood = "",
  maxPrice,
  minPrice,
  foodType,
  category,
  limit = 10,
}) {
  let targetRestaurants = [];

  if (Array.isArray(restaurantIds) && restaurantIds.length > 0) {
    const validIds = restaurantIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (validIds.length > 0) {
      const docs = await Restaurant.find({ _id: { $in: validIds }, isOpen: true })
        .select({ _id: 1, name: 1, rating: 1, location: 1 })
        .lean();
      const profiles = await RestaurantProfile.find({ restaurantId: { $in: validIds } })
        .select({ restaurantId: 1, cuisine: 1, image: 1 })
        .lean();
      const profileMap = new Map(profiles.map((p) => [String(p.restaurantId), p]));
      targetRestaurants = docs.map((d) => ({
        id: String(d._id),
        name: d.name,
        rating: d.rating,
        cuisine: profileMap.get(String(d._id))?.cuisine || "",
      }));
    }
  }

  if (targetRestaurants.length === 0) {
    const nearby = await findNearbyRestaurants({ lat, lon, radiusKm, limit: 25 });
    targetRestaurants = nearby.restaurants;
  }

  if (targetRestaurants.length === 0) {
    return { items: [], matchedCount: 0, note: "No open restaurants found nearby." };
  }

  const restaurantMap = new Map(targetRestaurants.map((r) => [r.id, r]));
  const filter = {
    restaurantId: {
      $in: targetRestaurants.map((r) => new mongoose.Types.ObjectId(r.id)),
    },
  };

  if (foodType === "Vegetarian" || foodType === "Non-Vegetarian") {
    filter.foodType = foodType;
  }

  if (category && category !== "All") {
    filter.category = category;
  }

  if (Number.isFinite(Number(maxPrice)) || Number.isFinite(Number(minPrice))) {
    filter.price = {};
    if (Number.isFinite(Number(minPrice))) filter.price.$gte = Number(minPrice);
    if (Number.isFinite(Number(maxPrice))) filter.price.$lte = Number(maxPrice);
  }

  const candidateItems = await Item.find(filter).limit(150).lean();
  if (candidateItems.length === 0) {
    return {
      items: [],
      matchedCount: 0,
      note: "No menu items matched the dietary or price filters at nearby restaurants.",
    };
  }

  const moodKey = normalizeMoodKey(mood);
  const moodProfile = moodKey ? MOOD_PROFILES[moodKey] : null;

  const stopWords = new Set([
    "i",
    "want",
    "something",
    "food",
    "dish",
    "dishes",
    "eat",
    "meal",
    "near",
    "me",
    "under",
    "below",
    "for",
    "the",
    "a",
    "an",
    "and",
    "or",
    "with",
    "please",
    "find",
    "show",
    "get",
    "some",
    "need",
    "craving",
    "feel",
    "like",
    "feeling",
    "mood",
    "cheap",
    "budget",
    "veg",
    "vegetarian",
    "non-veg",
    "nonveg",
  ]);

  const queryTerms = String(query || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w));

  const scored = candidateItems.map((item) => {
    const rest = restaurantMap.get(String(item.restaurantId));
    const haystack = `${item.name} ${item.description} ${item.category} ${rest?.cuisine || ""}`.toLowerCase();
    let score = 0;

    for (const term of queryTerms) {
      if (item.name.toLowerCase().includes(term)) score += 6;
      else if (haystack.includes(term)) score += 3;
    }

    if (moodProfile) {
      for (const kw of moodProfile.keywords) {
        if (item.name.toLowerCase().includes(kw)) score += 5;
        else if (haystack.includes(kw)) score += 2.5;
      }
      if (moodProfile.categories.includes(item.category)) {
        score += 2;
      }
    }

    // Slight boost for higher-rated restaurants and affordability
    score += (rest?.rating || 3) * 0.3;

    return {
      item,
      rest,
      score,
    };
  });

  scored.sort((a, b) => b.score - a.score || a.item.price - b.item.price);

  const hasKeywordOrMood = queryTerms.length > 0 || Boolean(moodProfile);
  const positivelyMatched = scored.filter((s) => s.score >= 2.5);
  const selected = (hasKeywordOrMood && positivelyMatched.length > 0
    ? positivelyMatched
    : scored
  ).slice(0, Math.min(Math.max(Number(limit) || 10, 1), 20));

  const formatted = selected.map(({ item, rest, score }) => ({
    _id: String(item._id),
    id: String(item._id),
    name: item.name,
    description: item.description,
    price: item.price,
    foodType: item.foodType,
    category: item.category,
    image: item.image || "",
    restaurantId: String(item.restaurantId),
    restaurantName: rest?.name || "Restaurant",
    restaurantRating: rest?.rating || null,
    distanceKm: rest?.distanceKm ?? null,
    relevanceScore: Number(score.toFixed(1)),
  }));

  return {
    items: formatted,
    matchedCount: formatted.length,
    appliedFilters: {
      query: query || null,
      mood: moodKey || null,
      foodType: foodType || null,
      category: category || null,
      maxPrice: Number.isFinite(Number(maxPrice)) ? Number(maxPrice) : null,
    },
  };
}

/**
 * Fetch the authenticated user's recent orders so they can inspect or reorder them.
 */
export async function getPastOrders({ userId, limit = 3 }) {
  if (!userId) {
    return { orders: [], note: "User ID is required." };
  }

  const user = await User.findById(userId)
    .populate({
      path: "orders.orderId",
      populate: [
        { path: "orders.restaurantId", select: "name isOpen" },
        {
          path: "orders.items.itemId",
          select: "name description price image foodType category restaurantId",
        },
      ],
    })
    .lean();

  if (!user) {
    return { orders: [], note: "User not found." };
  }

  const recentOrders = (Array.isArray(user.orders) ? user.orders : [])
    .map((ref) => ref.orderId)
    .filter(Boolean)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, Math.min(limit, 5));

  const formatted = recentOrders.map((order) => {
    const items = [];
    for (const sub of order.orders || []) {
      const restName = sub.restaurantId?.name || "Restaurant";
      const restId = sub.restaurantId?._id ? String(sub.restaurantId._id) : null;
      for (const entry of sub.items || []) {
        const itemDoc = entry.itemId;
        if (!itemDoc) continue;
        items.push({
          _id: String(itemDoc._id),
          id: String(itemDoc._id),
          name: itemDoc.name,
          description: itemDoc.description || "",
          price: itemDoc.price,
          image: itemDoc.image || "",
          foodType: itemDoc.foodType,
          category: itemDoc.category,
          restaurantId: restId || String(itemDoc.restaurantId),
          restaurantName: restName,
          quantity: entry.quantity || 1,
        });
      }
    }

    return {
      orderId: String(order._id),
      status: order.status,
      totalAmount: order.totalAmount,
      createdAt: order.createdAt,
      items,
    };
  });

  return { orders: formatted };
}

/**
 * Validate requested items against MongoDB and return verified cart payloads.
 * Prevents the LLM from inventing prices, IDs, or unavailable dishes.
 */
export async function proposeCartItems({ items = [] }) {
  if (!Array.isArray(items) || items.length === 0) {
    return { cartActions: [], totalEstimated: 0 };
  }

  const validPairs = items
    .filter((entry) => entry?.itemId && mongoose.Types.ObjectId.isValid(entry.itemId))
    .map((entry) => ({
      itemId: String(entry.itemId),
      quantity: Math.min(Math.max(parseInt(entry.quantity, 10) || 1, 1), 10),
    }));

  if (validPairs.length === 0) {
    return { cartActions: [], totalEstimated: 0 };
  }

  const dbItems = await Item.find({
    _id: { $in: validPairs.map((p) => new mongoose.Types.ObjectId(p.itemId)) },
  }).lean();

  const restaurantIds = [...new Set(dbItems.map((i) => String(i.restaurantId)))];
  const restaurants = await Restaurant.find({
    _id: { $in: restaurantIds.map((id) => new mongoose.Types.ObjectId(id)) },
    isOpen: true,
  })
    .select({ _id: 1, name: 1 })
    .lean();

  const restaurantMap = new Map(restaurants.map((r) => [String(r._id), r]));
  const itemMap = new Map(dbItems.map((i) => [String(i._id), i]));

  const cartActions = [];
  let totalEstimated = 0;

  for (const pair of validPairs) {
    const item = itemMap.get(pair.itemId);
    if (!item) continue;
    const rest = restaurantMap.get(String(item.restaurantId));
    if (!rest) continue;

    cartActions.push({
      _id: String(item._id),
      id: String(item._id),
      name: item.name,
      description: item.description,
      price: item.price,
      image: item.image || "",
      foodType: item.foodType,
      category: item.category,
      restaurantId: String(rest._id),
      restaurantName: rest.name,
      quantity: pair.quantity,
    });
    totalEstimated += item.price * pair.quantity;
  }

  return {
    cartActions,
    totalEstimated: Number(totalEstimated.toFixed(2)),
  };
}
