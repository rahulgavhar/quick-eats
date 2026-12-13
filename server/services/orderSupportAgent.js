import axios from "axios";
import mongoose from "mongoose";
import ENV from "../config/env.js";
import Order from "../models/order.model.js";
import User from "../models/user.model.js";
import Restaurant from "../models/restaurant.model.js";
import DeliveryAssignment from "../models/deliveryAssignment.model.js";

const EARTH_RADIUS_KM = 6371;

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const SUPPORT_SYSTEM_PROMPT = `You are QuickEats Proactive Order Support & Live Delivery Assistant.
You help customers track orders, estimate delivery ETA, diagnose delays, explain OTP confirmation, and check cancellation/dispatch eligibility.

Rules you MUST follow:
1. ALWAYS call tools to inspect the real Order and DeliveryAssignment records before answering. Never guess statuses, ETAs, or rider details.
2. Never reveal raw OTP codes to the customer (the delivery partner receives the OTP and the customer enters it to confirm delivery).
3. You NEVER cancel orders silently. If cancellation or dispatch nudge is appropriate, call propose_support_action so the UI presents a confirmation button to the customer.
4. Keep replies empathetic, concise (under 120 words), and specific (mention restaurant name, status, elapsed minutes, and ETA).`;

const SUPPORT_TOOL_SPECS = [
  {
    name: "get_active_and_recent_orders",
    description:
      "Fetch the customer's recent and active orders with status, elapsed time, restaurant names, items, and payment details.",
    parameters: {
      type: "object",
      properties: {
        orderId: {
          type: "string",
          description: "Optional specific order ID to inspect.",
        },
      },
    },
  },
  {
    name: "inspect_delivery_and_eta",
    description:
      "Inspect DeliveryAssignment, live rider GPS distance, estimated ETA, delay diagnosis, and cancellation/dispatch eligibility for an order.",
    parameters: {
      type: "object",
      properties: {
        orderId: {
          type: "string",
          description: "The order ID to diagnose.",
        },
      },
      required: ["orderId"],
    },
  },
  {
    name: "propose_support_action",
    description:
      "Propose a confirmation-gated support action (cancel_order or nudge_dispatch) for the customer to confirm in the UI.",
    parameters: {
      type: "object",
      properties: {
        actionType: {
          type: "string",
          enum: ["cancel_order", "nudge_dispatch"],
          description: "The action to propose.",
        },
        orderId: {
          type: "string",
          description: "Target order ID.",
        },
        reason: {
          type: "string",
          description: "Short human-readable reason for the action.",
        },
      },
      required: ["actionType", "orderId"],
    },
  },
];

async function getActiveAndRecentOrders({ userId, orderId }) {
  const query = { user: new mongoose.Types.ObjectId(userId) };
  if (orderId && mongoose.Types.ObjectId.isValid(orderId)) {
    query._id = new mongoose.Types.ObjectId(orderId);
  }

  const orders = await Order.find(query)
    .sort({ createdAt: -1 })
    .limit(5)
    .populate("orders.restaurantId", "name city location")
    .populate("orders.items.itemId", "name price")
    .lean();

  const now = Date.now();
  const formatted = orders.map((order) => {
    const elapsedMinutes = Math.max(
      0,
      Math.round((now - new Date(order.createdAt).getTime()) / 60000)
    );
    const restaurantNames = (order.orders || [])
      .map((line) => line.restaurantId?.name)
      .filter(Boolean);
    const items = (order.orders || []).flatMap((line) =>
      (line.items || []).map((i) => ({
        name: i.itemId?.name || "Item",
        quantity: i.quantity,
      }))
    );

    return {
      orderId: String(order._id),
      shortId: String(order._id).slice(-8).toUpperCase(),
      status: order.status,
      totalAmount: order.totalAmount,
      paymentMethod: order.paymentMethod,
      paymentFlag: order.paymentFlag,
      elapsedMinutes,
      createdAt: order.createdAt,
      restaurants: restaurantNames,
      items,
    };
  });

  return { orders: formatted };
}

