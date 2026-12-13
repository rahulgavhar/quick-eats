import axios from "axios";
import ENV from "../config/env.js";
import {
  MOOD_PROFILES,
  findNearbyRestaurants,
  searchMenuItems,
  getPastOrders,
  proposeCartItems,
} from "./discoveryAgentTools.js";

const SYSTEM_PROMPT = `You are QuickEats AI Food Concierge — a helpful, concise, and action-oriented food discovery and cart-building assistant.
Your capabilities:
- Discover nearby open restaurants using find_nearby_restaurants.
- Search and filter dishes by craving, mood (comfort, spicy, healthy, late_night, sweet, party), dietary preference (Vegetarian or Non-Vegetarian), category, and budget using search_menu_items.
- Look up the customer's previous orders using get_past_orders when they ask to reorder or see recent meals.
- Build a verified cart proposal using propose_cart_items when the user asks to add dishes, build a meal/combo, or reorder.

Rules you MUST follow:
1. ALWAYS call tools to ground your recommendations in real restaurants and real menu items. Never invent dish names, prices, or IDs.
2. When the user expresses a mood (e.g., "I'm tired", "rainy day comfort food", "something spicy", "late night snack", "healthy lunch"), pass the corresponding mood key to search_menu_items.
3. Only call propose_cart_items with real itemIds returned by search_menu_items or get_past_orders. Keep quantities reasonable (default 1 unless specified).
4. NEVER claim an order has been placed or paid for. You only prepare cart items for the user to review and confirm at checkout.
5. Keep your final reply warm, clear, and under 120 words, highlighting dish names, restaurant names, and prices.`;

const TOOL_SPECS = [
  {
    name: "find_nearby_restaurants",
    description:
      "Find open restaurants near the customer's current coordinates, optionally filtered by cuisine.",
    parameters: {
      type: "object",
      properties: {
        radiusKm: {
          type: "number",
          description: "Search radius in kilometers (default 5, max 25).",
        },
        cuisine: {
          type: "string",
          description: "Optional cuisine filter such as Indian, Italian, Chinese, Fast Food.",
        },
      },
    },
  },
  {
    name: "search_menu_items",
    description:
      "Search dishes across nearby open restaurants by natural keywords, mood, price range, foodType, or category.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Dish or flavor keywords, e.g. 'biryani', 'paneer', 'burger', 'creamy'.",
        },
        mood: {
          type: "string",
          enum: ["comfort", "spicy", "healthy", "late_night", "sweet", "party"],
          description: "Optional mood profile to match dishes.",
        },
        foodType: {
          type: "string",
          enum: ["Vegetarian", "Non-Vegetarian"],
          description: "Dietary restriction filter.",
        },
        category: {
          type: "string",
          enum: [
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
          ],
          description: "Optional menu category filter.",
        },
        maxPrice: {
          type: "number",
          description: "Maximum item price.",
        },
        minPrice: {
          type: "number",
          description: "Minimum item price.",
        },
        restaurantIds: {
          type: "array",
          items: { type: "string" },
          description: "Optional list of specific restaurant IDs to search within.",
        },
        limit: {
          type: "number",
          description: "Maximum number of items to return (default 8).",
        },
      },
    },
  },
  {
    name: "get_past_orders",
    description:
      "Retrieve the customer's most recent orders so they can inspect or reorder previous meals.",
    parameters: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Number of recent orders to fetch (1 to 5).",
        },
      },
    },
  },
  {
    name: "propose_cart_items",
    description:
      "Validate and prepare selected menu items to be added to the user's shopping cart.",
    parameters: {
      type: "object",
      properties: {
        items: {
          type: "array",
          description: "List of itemId and quantity pairs from search_menu_items or get_past_orders.",
          items: {
            type: "object",
            properties: {
              itemId: { type: "string" },
              quantity: { type: "number" },
            },
            required: ["itemId"],
          },
        },
      },
      required: ["items"],
    },
  },
];

