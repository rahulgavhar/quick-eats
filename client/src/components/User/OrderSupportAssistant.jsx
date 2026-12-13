import React, { useState, useRef, useEffect, useCallback } from "react";
import axios from "axios";
import { useSelector } from "react-redux";
import {
  Sparkles,
  Send,
  X,
  Wrench,
  Clock,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  ShieldAlert,
} from "lucide-react";
import { toast } from "react-toastify";
import BeatLoader from "react-spinners/BeatLoader";

const SUPPORT_QUICK_PROMPTS = [
  "Where is my order?",
  "Why is my order taking long?",
  "Can I cancel this order?",
  "Check rider ETA & OTP info",
];

const OrderSupportAssistant = ({
  isOpen,
  setIsOpen,
  focusedOrderId,
  externalQuery,
  onClearExternalQuery,
  onOrderUpdated,
}) => {
  const { mode } = useSelector((state) => state.theme);
  const apiURL = import.meta.env.VITE_API_URL;

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [executingAction, setExecutingAction] = useState(false);
  const [latestDiagnostics, setLatestDiagnostics] = useState(null);
  const [messages, setMessages] = useState([
    {
      id: "welcome-support",
      role: "assistant",
      text: "Hi! I'm your QuickEats Order Support & Delivery Assistant. Ask me about live ETA, rider location, delays, OTP confirmation, or order cancellation.",
      toolTrace: [],
      suggestedAction: null,
      actionExecuted: false,
    },
  ]);

  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, loading]);

  const sendInquiry = useCallback(
    async (text, orderIdOverride = null) => {
      const trimmed = String(text || "").trim();
      if (!trimmed) return;

      const userMsg = {
        id: `user-${Date.now()}`,
        role: "user",
        text: trimmed,
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setLoading(true);

      try {
        const historyPayload = messages
          .filter((m) => m.id !== "welcome-support")
          .slice(-6)
          .map((m) => ({ role: m.role, text: m.text }));

        const res = await axios.post(
          `${apiURL}/api/agent/support`,
          {
            message: trimmed,
            orderId: orderIdOverride || focusedOrderId || null,
            history: historyPayload,
          },
          { withCredentials: true }
        );

        const data = res.data || {};
        if (data.diagnostics) {
          setLatestDiagnostics(data.diagnostics);
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-${Date.now()}`,
            role: "assistant",
            text: data.reply || "Here is what I found for your order.",
            toolTrace: Array.isArray(data.toolTrace) ? data.toolTrace : [],
            suggestedAction: data.suggestedAction || null,
            actionExecuted: false,
          },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            text:
              err.response?.data?.message ||
              "Could not reach Order Support Assistant right now.",
            toolTrace: [],
            suggestedAction: null,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [apiURL, focusedOrderId, messages]
  );

  useEffect(() => {
    if (!externalQuery) return;
    setIsOpen(true);
    sendInquiry(externalQuery.text, externalQuery.orderId || null);
    if (onClearExternalQuery) {
      onClearExternalQuery();
    }
  }, [externalQuery, onClearExternalQuery, sendInquiry, setIsOpen]);

  const handleConfirmAction = async (msgId, suggestedAction) => {
    if (!suggestedAction) return;
    setExecutingAction(true);
    try {
      const res = await axios.post(
        `${apiURL}/api/agent/support/execute`,
        {
          actionType: suggestedAction.actionType,
          orderId: suggestedAction.orderId,
        },
        { withCredentials: true }
      );

      toast.success(res.data?.message || "Action completed!");
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === msgId ? { ...m, actionExecuted: true } : m
        ),
        {
          id: `sys-${Date.now()}`,
          role: "assistant",
          text: res.data?.message || "Support action completed.",
          toolTrace: [],
          suggestedAction: null,
        },
      ]);

      if (onOrderUpdated) {
        await onOrderUpdated();
      }
    } catch (err) {
      toast.error(
        err.response?.data?.message || "Could not complete the support action."
      );
    } finally {
      setExecutingAction(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (loading) return;
    sendInquiry(input);
  };

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-[2100] flex items-center gap-2 px-5 py-3.5 rounded-full bg-linear-to-r from-blue-600 to-indigo-600 text-white font-bold shadow-2xl hover:scale-105 active:scale-95 transition cursor-pointer"
        >
          <Sparkles className="w-5 h-5" />
          <span>Order Support AI</span>
        </button>
      )}

      {isOpen && (
        <div
          className={`fixed bottom-4 right-4 z-[2100] w-[94vw] sm:w-[430px] max-h-[85vh] flex flex-col rounded-2xl shadow-2xl border overflow-hidden ${
            mode === "dark"
              ? "bg-gray-900 border-gray-700 text-white"
              : "bg-white border-blue-200 text-gray-900"
          }`}
        >
          {/* Header */}
          <div className="bg-linear-to-r from-blue-600 to-indigo-600 text-white px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-white/20">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base leading-tight">
                  Order Support & Delivery AI
                </h3>
                <p className="text-[11px] text-blue-100">
                  {focusedOrderId
                    ? `Inspecting Order #${focusedOrderId.slice(-8).toUpperCase()}`
                    : "Live ETA • Delay Diagnosis • Policy Actions"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg hover:bg-white/20 transition cursor-pointer"
              aria-label="Close Order Support AI"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Live Diagnostics Banner */}
          {latestDiagnostics && (
            <div
              className={`px-3.5 py-2.5 border-b text-xs space-y-1 ${
                latestDiagnostics.isDelayed
                  ? mode === "dark"
                    ? "bg-amber-950/40 border-amber-800/50 text-amber-200"
                    : "bg-amber-50 border-amber-200 text-amber-900"
                  : mode === "dark"
                  ? "bg-gray-800/80 border-gray-700 text-gray-200"
                  : "bg-blue-50/70 border-blue-100 text-gray-800"
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>
                  #{latestDiagnostics.shortId} • {latestDiagnostics.status}
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {latestDiagnostics.elapsedMinutes}m elapsed
                  {latestDiagnostics.estimatedEtaMinutes > 0
                    ? ` • ETA ~${latestDiagnostics.estimatedEtaMinutes}m`
                    : ""}
                </span>
              </div>
              {latestDiagnostics.riderAssigned && (
                <div className="flex items-center gap-1.5 opacity-90">
                  <MapPin className="w-3.5 h-3.5 text-blue-500" />
                  <span>
                    Rider: {latestDiagnostics.riderName}
                    {latestDiagnostics.riderDistanceKm !== null
                      ? ` (${latestDiagnostics.riderDistanceKm} km away)`
                      : ""}
                  </span>
                </div>
              )}
              {latestDiagnostics.isDelayed && latestDiagnostics.delayReason && (
                <div className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>{latestDiagnostics.delayReason}</span>
                </div>
              )}
            </div>
          )}

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 min-h-[260px]">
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
                      ? "bg-blue-600 text-white rounded-br-sm"
                      : mode === "dark"
                      ? "bg-gray-800 text-gray-100 border border-gray-700 rounded-bl-sm"
                      : "bg-gray-100 text-gray-800 rounded-bl-sm"
                  }`}
                >
                  {msg.text}
                </div>

                {msg.toolTrace && msg.toolTrace.length > 0 && (
                  <div
                    className={`mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] ${
                      mode === "dark" ? "text-gray-400" : "text-gray-500"
                    }`}
                  >
                    <Wrench className="w-3 h-3 text-blue-500" />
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

                {/* Confirmation-Gated Support Action Card */}
                {msg.suggestedAction && (
                  <div
                    className={`mt-2 w-full rounded-xl p-3 border ${
                      mode === "dark"
                        ? "bg-indigo-950/40 border-indigo-700/60"
                        : "bg-indigo-50 border-indigo-200"
                    }`}
                  >
                    <div className="flex items-start gap-2 mb-2">
                      <ShieldAlert className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs font-bold">
                          {msg.suggestedAction.title}
                        </p>
                        <p className="text-xs opacity-80">
                          {msg.suggestedAction.description}
                        </p>
                      </div>
                    </div>

                    {msg.actionExecuted ? (
                      <span className="text-xs font-semibold text-green-600 dark:text-green-400 flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" /> Action executed
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={executingAction}
                        onClick={() =>
                          handleConfirmAction(msg.id, msg.suggestedAction)
                        }
                        className={`w-full py-1.5 px-3 rounded-lg text-xs font-bold text-white transition cursor-pointer disabled:opacity-50 ${
                          msg.suggestedAction.actionType === "cancel_order"
                            ? "bg-red-600 hover:bg-red-700"
                            : "bg-blue-600 hover:bg-blue-700"
                        }`}
                      >
                        {executingAction
                          ? "Processing..."
                          : msg.suggestedAction.confirmLabel}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                <BeatLoader color="#3b82f6" size={7} />
                <span>Inspecting order & delivery status...</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompts */}
          {messages.length <= 2 && !loading && (
            <div className="px-3 pb-2 flex flex-wrap gap-1.5">
              {SUPPORT_QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendInquiry(prompt)}
                  className={`text-[11px] px-2.5 py-1 rounded-full transition cursor-pointer ${
                    mode === "dark"
                      ? "bg-gray-800 text-gray-300 hover:bg-gray-700 border border-gray-700"
                      : "bg-gray-100 text-gray-700 hover:bg-blue-50 border border-gray-200"
                  }`}
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            className={`p-3 border-t flex items-center gap-2 ${
              mode === "dark"
                ? "bg-gray-800 border-gray-700"
                : "bg-gray-50 border-gray-200"
            }`}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about ETA, delay, rider, or cancel..."
              className={`flex-1 px-3.5 py-2 rounded-full text-sm focus:outline-none border ${
                mode === "dark"
                  ? "bg-gray-900 border-gray-600 text-white placeholder-gray-400 focus:border-blue-500"
                  : "bg-white border-gray-300 text-gray-900 placeholder-gray-500 focus:border-blue-500"
              }`}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="p-2.5 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition cursor-pointer shrink-0"
              aria-label="Send support message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};

export default OrderSupportAssistant;
