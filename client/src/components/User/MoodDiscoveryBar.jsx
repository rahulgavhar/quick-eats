import React, { useState } from "react";
import axios from "axios";
import { useSelector } from "react-redux";
import { Sparkles, X, Leaf } from "lucide-react";
import BeatLoader from "react-spinners/BeatLoader";
import FoodCard from "../General/FoodCard";

const MOOD_OPTIONS = [
  { id: "comfort", emoji: "🍲", label: "Comfort Food" },
  { id: "spicy", emoji: "🌶️", label: "Spicy Craving" },
  { id: "healthy", emoji: "🥗", label: "Healthy & Light" },
  { id: "late_night", emoji: "🌙", label: "Late-Night Bite" },
  { id: "sweet", emoji: "🍰", label: "Sweet Tooth" },
  { id: "party", emoji: "🎉", label: "Group / Feast" },
];

const MoodDiscoveryBar = ({
  allRestaurants = [],
  radius = 3,
  addToCart,
  onOpenAgentWithMood,
}) => {
  const { mode } = useSelector((state) => state.theme);
  const { coords } = useSelector((state) => state.user);

  const [selectedMood, setSelectedMood] = useState(null);
  const [vegOnly, setVegOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [moodResult, setMoodResult] = useState(null);

  const fetchMoodRecommendations = async (moodId, nextVegOnly = vegOnly) => {
    const apiURL = import.meta.env.VITE_API_URL;
    if (!apiURL) return;

    setSelectedMood(moodId);
    setLoading(true);
    setError(null);

    try {
      const nearbyRestaurantIds = (allRestaurants || [])
        .map((r) => r._id || r.id)
        .filter(Boolean);

      const res = await axios.post(
        `${apiURL}/api/agent/mood`,
        {
          mood: moodId,
          foodType: nextVegOnly ? "Vegetarian" : undefined,
          coords: coords?.lat && coords?.lon ? coords : null,
          radiusKm: radius || 5,
          nearbyRestaurantIds,
        },
        { withCredentials: true }
      );

      setMoodResult(res.data);
    } catch (err) {
      setError(
        err.response?.data?.message || "Could not load mood recommendations."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleToggleVeg = () => {
    const nextVeg = !vegOnly;
    setVegOnly(nextVeg);
    if (selectedMood) {
      fetchMoodRecommendations(selectedMood, nextVeg);
    }
  };

  const handleClear = () => {
    setSelectedMood(null);
    setMoodResult(null);
    setError(null);
  };

  return (
    <div className="mb-8">
      {/* Mood Pills Header */}
      <div
        className={`rounded-2xl p-4 shadow-sm border transition-colors duration-300 ${
          mode === "dark"
            ? "bg-gray-800/90 border-gray-700"
            : "bg-white/90 border-green-100"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-green-500" />
            <h3
              className={`font-bold text-base sm:text-lg ${
                mode === "dark" ? "text-white" : "text-gray-800"
              }`}
            >
              Mood-Based Discovery
            </h3>
            <span
              className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                mode === "dark"
                  ? "bg-green-900/50 text-green-300"
                  : "bg-green-100 text-green-700"
              }`}
            >
              AI Curated
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleVeg}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                vegOnly
                  ? "bg-green-600 text-white border-green-600"
                  : mode === "dark"
                  ? "bg-gray-700 text-gray-300 border-gray-600 hover:bg-gray-600"
                  : "bg-gray-100 text-gray-700 border-gray-200 hover:bg-gray-200"
              }`}
            >
              <Leaf className="w-3.5 h-3.5" />
              Veg Only
            </button>

            {selectedMood && (
              <button
                type="button"
                onClick={handleClear}
                className={`p-1.5 rounded-full transition cursor-pointer ${
                  mode === "dark"
                    ? "text-gray-400 hover:bg-gray-700 hover:text-white"
                    : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                }`}
                title="Clear mood filter"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Mood Chips */}
        <div className="flex flex-wrap gap-2">
          {MOOD_OPTIONS.map((mood) => {
            const active = selectedMood === mood.id;
            return (
              <button
                key={mood.id}
                type="button"
                onClick={() =>
                  active
                    ? handleClear()
                    : fetchMoodRecommendations(mood.id)
                }
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-medium transition cursor-pointer ${
                  active
                    ? "bg-green-500 text-white shadow-md scale-[1.02]"
                    : mode === "dark"
                    ? "bg-gray-700 text-gray-200 hover:bg-gray-600"
                    : "bg-green-50 text-gray-800 hover:bg-green-100 border border-green-200"
                }`}
              >
                <span>{mood.emoji}</span>
                <span>{mood.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mood Results Grid */}
      {selectedMood && (
        <div className="mt-4">
          {loading ? (
            <div className="flex items-center justify-center py-8 gap-3">
              <BeatLoader color="#22c55e" size={10} />
              <span
                className={`text-sm font-medium ${
                  mode === "dark" ? "text-gray-300" : "text-gray-600"
                }`}
              >
                Matching nearby dishes to your mood...
              </span>
            </div>
          ) : error ? (
            <div
              className={`p-4 rounded-xl border-l-4 border-red-500 text-sm ${
                mode === "dark"
                  ? "bg-red-900/20 text-red-300"
                  : "bg-red-50 text-red-700"
              }`}
            >
              {error}
            </div>
          ) : moodResult?.items?.length > 0 ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h4
                    className={`font-bold text-lg ${
                      mode === "dark" ? "text-white" : "text-gray-800"
                    }`}
                  >
                    {moodResult.mood?.label} Picks ({moodResult.items.length})
                  </h4>
                  <p
                    className={`text-xs ${
                      mode === "dark" ? "text-gray-400" : "text-gray-600"
                    }`}
                  >
                    {moodResult.mood?.description}
                  </p>
                </div>

                {onOpenAgentWithMood && (
                  <button
                    type="button"
                    onClick={() => onOpenAgentWithMood(selectedMood)}
                    className="text-xs sm:text-sm font-semibold px-3.5 py-1.5 rounded-full bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/30 hover:bg-green-500/20 transition cursor-pointer flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Refine with AI Concierge
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                {moodResult.items.map((item) => (
                  <FoodCard
                    key={item._id || item.id}
                    food={{
                      id: item._id || item.id,
                      ...item,
                    }}
                    onAddToCart={() =>
                      addToCart(
                        {
                          id: item._id || item.id,
                          ...item,
                        },
                        {
                          id: item.restaurantId,
                          name: item.restaurantName || "Restaurant",
                        }
                      )
                    }
                  />
                ))}
              </div>
            </div>
          ) : (
            <div
              className={`p-6 rounded-xl text-center ${
                mode === "dark" ? "bg-gray-800 text-gray-300" : "bg-white text-gray-600"
              }`}
            >
              No dishes matched that mood nearby. Try toggling off Veg Only or increasing your radius!
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default MoodDiscoveryBar;