function createTraceEntry(tool, summary) {
  return { tool, summary };
}

async function executeAgentTool(name, args = {}, context, state) {
  const { userId, coords, radiusKm, nearbyRestaurantIds } = context;

  if (name === "find_nearby_restaurants") {
    const res = await findNearbyRestaurants({
      lat: coords?.lat,
      lon: coords?.lon,
      radiusKm: args.radiusKm || radiusKm || 5,
      cuisine: args.cuisine,
      nearbyRestaurantIds,
    });
    if (res.restaurants.length > 0) {
      state.restaurants = res.restaurants;
    }
    state.toolTrace.push(
      createTraceEntry(
        "find_nearby_restaurants",
        `Found ${res.restaurants.length} open restaurant(s)`
      )
    );
    return res;
  }

  if (name === "search_menu_items") {
    const res = await searchMenuItems({
      restaurantIds:
        Array.isArray(args.restaurantIds) && args.restaurantIds.length > 0
          ? args.restaurantIds
          : nearbyRestaurantIds,
      lat: coords?.lat,
      lon: coords?.lon,
      radiusKm: radiusKm || 5,
      query: args.query,
      mood: args.mood,
      maxPrice: args.maxPrice,
      minPrice: args.minPrice,
      foodType: args.foodType,
      category: args.category,
      limit: args.limit || 8,
    });
    if (res.items.length > 0) {
      state.items = res.items;
    }
    state.toolTrace.push(
      createTraceEntry(
        "search_menu_items",
        `Matched ${res.items.length} dish(es)${args.mood ? ` for ${args.mood} mood` : ""}`
      )
    );
    return res;
  }

  if (name === "get_past_orders") {
    const res = await getPastOrders({
      userId,
      limit: args.limit || 3,
    });
    const recentItems = res.orders.flatMap((o) => o.items || []);
    if (recentItems.length > 0 && state.items.length === 0) {
      state.items = recentItems.slice(0, 8);
    }
    state.toolTrace.push(
      createTraceEntry(
        "get_past_orders",
        `Loaded ${res.orders.length} past order(s)`
      )
    );
    return res;
  }

  if (name === "propose_cart_items") {
    const res = await proposeCartItems({ items: args.items || [] });
    if (res.cartActions.length > 0) {
      state.cartActions = res.cartActions;
    }
    state.toolTrace.push(
      createTraceEntry(
        "propose_cart_items",
        `Prepared ${res.cartActions.length} verified cart item(s)`
      )
    );
    return res;
  }

  return { error: `Unknown tool: ${name}` };
}

function buildVoiceSummary(reply, cartActions, items) {
  if (cartActions.length > 0) {
    const names = cartActions.slice(0, 3).map((i) => `${i.quantity} ${i.name}`).join(", ");
    return `I found and prepared ${names} for your cart. Review and tap Add All to Cart whenever you're ready.`;
  }
  if (items.length > 0) {
    const top = items.slice(0, 3).map((i) => `${i.name} for $${i.price}`).join(", ");
    return `Here are top picks nearby: ${top}.`;
  }
  return String(reply || "").slice(0, 220);
}

