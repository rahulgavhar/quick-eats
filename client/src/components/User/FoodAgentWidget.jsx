import React, { useState, useRef, useEffect, useCallback } from "react";
import axios from "axios";
import { useSelector } from "react-redux";
import {
  Sparkles,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ShoppingCart,
  X,
  Plus,
  CheckCircle2,
  Wrench,
  ArrowRight,
} from "lucide-react";
import { toast } from "react-toastify";
import BeatLoader from "react-spinners/BeatLoader";
import useVoiceInput from "../../hooks/useVoiceInput";

const QUICK_PROMPTS = [
  "Spicy veg dinner under $15 near me",
  "Comfort food for a cozy night",
  "Add a popular biryani or pasta to my cart",
  "Reorder my last meal",
];

const MOOD_CHIPS = [
  { id: "comfort", label: "🍲 Comfort" },
  { id: "spicy", label: "🌶️ Spicy" },
  { id: "healthy", label: "🥗 Healthy" },
  { id: "late_night", label: "🌙 Late-Night" },
  { id: "sweet", label: "🍰 Sweet" },
  { id: "party", label: "🎉 Feast" },
];

const FoodAgentWidget = ({
  isOpen,
  setIsOpen,
  externalRequest,
  onClearExternalRequest,
  allRestaurants = [],
  radius = 3,
  onAddSingleItem,
  onAddCartBundle,
  onGoToCheckout,
}) => {
  const { mode } = useSelector((state) => state.theme);
  const { coords, cartItems } = useSelector((state) => state.user);

  const [input, setInput] = useState("");
  const [selectedMood, setSelectedMood] = useState("");
  const [speakReplies, setSpeakReplies] = useState(false);
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi! I'm your QuickEats AI Food Concierge. Tell me your craving, budget, mood, or tap the mic to order by voice—I'll find real dishes nearby and build your cart for checkout.",
      items: [],
      cartActions: [],
      toolTrace: [],
    },
  ]);

  const messagesEndRef = useRef(null);
  const speakFnRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, loading]);

  const sendToAgent = useCallback(
    async ({ text, moodOverride, inputMode = "text" }) => {
      const trimmed = String(text || "").trim();
      const activeMood = moodOverride !== undefined ? moodOverride : selectedMood;
      if (!trimmed && !activeMood) return;

      const userMsg = {
        id: `user-${Date.now()}`,
        role: "user",
        text:
          trimmed ||
          `Show me ${activeMood.replace("_", " ")} mood food nearby`,
        inputMode,
      };

      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setLoading(true);

      const apiURL = import.meta.env.VITE_API_URL;

      try {
        const nearbyRestaurantIds = (allRestaurants || [])
          .map((r) => r._id || r.id)
          .filter(Boolean);

        const historyPayload = messages
          .filter((m) => m.id !== "welcome")
          .slice(-6)
          .map((m) => ({ role: m.role, text: m.text }));

        const res = await axios.post(
          `${apiURL}/api/agent/discover`,
          {
            message: userMsg.text,
            history: historyPayload,
            mood: activeMood || "",
            inputMode,
            coords: coords?.lat && coords?.lon ? coords : null,
            radiusKm: radius || 5,
            nearbyRestaurantIds,
          },
          { withCredentials: true }
        );

        const data = res.data || {};
        const assistantMsg = {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          text: data.reply || "Here is what I found for you.",
          voiceSummary: data.voiceSummary,
          agentMode: data.mode,
          items: Array.isArray(data.items) ? data.items : [],
          cartActions: Array.isArray(data.cartActions) ? data.cartActions : [],
          toolTrace: Array.isArray(data.toolTrace) ? data.toolTrace : [],
          addedToCart: false,
        };

        setMessages((prev) => [...prev, assistantMsg]);

        if (speakReplies && (data.voiceSummary || data.reply) && speakFnRef.current) {
          speakFnRef.current(data.voiceSummary || data.reply);
        }
      } catch (err) {
        const errMsg =
          err.response?.data?.message ||
          "Sorry, I had trouble reaching the AI concierge. Please try again.";
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            text: errMsg,
            items: [],
            cartActions: [],
            toolTrace: [],
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [allRestaurants, coords, messages, radius, selectedMood, speakReplies]
  );

  const {
    isSupported: voiceSupported,
    canSpeak,
    isListening,
    interimTranscript,
    voiceError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  } = useVoiceInput({
    onFinalTranscript: (transcript) => {
      sendToAgent({ text: transcript, inputMode: "voice" });
    },
  });

  useEffect(() => {
    speakFnRef.current = speak;
  }, [speak]);

  useEffect(() => {
    if (voiceError) {
      toast.error(voiceError);
    }
  }, [voiceError]);

  // Handle external triggers from SearchBar or MoodDiscoveryBar
  useEffect(() => {
    if (!externalRequest) return;
    setIsOpen(true);
    if (externalRequest.mood) {
      setSelectedMood(externalRequest.mood);
    }
    if (externalRequest.text || externalRequest.mood) {
      sendToAgent({
        text:
          externalRequest.text ||
          `Suggest the best ${externalRequest.mood.replace("_", " ")} dishes nearby and help me pick`,
        moodOverride: externalRequest.mood || "",
        inputMode: externalRequest.inputMode || "text",
      });
    }
    if (onClearExternalRequest) {
      onClearExternalRequest();
    }
  }, [externalRequest, onClearExternalRequest, sendToAgent, setIsOpen]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (loading) return;
    sendToAgent({ text: input, inputMode: "text" });
  };

  const handleApplyCartProposal = (msgId, cartActions, goCheckout = false) => {
    if (!cartActions || cartActions.length === 0) return;
    onAddCartBundle(cartActions);
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, addedToCart: true } : m))
    );
    toast.success(`Added ${cartActions.length} item(s) to your cart!`);
    if (goCheckout && onGoToCheckout) {
      onGoToCheckout();
    }
  };

  const handleToggleSpeak = () => {
    if (speakReplies) {
      stopSpeaking();
    }
    setSpeakReplies((prev) => !prev);
  };

  return (
    <>
      {/* Floating Concierge Launcher */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2.5 px-5 py-3.5 rounded-full bg-linear-to-r from-green-600 to-emerald-500 text-white font-bold shadow-2xl hover:shadow-green-500/30 hover:scale-105 active:scale-95 transition cursor-pointer"
          aria-label="Open AI Food Concierge"
        >
          <Sparkles className="w-5 h-5" />
          <span>AI Food Concierge</span>
          {cartItems.length > 0 && (
            <span className="ml-1 px-2 py-0.5 text-xs rounded-full bg-white/20">
              {cartItems.reduce((sum, i) => sum + (i.quantity || 1), 0)}
            </span>
          )}
        </button>
      )}

      {/* Conversational Agent Drawer */}
      {isOpen && (
        <div
          className={`fixed bottom-4 right-4 z-50 w-[94vw] sm:w-[440px] max-h-[85vh] flex flex-col rounded-2xl shadow-2xl border overflow-hidden transition-colors duration-300 ${
            mode === "dark"
              ? "bg-gray-900 border-gray-700 text-white"
              : "bg-white border-green-200 text-gray-900"
          }`}
        >
          {/* Header */}
          <div className="bg-linear-to-r from-green-600 to-emerald-500 text-white px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-white/20">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base leading-tight">
                  AI Food Concierge
                </h3>
                <p className="text-[11px] text-green-100">
                  Voice Ordering • Mood Discovery • Cart Builder
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {canSpeak && (
                <button
                  type="button"
                  onClick={handleToggleSpeak}
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    speakReplies ? "bg-white/30" : "hover:bg-white/20"
                  }`}
                  title={
                    speakReplies
                      ? "Mute voice replies"
                      : "Speak AI replies aloud"
                  }
                >
                  {speakReplies ? (
                    <Volume2 className="w-4 h-4" />
                  ) : (
                    <VolumeX className="w-4 h-4" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  stopListening();
                  stopSpeaking();
                  setIsOpen(false);
                }}
                className="p-1.5 rounded-lg hover:bg-white/20 transition cursor-pointer"
                aria-label="Close AI Food Concierge"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Mood Context Strip */}
          <div
            className={`px-3 py-2 border-b flex items-center gap-1.5 overflow-x-auto ${
              mode === "dark"
                ? "bg-gray-800/70 border-gray-700"
                : "bg-green-50/70 border-green-100"
            }`}
          >
            {MOOD_CHIPS.map((m) => {
              const active = selectedMood === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    setSelectedMood((prev) => (prev === m.id ? "" : m.id))
                  }
                  className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                    active
                      ? "bg-green-500 text-white"
                      : mode === "dark"
                      ? "bg-gray-700 text-gray-300 hover:bg-gray-600"
                      : "bg-white text-gray-700 border border-green-200 hover:bg-green-100"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Conversation Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-4 min-h-[280px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-green-600 text-white rounded-br-sm"
                      : mode === "dark"
                      ? "bg-gray-800 text-gray-100 border border-gray-700 rounded-bl-sm"
                      : "bg-gray-100 text-gray-800 rounded-bl-sm"
                  }`}
                >
                  {msg.inputMode === "voice" && msg.role === "user" && (
                    <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide opacity-80 mr-1.5">
                      <Mic className="w-3 h-3" /> Voice:
                    </span>
                  )}
                  <span>{msg.text}</span>
                </div>

                {/* Transparent Agent Tool Trace */}
                {msg.toolTrace && msg.toolTrace.length > 0 && (
                  <div
                    className={`mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] ${
                      mode === "dark" ? "text-gray-400" : "text-gray-500"
                    }`}
                  >
                    <Wrench className="w-3 h-3 text-green-500" />
                    {msg.toolTrace.map((t, idx) => (
                      <span
                        key={`${t.tool}-${idx}`}
                        className={`px-2 py-0.5 rounded-full ${
                          mode === "dark" ? "bg-gray-800" : "bg-gray-100"
                        }`}
                      >
                        {t.summary}
                      </span>
                    ))}
                  </div>
                )}

                {/* Cart Proposal Card */}
                {msg.cartActions && msg.cartActions.length > 0 && (
                  <div
                    className={`mt-2 w-full rounded-xl p-3 border ${
                      mode === "dark"
                        ? "bg-emerald-950/40 border-emerald-700/60"
                        : "bg-emerald-50 border-emerald-200"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <ShoppingCart className="w-3.5 h-3.5" />
                        Proposed Cart ({msg.cartActions.length})
                      </span>
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        $
                        {msg.cartActions
                          .reduce(
                            (sum, i) => sum + i.price * (i.quantity || 1),
                            0
                          )
                          .toFixed(2)}
                      </span>
                    </div>

                    <div className="space-y-1 mb-2.5">
                      {msg.cartActions.map((c) => (
                        <div
                          key={`${c.id}-${c.restaurantId}`}
                          className="flex justify-between text-xs"
                        >
                          <span className="truncate pr-2">
                            {c.quantity}× {c.name}{" "}
                            <span className="opacity-70">
                              ({c.restaurantName})
                            </span>
                          </span>
                          <span className="font-semibold shrink-0">
                            ${(c.price * (c.quantity || 1)).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {msg.addedToCart ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-green-600 dark:text-green-400 flex items-center gap-1">
                          <CheckCircle2 className="w-4 h-4" /> Added to cart
                        </span>
                        {onGoToCheckout && (
                          <button
                            type="button"
                            onClick={onGoToCheckout}
                            className="text-xs font-bold px-3 py-1.5 rounded-lg bg-green-600 text-white hover:bg-green-700 transition cursor-pointer flex items-center gap-1"
                          >
                            Checkout <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyCartProposal(
                              msg.id,
                              msg.cartActions,
                              false
                            )
                          }
                          className="flex-1 py-1.5 px-3 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-semibold transition cursor-pointer"
                        >
                          Add All to Cart
                        </button>
                        {onGoToCheckout && (
                          <button
                            type="button"
                            onClick={() =>
                              handleApplyCartProposal(
                                msg.id,
                                msg.cartActions,
                                true
                              )
                            }
                            className="py-1.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition cursor-pointer"
                          >
                            Add & Checkout
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Recommended Dish Mini-Cards */}
                {msg.items && msg.items.length > 0 && (
                  <div className="mt-2 w-full space-y-2">
                    {msg.items.slice(0, 5).map((item) => (
                      <div
                        key={`${msg.id}-${item.id}`}
                        className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border ${
                          mode === "dark"
                            ? "bg-gray-800/90 border-gray-700"
                            : "bg-white border-gray-200 shadow-xs"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                item.foodType === "Vegetarian"
                                  ? "bg-green-500"
                                  : "bg-red-500"
                              }`}
                            />
                            <p className="font-semibold text-xs sm:text-sm truncate">
                              {item.name}
                            </p>
                          </div>
                          <p
                            className={`text-[11px] truncate ${
                              mode === "dark"
                                ? "text-gray-400"
                                : "text-gray-500"
                            }`}
                          >
                            {item.restaurantName} • {item.category}
                          </p>
                          <p className="text-xs font-bold text-green-500 mt-0.5">
                            ${item.price}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onAddSingleItem(item, {
                              id: item.restaurantId,
                              name: item.restaurantName || "Restaurant",
                            });
                            toast.success(`Added ${item.name} to cart`);
                          }}
                          className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-500 hover:bg-green-600 text-white text-xs font-semibold transition cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                <BeatLoader color="#22c55e" size={7} />
                <span>Finding dishes nearby...</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompt Suggestions (when conversation is fresh) */}
          {messages.length <= 2 && !loading && (
            <div className="px-3 pb-2 flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendToAgent({ text: prompt, inputMode: "text" })}
                  className={`text-[11px] px-2.5 py-1 rounded-full transition cursor-pointer ${
                    mode === "dark"
                      ? "bg-gray-800 text-gray-300 hover:bg-gray-700 border border-gray-700"
                      : "bg-gray-100 text-gray-700 hover:bg-green-50 border border-gray-200"
                  }`}
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Voice Live Transcript Banner */}
          {isListening && (
            <div className="px-3 py-2 bg-red-500/10 border-t border-red-500/30 flex items-center justify-between text-xs text-red-600 dark:text-red-400">
              <span className="flex items-center gap-2 font-medium truncate">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                {interimTranscript || "Listening... speak your order or craving"}
              </span>
              <button
                type="button"
                onClick={stopListening}
                className="font-bold underline ml-2 shrink-0 cursor-pointer"
              >
                Stop
              </button>
            </div>
          )}

          {/* Input Bar + Voice Ordering Mic */}
          <form
            onSubmit={handleSubmit}
            className={`p-3 border-t flex items-center gap-2 ${
              mode === "dark"
                ? "bg-gray-800 border-gray-700"
                : "bg-gray-50 border-gray-200"
            }`}
          >
            {voiceSupported && (
              <button
                type="button"
                onClick={isListening ? stopListening : startListening}
                disabled={loading}
                className={`p-2.5 rounded-full transition cursor-pointer shrink-0 ${
                  isListening
                    ? "bg-red-500 text-white animate-pulse"
                    : mode === "dark"
                    ? "bg-gray-700 text-gray-200 hover:bg-gray-600"
                    : "bg-white text-gray-700 border border-gray-300 hover:bg-green-50"
                }`}
                title={
                  isListening ? "Stop voice ordering" : "Speak your food order"
                }
                aria-label="Voice Ordering"
              >
                {isListening ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
            )}

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                selectedMood
                  ? `Craving ${selectedMood.replace("_", " ")}... add details`
                  : "Ask for spicy veg, comfort food, or reorder..."
              }
              className={`flex-1 px-3.5 py-2 rounded-full text-sm focus:outline-none border ${
                mode === "dark"
                  ? "bg-gray-900 border-gray-600 text-white placeholder-gray-400 focus:border-green-500"
                  : "bg-white border-gray-300 text-gray-900 placeholder-gray-500 focus:border-green-500"
              }`}
            />

            <button
              type="submit"
              disabled={loading || (!input.trim() && !selectedMood)}
              className="p-2.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white transition cursor-pointer shrink-0"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};

export default FoodAgentWidget;