async function inspectDeliveryAndEta({ userId, orderId }) {
  if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
    return { error: "Valid orderId is required." };
  }

  const order = await Order.findOne({
    _id: new mongoose.Types.ObjectId(orderId),
    user: new mongoose.Types.ObjectId(userId),
  })
    .populate("orders.restaurantId", "name location")
    .lean();

  if (!order) {
    return { error: "Order not found for this user." };
  }

  const elapsedMinutes = Math.max(
    0,
    Math.round((Date.now() - new Date(order.createdAt).getTime()) / 60000)
  );

  const assignment = await DeliveryAssignment.findOne({ orderId: order._id })
    .populate("assignedTo", "fullName mobile location")
    .lean();

  const custLat = order.deliveryAddress?.coordinates?.lat;
  const custLon = order.deliveryAddress?.coordinates?.lon;
  const restCoords = order.orders?.[0]?.restaurantId?.location?.coordinates;

  let riderDistanceKm = null;
  let restaurantDistanceKm = null;

  if (
    Number.isFinite(custLat) &&
    Number.isFinite(custLon) &&
    Array.isArray(restCoords) &&
    restCoords.length >= 2
  ) {
    restaurantDistanceKm = Number(
      haversineKm(custLat, custLon, restCoords[1], restCoords[0]).toFixed(2)
    );
  }

  const riderCoords = assignment?.assignedTo?.location?.coordinates;
  if (
    Number.isFinite(custLat) &&
    Number.isFinite(custLon) &&
    Array.isArray(riderCoords) &&
    riderCoords.length >= 2
  ) {
    riderDistanceKm = Number(
      haversineKm(custLat, custLon, riderCoords[1], riderCoords[0]).toFixed(2)
    );
  }

  let estimatedEtaMinutes = null;
  if (order.status === "Pending") {
    estimatedEtaMinutes = Math.max(20, Math.round((restaurantDistanceKm || 3) * 4 + 18));
  } else if (order.status === "Preparing") {
    estimatedEtaMinutes = Math.max(12, Math.round((restaurantDistanceKm || 3) * 4 + 10));
  } else if (order.status === "Out for Delivery") {
    const km = riderDistanceKm ?? restaurantDistanceKm ?? 2;
    estimatedEtaMinutes = Math.max(4, Math.round(km * 4 + 3));
  } else if (order.status === "Delivered" || order.status === "Cancelled") {
    estimatedEtaMinutes = 0;
  }

  let isDelayed = false;
  let delayReason = null;

  if (order.status === "Pending" && elapsedMinutes > 15) {
    isDelayed = true;
    delayReason = `Restaurant hasn't moved the order to Preparing after ${elapsedMinutes} mins.`;
  } else if (order.status === "Preparing" && elapsedMinutes > 30) {
    isDelayed = true;
    delayReason = `Preparation has been underway for ${elapsedMinutes} mins without dispatch yet.`;
  } else if (order.status === "Out for Delivery" && (!assignment || assignment.status === "unassigned")) {
    isDelayed = true;
    delayReason = "Order is marked Out for Delivery, but no rider has accepted the assignment yet.";
  } else if (order.status === "Out for Delivery" && elapsedMinutes > 45) {
    isDelayed = true;
    delayReason = `Delivery is taking longer than usual (${elapsedMinutes} mins since order placement).`;
  }

  const canCancel = order.status === "Pending";
  const canNudgeDispatch =
    ["Preparing", "Out for Delivery"].includes(order.status) &&
    (!assignment || assignment.status === "unassigned");
  const refundOrCreditEligible =
    isDelayed && elapsedMinutes >= 40 && !["Delivered", "Cancelled"].includes(order.status);

  return {
    orderId: String(order._id),
    shortId: String(order._id).slice(-8).toUpperCase(),
    restaurantName: order.orders?.[0]?.restaurantId?.name || "Restaurant",
    status: order.status,
    elapsedMinutes,
    estimatedEtaMinutes,
    riderAssigned: Boolean(assignment?.assignedTo),
    riderName: assignment?.assignedTo?.fullName || null,
    assignmentStatus: assignment?.status || "none",
    riderDistanceKm,
    restaurantDistanceKm,
    isDelayed,
    delayReason,
    policies: {
      canCancel,
      canNudgeDispatch,
      refundOrCreditEligible,
      otpRequiredForDelivery: order.status === "Out for Delivery",
    },
  };
}