async function runGeminiAgent({ message, history, mood, inputMode }, context, state) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${ENV.GEMINI_MODEL}:generateContent?key=${ENV.GEMINI_API_KEY}`;

  const contents = [];
  for (const turn of (history || []).slice(-6)) {
    if (!turn?.text) continue;
    contents.push({
      role: turn.role === "assistant" ? "model" : "user",
      parts: [{ text: String(turn.text).slice(0, 1000) }],
    });
  }

  const userContextPrefix = [
    mood ? `[Selected Mood: ${mood}]` : null,
    inputMode === "voice" ? "[Input came from Voice Ordering]" : null,
    context.coords?.lat && context.coords?.lon
      ? `[Customer coordinates: lat=${context.coords.lat}, lon=${context.coords.lon}, radiusKm=${context.radiusKm || 5}]`
      : "[Customer coordinates unavailable; use nearby fallback]",
  ]
    .filter(Boolean)
    .join(" ");

  contents.push({
    role: "user",
    parts: [{ text: `${userContextPrefix}\nCustomer request: ${message}` }],
  });

  const geminiTools = [
    {
      functionDeclarations: TOOL_SPECS.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      })),
    },
  ];

  let finalReply = "";

  for (let step = 0; step < 4; step++) {
    const response = await axios.post(
      endpoint,
      {
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        tools: geminiTools,
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 500,
        },
      },
      { timeout: 15000 }
    );

    const candidate = response.data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    if (parts.length === 0) break;

    contents.push({ role: "model", parts });

    const functionCalls = parts.filter((p) => p.functionCall).map((p) => p.functionCall);
    if (functionCalls.length === 0) {
      finalReply = parts
        .filter((p) => p.text)
        .map((p) => p.text)
        .join("\n")
        .trim();
      break;
    }

    const responseParts = [];
    for (const fc of functionCalls) {
      const result = await executeAgentTool(fc.name, fc.args || {}, context, state);
      responseParts.push({
        functionResponse: {
          name: fc.name,
          response: result,
        },
      });
    }
    contents.push({ role: "user", parts: responseParts });
  }

  if (!finalReply) {
    finalReply =
      state.items.length > 0
        ? `I found ${state.items.length} matching dish(es) nearby for you.`
        : "I couldn't find matching dishes right now. Try adjusting your filters or radius.";
  }

  return finalReply;
}

async function runOpenAICompatibleAgent(
  { endpoint, apiKey, model },
  { message, history, mood, inputMode },
  context,
  state
) {
  const messages = [{ role: "system", content: SYSTEM_PROMPT }];
  for (const turn of (history || []).slice(-6)) {
    if (!turn?.text) continue;
    messages.push({
      role: turn.role === "assistant" ? "assistant" : "user",
      content: String(turn.text).slice(0, 1000),
    });
  }

  const userContextPrefix = [
    mood ? `[Selected Mood: ${mood}]` : null,
    inputMode === "voice" ? "[Input came from Voice Ordering]" : null,
    context.coords?.lat && context.coords?.lon
      ? `[Customer coordinates: lat=${context.coords.lat}, lon=${context.coords.lon}, radiusKm=${context.radiusKm || 5}]`
      : "[Customer coordinates unavailable; use nearby fallback]",
  ]
    .filter(Boolean)
    .join(" ");

  messages.push({
    role: "user",
    content: `${userContextPrefix}\nCustomer request: ${message}`,
  });

  const openAITools = TOOL_SPECS.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  let finalReply = "";

  for (let step = 0; step < 4; step++) {
    const response = await axios.post(
      endpoint,
      {
        model,
        messages,
        tools: openAITools,
        tool_choice: "auto",
        temperature: 0.4,
        max_tokens: 500,
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        timeout: 15000,
      }
    );

    const msg = response.data?.choices?.[0]?.message;
    if (!msg) break;
    messages.push(msg);

    const toolCalls = msg.tool_calls || [];
    if (toolCalls.length === 0) {
      finalReply = (msg.content || "").trim();
      break;
    }

    for (const tc of toolCalls) {
      let parsedArgs = {};
      try {
        parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch {
        parsedArgs = {};
      }
      const result = await executeAgentTool(tc.function?.name, parsedArgs, context, state);
      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify(result),
      });
    }
  }

  if (!finalReply) {
    finalReply =
      state.items.length > 0
        ? `I found ${state.items.length} matching dish(es) nearby for you.`
        : "I couldn't find matching dishes right now. Try adjusting your filters or radius.";
  }

  return finalReply;
}

/**
 * Deterministic natural-language + mood intent parser fallback when no external
 * LLM key is configured (or if the external LLM provider errors).
 */
async function runDeterministicFallback({ message, mood }, context, state) {
  const text = String(message || "").toLowerCase();

  // 1. Detect reorder intent
  if (/\b(reorder|last order|last meal|previous order|same as last)\b/.test(text)) {
    const past = await executeAgentTool("get_past_orders", { limit: 2 }, context, state);
    const latest = past.orders?.[0];
    if (latest && latest.items?.length > 0) {
      state.items = latest.items;
      await executeAgentTool(
        "propose_cart_items",
        {
          items: latest.items.map((i) => ({ itemId: i.id, quantity: i.quantity || 1 })),
        },
        context,
        state
      );
      return `I pulled up your most recent order (${latest.items.length} item(s), $${latest.totalAmount}) and prepared those items for your cart. Tap "Add All to Cart" below to review at checkout.`;
    }
    return "I checked your account, and you don't have any previous orders yet. Tell me what you're craving or pick a mood and I'll find something great nearby!";
  }

  // 2. Parse dietary preference
  let foodType;
  if (/\b(non[-\s]?veg|non[-\s]?vegetarian|chicken|mutton|fish|egg|meat|prawn)\b/.test(text)) {
    foodType = "Non-Vegetarian";
  } else if (/\b(veg|vegetarian|paneer|tofu|plant[-\s]?based)\b/.test(text)) {
    foodType = "Vegetarian";
  }

  // 3. Parse price cap
  let maxPrice;
  const priceMatch = text.match(/(?:under|below|less than|max|within|budget)\s*(?:₹|rs\.?|inr|\$)?\s*(\d+(?:\.\d+)?)/i);
  if (priceMatch) {
    maxPrice = Number(priceMatch[1]);
  } else if (/\b(cheap|budget|affordable)\b/.test(text)) {
    maxPrice = 15;
  }

  // 4. Parse category
  const categoryList = [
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
  const matchedCategory = categoryList.find((cat) => text.includes(cat.toLowerCase()));

  // 5. Infer mood if not explicitly selected
  let detectedMood = mood || "";
  if (!detectedMood) {
    if (/\b(comfort|cozy|rainy|tired|sad|warm)\b/.test(text)) detectedMood = "comfort";
    else if (/\b(spicy|hot|fiery|masala|chili|chilli)\b/.test(text)) detectedMood = "spicy";
    else if (/\b(healthy|light|diet|gym|protein|fitness|fresh|salad)\b/.test(text)) detectedMood = "healthy";
    else if (/\b(late night|midnight|night|snack|munchies)\b/.test(text)) detectedMood = "late_night";
    else if (/\b(sweet|dessert|sugar|cake|ice cream|chocolate)\b/.test(text)) detectedMood = "sweet";
    else if (/\b(party|group|friends|feast|family|combo)\b/.test(text)) detectedMood = "party";
  }

  // 6. Find nearby restaurants + search dishes
  await executeAgentTool("find_nearby_restaurants", { radiusKm: context.radiusKm || 5 }, context, state);
  const searchRes = await executeAgentTool(
    "search_menu_items",
    {
      query: message,
      mood: detectedMood || undefined,
      foodType,
      category: matchedCategory,
      maxPrice,
      limit: 6,
    },
    context,
    state
  );

  const items = searchRes.items || [];
  if (items.length === 0) {
    return "I couldn't find any dishes matching all those filters at nearby open restaurants. Try widening your radius or relaxing the price/dietary filter.";
  }

  // 7. If user expressed ordering/adding intent, automatically prepare top match(es) for cart
  const wantsCart = /\b(add|cart|order|build|pack|get me|put|buy|want two|want 2)\b/.test(text);
  if (wantsCart) {
    const qtyWordMap = { one: 1, two: 2, three: 3, four: 4, five: 5 };
    const digitMatch = text.match(/\b(\d+)\s*(?:x|orders?|plates?|bowls?|items?)?\b/);
    const wordMatch = text.match(/\b(one|two|three|four|five)\b/);
    const qty = digitMatch
      ? Math.min(Number(digitMatch[1]) || 1, 5)
      : wordMatch
      ? qtyWordMap[wordMatch[1]] || 1
      : 1;

    await executeAgentTool(
      "propose_cart_items",
      {
        items: items.slice(0, 2).map((item) => ({ itemId: item.id, quantity: qty })),
      },
      context,
      state
    );

    const preview = state.cartActions
      .map((c) => `${c.quantity}× ${c.name} ($${c.price}) from ${c.restaurantName}`)
      .join(" and ");
    return `Here are the best matches nearby! I've prepared ${preview} for your cart—tap "Add All to Cart" below to confirm.`;
  }

  const moodLabel = detectedMood && MOOD_PROFILES[detectedMood]
    ? ` for a **${MOOD_PROFILES[detectedMood].label}** vibe`
    : "";
  const topList = items
    .slice(0, 3)
    .map((i) => `${i.name} ($${i.price} at ${i.restaurantName})`)
    .join(", ");

  return `I found ${items.length} dish(es)${moodLabel}: ${topList}. Click "Add to Cart" on any card below, or tell me which ones to add!`;
}

