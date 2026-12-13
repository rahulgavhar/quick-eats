import React, { useState, useEffect } from "react";
import { MdLocationOn } from "react-icons/md";
import { useSelector } from "react-redux";
import { Mic, MicOff, Sparkles } from "lucide-react";
import { toast } from "react-toastify";
import useVoiceInput from "../../hooks/useVoiceInput";

const SearchBar = ({
  setSearchCategory,
  setSearchName,
  foodSuggestions,
  currentSuggestionIndex,
  locationName,
  setSelectedRestaurant,
  onAskAgent,
}) => {
  const { mode } = useSelector((state) => state.theme);
  const [localSearch, setLocalSearch] = useState("");
  const [localCategory, setLocalCategory] = useState("All");

  const {
    isSupported: voiceSupported,
    isListening,
    interimTranscript,
    voiceError,
    startListening,
    stopListening,
  } = useVoiceInput({
    onFinalTranscript: (transcript) => {
      setLocalSearch(transcript);
      if (onAskAgent) {
        onAskAgent({ text: transcript, inputMode: "voice" });
      }
    },
  });

  useEffect(() => {
    if (voiceError) {
      toast.error(voiceError);
    }
  }, [voiceError]);

  const categories = [
    "All",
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

  const handleSearch = (e) => {
    e.preventDefault();
    setSearchName(localSearch);
    setSearchCategory(localCategory);
    setSelectedRestaurant(null);
  };

  return (
    <div className="mb-8">
      <form onSubmit={handleSearch}>
        <div
          className={`flex flex-col sm:flex-row gap-0 rounded-2xl sm:rounded-full shadow-md border-2 overflow-hidden transition-colors duration-300 ${
            mode === "dark"
              ? "bg-gray-800 border-gray-600 focus-within:border-green-400"
              : "bg-white border-green-300 focus-within:border-green-500"
          }`}
        >
          {/* Location Section */}
          <div
            className={`flex items-center gap-2 px-6 py-4 sm:border-r-2 whitespace-nowrap transition-colors duration-300 ${
              mode === "dark"
                ? "bg-gray-700 sm:border-gray-600 text-gray-200"
                : "bg-green-50 sm:border-green-200 text-gray-700"
            }`}
          >
            <MdLocationOn size={24} className="text-green-600" />
            <span className="font-semibold">{locationName}</span>
          </div>

          {/* Food Search Section */}
          <input
            type="text"
            placeholder={
              isListening
                ? interimTranscript || "Listening... speak your craving"
                : `Search ${foodSuggestions[currentSuggestionIndex]} or ask AI...`
            }
            value={isListening && interimTranscript ? interimTranscript : localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            className={`border-none flex-1 px-4 py-4 focus:outline-none text-lg transition-colors duration-300 ${
              mode === "dark"
                ? "bg-gray-800 text-white placeholder-gray-400"
                : "bg-white text-gray-900 placeholder-gray-500"
            }`}
          />

          {/* Voice Ordering Mic Button */}
          {voiceSupported && (
            <button
              type="button"
              onClick={isListening ? stopListening : startListening}
              className={`px-3.5 py-3 flex items-center justify-center transition-colors duration-200 cursor-pointer ${
                isListening
                  ? "bg-red-500 text-white animate-pulse"
                  : mode === "dark"
                  ? "bg-gray-800 text-gray-300 hover:text-green-400"
                  : "bg-white text-gray-600 hover:text-green-600"
              }`}
              title={isListening ? "Stop listening" : "Voice Order / Search"}
              aria-label="Voice Order"
            >
              {isListening ? <MicOff size={20} /> : <Mic size={20} />}
            </button>
          )}

          {/* Category Dropdown */}
          <select
            value={localCategory}
            onChange={(e) => setLocalCategory(e.target.value)}
            className={`px-4 py-4 border-none focus:outline-none font-semibold transition-colors duration-300 cursor-pointer ${
              mode === "dark"
                ? "bg-gray-700 text-white"
                : "bg-gray-50 text-gray-700"
            }`}
          >
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>

          {/* Ask AI Button */}
          {onAskAgent && (
            <button
              type="button"
              onClick={() =>
                onAskAgent({
                  text: localSearch.trim(),
                  inputMode: "text",
                })
              }
              className={`px-4 py-4 font-semibold flex items-center justify-center gap-1.5 transition-colors duration-300 cursor-pointer ${
                mode === "dark"
                  ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                  : "bg-emerald-100 hover:bg-emerald-200 text-emerald-800"
              }`}
              title="Ask AI Food Concierge"
            >
              <Sparkles size={18} />
              <span className="hidden md:inline">Ask AI</span>
            </button>
          )}

          {/* Search Button */}
          <button
            type="submit"
            className={`px-6 py-4 font-semibold transition-colors duration-300 ${
              mode === "dark"
                ? "bg-green-600 hover:bg-green-700 text-white"
                : "bg-green-500 hover:bg-green-600 text-white"
            }`}
          >
            Search
          </button>
        </div>
      </form>
    </div>
  );
};

export default SearchBar;