async function proposeSupportAction({ userId, actionType, orderId, reason }) {
  const diag = await inspectDeliveryAndEta({ userId, orderId });
  if (diag.error) return diag;

  if (actionType === "cancel_order") {
    if (!diag.policies.canCancel) {
      return {
        allowed: false,
        message: `Order ${diag.shortId} is currently "${diag.status}" and cannot be auto-cancelled once preparation begins.`,
      };
    }
    return {
      allowed: true,
      suggestedAction: {
        actionType: "cancel_order",
        orderId: diag.orderId,
        shortId: diag.shortId,
        title: `Cancel Order #${diag.shortId}`,
        description:
          reason ||
          "Order is still Pending. You can cancel it immediately.",
        confirmLabel: "Confirm Cancellation",
      },
    };
  }

  if (actionType === "nudge_dispatch") {
    if (!diag.policies.canNudgeDispatch) {
      return {
        allowed: false,
        message:
          diag.riderAssigned
            ? `Rider ${diag.riderName} is already assigned to order ${diag.shortId}.`
            : `Order ${diag.shortId} is in "${diag.status}" state and doesn't need a dispatch nudge.`,
      };
    }
    return {
      allowed: true,
      suggestedAction: {
        actionType: "nudge_dispatch",
        orderId: diag.orderId,
        shortId: diag.shortId,
        title: `Re-check & Broadcast Rider Dispatch for #${diag.shortId}`,
        description:
          reason ||
          "No rider is assigned yet. Re-scan nearby available delivery partners.",
        confirmLabel: "Find & Notify Riders",
      },
    };
  }

  return { allowed: false, message: "Unsupported action type." };
}

async function executeSupportTool(name, args = {}, context, state) {
  const userId = context.userId;

  if (name === "get_active_and_recent_orders") {
    const res = await getActiveAndRecentOrders({
      userId,
      orderId: args.orderId || context.orderId,
    });
    state.orders = res.orders;
    state.toolTrace.push({
      tool: name,
      summary: `Checked ${res.orders.length} order(s)`,
    });
    return res;
  }

  if (name === "inspect_delivery_and_eta") {
    const targetId = args.orderId || context.orderId || state.orders?.[0]?.orderId;
    const res = await inspectDeliveryAndEta({ userId, orderId: targetId });
    if (!res.error) {
      state.diagnostics = res;
    }
    state.toolTrace.push({
      tool: name,
      summary: res.error
        ? "Order lookup failed"
        : `Inspected #${res.shortId} (${res.status}${res.estimatedEtaMinutes ? `, ETA ~${res.estimatedEtaMinutes}m` : ""})`,
    });
    return res;
  }

  if (name === "propose_support_action") {
    const targetId = args.orderId || context.orderId || state.orders?.[0]?.orderId;
    const res = await proposeSupportAction({
      userId,
      actionType: args.actionType,
      orderId: targetId,
      reason: args.reason,
    });
    if (res.suggestedAction) {
      state.suggestedAction = res.suggestedAction;
    }
    state.toolTrace.push({
      tool: name,
      summary: res.suggestedAction
        ? `Prepared ${res.suggestedAction.actionType} option`
        : "Checked action policy",
    });
    return res;
  }

  return { error: `Unknown tool: ${name}` };
}