/**
 * Main entry point for Conversational Food Discovery & Cart Builder Agent.
 */
export async function runFoodDiscoveryAgent(payload, context) {
  const state = {
    items: [],
    restaurants: [],
    cartActions: [],
    toolTrace: [],
  };

  let mode = "local-fallback";
  let reply = "";

  if (ENV.GEMINI_API_KEY) {
    try {
      reply = await runGeminiAgent(payload, context, state);
      mode = "gemini";
    } catch (error) {
      console.warn("Gemini agent error, falling back to deterministic mode:", error.message);
      reply = await runDeterministicFallback(payload, context, state);
      mode = "local-fallback";
    }
  } else if (ENV.GROQ_API_KEY) {
    try {
      reply = await runOpenAICompatibleAgent(
        {
          endpoint: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: ENV.GROQ_API_KEY,
          model: ENV.GROQ_MODEL,
        },
        payload,
        context,
        state
      );
      mode = "groq";
    } catch (error) {
      console.warn("Groq agent error, falling back to deterministic mode:", error.message);
      reply = await runDeterministicFallback(payload, context, state);
      mode = "local-fallback";
    }
  } else if (ENV.OPENAI_API_KEY) {
    try {
      reply = await runOpenAICompatibleAgent(
        {
          endpoint: "https://api.openai.com/v1/chat/completions",
          apiKey: ENV.OPENAI_API_KEY,
          model: ENV.OPENAI_MODEL,
        },
        payload,
        context,
        state
      );
      mode = "openai";
    } catch (error) {
      console.warn("OpenAI agent error, falling back to deterministic mode:", error.message);
      reply = await runDeterministicFallback(payload, context, state);
      mode = "local-fallback";
    }
  } else {
    reply = await runDeterministicFallback(payload, context, state);
  }

  return {
    reply,
    voiceSummary: buildVoiceSummary(reply, state.cartActions, state.items),
    mode,
    mood: payload.mood || null,
    items: state.items,
    restaurants: state.restaurants,
    cartActions: state.cartActions,
    toolTrace: state.toolTrace,
    checkoutReady: state.cartActions.length > 0,
  };
}

/**
 * Dedicated fast Mood-Based Discovery handler.
 */
export async function discoverByMood(
  { mood, foodType, maxPrice, radiusKm, nearbyRestaurantIds },
  coords
) {
  const profile = MOOD_PROFILES[mood] || MOOD_PROFILES.comfort;
  const searchRes = await searchMenuItems({
    restaurantIds: nearbyRestaurantIds,
    lat: coords?.lat,
    lon: coords?.lon,
    radiusKm: radiusKm || 5,
    mood: profile.id,
    foodType,
    maxPrice,
    limit: 12,
  });

  return {
    mood: profile,
    items: searchRes.items,
    matchedCount: searchRes.matchedCount,
  };
}