async function runGeminiSupport({ message, history, orderId }, context, state) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${ENV.GEMINI_MODEL}:generateContent?key=${ENV.GEMINI_API_KEY}`;
  const contents = [];
  for (const turn of (history || []).slice(-6)) {
    if (!turn?.text) continue;
    contents.push({
      role: turn.role === "assistant" ? "model" : "user",
      parts: [{ text: String(turn.text).slice(0, 1000) }],
    });
  }
  contents.push({
    role: "user",
    parts: [
      {
        text: `${orderId ? `[Focused Order ID: ${orderId}] ` : ""}Customer inquiry: ${message}`,
      },
    ],
  });

  const geminiTools = [
    {
      functionDeclarations: SUPPORT_TOOL_SPECS.map((t) => ({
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
        systemInstruction: { parts: [{ text: SUPPORT_SYSTEM_PROMPT }] },
        contents,
        tools: geminiTools,
        generationConfig: { temperature: 0.3, maxOutputTokens: 450 },
      },
      { timeout: 15000 }
    );

    const parts = response.data?.candidates?.[0]?.content?.parts || [];
    if (parts.length === 0) break;
    contents.push({ role: "model", parts });

    const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall);
    if (calls.length === 0) {
      finalReply = parts.filter((p) => p.text).map((p) => p.text).join("\n").trim();
      break;
    }

    const responseParts = [];
    for (const fc of calls) {
      const result = await executeSupportTool(fc.name, fc.args || {}, context, state);
      responseParts.push({
        functionResponse: { name: fc.name, response: result },
      });
    }
    contents.push({ role: "user", parts: responseParts });
  }
  return finalReply;
}

async function runOpenAICompatibleSupport(
  { endpoint, apiKey, model },
  { message, history, orderId },
  context,
  state
) {
  const messages = [{ role: "system", content: SUPPORT_SYSTEM_PROMPT }];
  for (const turn of (history || []).slice(-6)) {
    if (!turn?.text) continue;
    messages.push({
      role: turn.role === "assistant" ? "assistant" : "user",
      content: String(turn.text).slice(0, 1000),
    });
  }
  messages.push({
    role: "user",
    content: `${orderId ? `[Focused Order ID: ${orderId}] ` : ""}Customer inquiry: ${message}`,
  });

  const tools = SUPPORT_TOOL_SPECS.map((t) => ({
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
        tools,
        tool_choice: "auto",
        temperature: 0.3,
        max_tokens: 450,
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
      let args = {};
      try {
        args = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch {
        args = {};
      }
      const result = await executeSupportTool(tc.function?.name, args, context, state);
      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify(result),
      });
    }
  }
  return finalReply;
}

async function runDeterministicSupportFallback({ message, orderId }, context, state) {
  const text = String(message || "").toLowerCase();
  const ordersRes = await executeSupportTool(
    "get_active_and_recent_orders",
    { orderId },
    context,
    state
  );

  const targetOrder =
    (orderId && ordersRes.orders.find((o) => o.orderId === orderId)) ||
    ordersRes.orders.find((o) => !["Delivered", "Cancelled"].includes(o.status)) ||
    ordersRes.orders[0];

  if (!targetOrder) {
    return "I checked your account and couldn't find any orders yet. Once you place an order, I can track its live status, ETA, and help with cancellations or delays.";
  }

  const diag = await executeSupportTool(
    "inspect_delivery_and_eta",
    { orderId: targetOrder.orderId },
    context,
    state
  );

  if (/\b(cancel|refund)\b/.test(text)) {
    await executeSupportTool(
      "propose_support_action",
      {
        actionType: "cancel_order",
        orderId: diag.orderId,
        reason: "Customer requested cancellation check",
      },
      context,
      state
    );
    if (state.suggestedAction) {
      return `Order #${diag.shortId} (${diag.restaurantName}) is still Pending (${diag.elapsedMinutes} min ago), so it is eligible for immediate cancellation. Confirm below if you want to cancel it.`;
    }
    return `Order #${diag.shortId} is currently "${diag.status}" (${diag.elapsedMinutes} mins elapsed). Once a restaurant starts preparing or delivering, automatic cancellation isn't available.${diag.isDelayed ? ` Note: ${diag.delayReason}` : ""}`;
  }

  if (diag.policies?.canNudgeDispatch) {
    await executeSupportTool(
      "propose_support_action",
      {
        actionType: "nudge_dispatch",
        orderId: diag.orderId,
        reason: diag.delayReason || "No rider assigned yet",
      },
      context,
      state
    );
  }

  const etaText =
    diag.estimatedEtaMinutes > 0
      ? ` Estimated arrival: ~${diag.estimatedEtaMinutes} mins.`
      : "";
  const riderText = diag.riderAssigned
    ? ` Rider ${diag.riderName} is assigned${diag.riderDistanceKm !== null ? ` (${diag.riderDistanceKm} km away)` : ""}.`
    : "";
  const otpText =
    diag.status === "Out for Delivery"
      ? " Remember to ask the rider for the 6-digit delivery OTP when they arrive."
      : "";
  const delayText = diag.isDelayed ? ` Delay note: ${diag.delayReason}` : "";

  return `Order #${diag.shortId} from ${diag.restaurantName} is currently **${diag.status}** (${diag.elapsedMinutes} min(s) since placement).${etaText}${riderText}${delayText}${otpText}`;
}

export async function runOrderSupportAgent(payload, context) {
  const state = {
    orders: [],
    diagnostics: null,
    suggestedAction: null,
    toolTrace: [],
  };

  let mode = "local-fallback";
  let reply = "";

  if (ENV.GEMINI_API_KEY) {
    try {
      reply = await runGeminiSupport(payload, context, state);
      mode = "gemini";
    } catch (err) {
      console.warn("Gemini support agent error, falling back:", err.message);
      reply = await runDeterministicSupportFallback(payload, context, state);
      mode = "local-fallback";
    }
  } else if (ENV.GROQ_API_KEY) {
    try {
      reply = await runOpenAICompatibleSupport(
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
    } catch (err) {
      console.warn("Groq support agent error, falling back:", err.message);
      reply = await runDeterministicSupportFallback(payload, context, state);
      mode = "local-fallback";
    }
  } else if (ENV.OPENAI_API_KEY) {
    try {
      reply = await runOpenAICompatibleSupport(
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
    } catch (err) {
      console.warn("OpenAI support agent error, falling back:", err.message);
      reply = await runDeterministicSupportFallback(payload, context, state);
      mode = "local-fallback";
    }
  } else {
    reply = await runDeterministicSupportFallback(payload, context, state);
  }

  return {
    reply: reply || "I checked your order status. See the live diagnostics below.",
    mode,
    orders: state.orders,
    diagnostics: state.diagnostics,
    suggestedAction: state.suggestedAction,
    toolTrace: state.toolTrace,
  };
}

/**
 * Execute a user-confirmed support action (cancel_order or nudge_dispatch) safely.
 */
export async function executeConfirmedSupportAction({ userId, actionType, orderId }) {
  if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
    return { statusCode: 400, message: "Valid orderId is required." };
  }

  const order = await Order.findOne({
    _id: new mongoose.Types.ObjectId(orderId),
    user: new mongoose.Types.ObjectId(userId),
  });

  if (!order) {
    return { statusCode: 404, message: "Order not found." };
  }

  if (actionType === "cancel_order") {
    if (order.status !== "Pending") {
      return {
        statusCode: 400,
        message: `Cannot cancel order because its status is already "${order.status}".`,
      };
    }

    order.status = "Cancelled";
    await order.save();

    const refundNote =
      order.paymentMethod === "Online" && order.paymentFlag
        ? " Your online payment is marked for refund processing."
        : "";

    return {
      statusCode: 200,
      message: `Order #${String(order._id).slice(-8).toUpperCase()} has been cancelled.${refundNote}`,
      order,
    };
  }

  if (actionType === "nudge_dispatch") {
    if (!["Pending", "Preparing", "Out for Delivery"].includes(order.status)) {
      return {
        statusCode: 400,
        message: `Dispatch nudge is not applicable when order status is "${order.status}".`,
      };
    }

    const orderLine = order.orders?.[0];
    if (!orderLine) {
      return { statusCode: 400, message: "Order has no restaurant line items." };
    }

    const existingAssignment = await DeliveryAssignment.findOne({ orderId: order._id });
    if (existingAssignment && existingAssignment.status === "assigned") {
      return {
        statusCode: 200,
        message: "A delivery partner is already assigned to this order.",
        assignment: existingAssignment,
      };
    }

    const restaurant = await Restaurant.findById(orderLine.restaurantId).lean();
    const coords =
      restaurant?.location?.coordinates?.length >= 2
        ? restaurant.location.coordinates
        : [
            order.deliveryAddress?.coordinates?.lon,
            order.deliveryAddress?.coordinates?.lat,
          ];

    if (!Number.isFinite(coords[0]) || !Number.isFinite(coords[1])) {
      return {
        statusCode: 400,
        message: "Missing coordinates to search for nearby delivery partners.",
      };
    }

    const nearbyRiders = await User.find({
      role: "deliveryBoy",
      location: {
        $near: {
          $geometry: { type: "Point", coordinates: [coords[0], coords[1]] },
          $maxDistance: 8000,
        },
      },
    })
      .select("_id fullName")
      .limit(10)
      .lean();

    if (nearbyRiders.length === 0) {
      return {
        statusCode: 200,
        message:
          "No online delivery partners were found within 8 km right now. We will keep checking.",
        notifiedCount: 0,
      };
    }

    const riderIds = nearbyRiders.map((r) => r._id);

    if (existingAssignment) {
      existingAssignment.broadcastedTo = riderIds;
      await existingAssignment.save();
    } else {
      const otp = Math.floor(100000 + Math.random() * 900000);
      const created = await DeliveryAssignment.create({
        orderId: order._id,
        restaurantId: orderLine.restaurantId,
        broadcastedTo: riderIds,
        assignedTo: riderIds[0],
        otp,
        status: "unassigned",
      });
      orderLine.assignment = created._id;
      await order.save();
    }

    return {
      statusCode: 200,
      message: `Broadcasted delivery request to ${riderIds.length} nearby delivery partner(s).`,
      notifiedCount: riderIds.length,
    };
  }

  return { statusCode: 400, message: "Unsupported actionType." };
}
