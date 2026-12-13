import React, { useState } from "react";
import axios from "axios";
import { useSelector } from "react-redux";
import {
  Sparkles,
  Upload,
  X,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  FileText,
  RefreshCw,
} from "lucide-react";
import { toast } from "react-toastify";
import BeatLoader from "react-spinners/BeatLoader";

const CATEGORIES = [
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

const SAMPLE_MENU_TEXT = `Starters
Paneer Tikka Masala .... 11.99
Crispy Chicken Wings .... 10.50

Main Course
Butter Chicken .... 15.99
Veg Biryani .... 12.49
Dal Makhani .... 10.99

Desserts & Beverages
Chocolate Brownie .... 6.50
Mango Lassi .... 4.50`;

const MenuDigitizerModal = ({ restaurant, onClose, onItemsSaved }) => {
  const { mode } = useSelector((state) => state.theme);
  const apiURL = import.meta.env.VITE_API_URL;

  const [menuFile, setMenuFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [rawText, setRawText] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);

  const [draftItems, setDraftItems] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [extractionMeta, setExtractionMeta] = useState(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setMenuFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setMenuFile(null);
    setPreviewUrl(null);
  };

  const handleExtract = async (e) => {
    e.preventDefault();
    if (!menuFile && !rawText.trim()) {
      toast.error("Upload a menu photo or paste menu text first.");
      return;
    }

    setExtracting(true);
    setWarnings([]);

    try {
      const formData = new FormData();
      if (menuFile) {
        formData.append("menuImage", menuFile);
      }
      if (rawText.trim()) {
        formData.append("rawText", rawText.trim());
      }

      const res = await axios.post(`${apiURL}/api/agent/menu/digitize`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        withCredentials: true,
      });

      const data = res.data || {};
      setDraftItems(Array.isArray(data.items) ? data.items : []);
      setWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      setExtractionMeta({
        mode: data.mode,
        cuisineGuess: data.cuisineGuess,
        summary: data.summary,
      });

      if (data.items?.length > 0) {
        toast.success(
          `Extracted ${data.items.length} dish(es). Review before saving!`
        );
      } else {
        toast.info("No dishes extracted. Check warnings below.");
      }
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to digitize menu."
      );
    } finally {
      setExtracting(false);
    }
  };

  const updateDraftField = (index, field, value) => {
    setDraftItems((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      )
    );
  };

  const removeDraftRow = (index) => {
    setDraftItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const selectAllNonDuplicates = () => {
    setDraftItems((prev) =>
      prev.map((item) => ({ ...item, selected: !item.isDuplicate }))
    );
  };

  const selectedItems = draftItems.filter((i) => i.selected);

  const handleSaveSelected = async () => {
    if (selectedItems.length === 0) {
      toast.error("Select at least one dish to add to your menu.");
      return;
    }

    setSaving(true);
    try {
      const res = await axios.post(
        `${apiURL}/api/agent/menu/bulk-save`,
        { items: selectedItems },
        { withCredentials: true }
      );

      const savedItems = res.data?.items || [];
      toast.success(
        res.data?.message || `Added ${savedItems.length} item(s) to menu!`
      );
      if (onItemsSaved) {
        onItemsSaved(savedItems);
      }
      onClose();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to save verified items."
      );
    } finally {
      setSaving(false);
    }
  };

  const resetToUpload = () => {
    setDraftItems([]);
    setWarnings([]);
    setExtractionMeta(null);
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-3 sm:p-4">
      <div
        className={`w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl shadow-2xl overflow-hidden border ${
          mode === "dark"
            ? "bg-gray-900 border-gray-700 text-white"
            : "bg-white border-green-200 text-gray-900"
        }`}
      >
        {/* Header */}
        <div className="bg-linear-to-r from-green-600 to-teal-500 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold">
                AI Menu Digitization Agent
              </h2>
              <p className="text-xs text-green-100">
                Upload a menu card photo or paste menu text → Review & verify → Bulk import into {restaurant?.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/20 transition cursor-pointer"
            aria-label="Close AI Menu Digitizer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Warnings */}
          {warnings.length > 0 && (
            <div
              className={`p-3.5 rounded-xl border-l-4 border-amber-500 text-xs sm:text-sm space-y-1 ${
                mode === "dark"
                  ? "bg-amber-950/40 text-amber-200"
                  : "bg-amber-50 text-amber-900"
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                Extraction Notes
              </div>
              {warnings.map((w, idx) => (
                <p key={idx}>{w}</p>
              ))}
            </div>
          )}

          {/* Step 1: Upload / Paste Form (shown when no drafts yet) */}
          {draftItems.length === 0 ? (
            <form onSubmit={handleExtract} className="space-y-5">
              {/* Image Upload Dropzone */}
              <div>
                <label className="block text-sm font-semibold mb-2">
                  1. Upload Menu Card Photo (JPG, PNG, WEBP)
                </label>

                {!previewUrl ? (
                  <label
                    className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-6 cursor-pointer transition ${
                      mode === "dark"
                        ? "border-gray-700 bg-gray-800/60 hover:border-green-500"
                        : "border-green-300 bg-green-50/50 hover:border-green-500"
                    }`}
                  >
                    <Upload className="w-8 h-8 text-green-500 mb-2" />
                    <span className="text-sm font-semibold">
                      Click to upload a menu card image
                    </span>
                    <span
                      className={`text-xs mt-1 ${
                        mode === "dark" ? "text-gray-400" : "text-gray-500"
                      }`}
                    >
                      AI extracts dishes, prices, Veg/Non-Veg tags, categories & descriptions
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <div
                    className={`relative rounded-xl border p-3 flex items-center gap-4 ${
                      mode === "dark"
                        ? "bg-gray-800 border-gray-700"
                        : "bg-gray-50 border-gray-200"
                    }`}
                  >
                    <img
                      src={previewUrl}
                      alt="Uploaded menu preview"
                      className="w-24 h-24 object-cover rounded-lg"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm truncate">
                        {menuFile?.name}
                      </p>
                      <p
                        className={`text-xs ${
                          mode === "dark" ? "text-gray-400" : "text-gray-500"
                        }`}
                      >
                        {((menuFile?.size || 0) / 1024).toFixed(1)} KB • Ready for AI extraction
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearFile}
                      className="p-2 rounded-lg bg-red-500/10 text-red-500 hover:bg-red-500/20 transition cursor-pointer"
                      title="Remove image"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Raw Menu Text Input */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-semibold flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-green-500" />
                    2. Or Paste Menu Text / Extra Notes
                  </label>
                  <button
                    type="button"
                    onClick={() => setRawText(SAMPLE_MENU_TEXT)}
                    className="text-xs font-semibold text-green-600 dark:text-green-400 hover:underline cursor-pointer"
                  >
                    Load Sample Menu
                  </button>
                </div>
                <textarea
                  rows={6}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder={`Paste menu lines (e.g.\nPaneer Butter Masala .... 13.99\nChicken Biryani - 15.49)`}
                  className={`w-full rounded-xl p-3.5 text-sm border focus:outline-none ${
                    mode === "dark"
                      ? "bg-gray-800 border-gray-700 text-white placeholder-gray-500 focus:border-green-500"
                      : "bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-green-500"
                  }`}
                />
              </div>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className={`px-5 py-2.5 rounded-xl font-semibold text-sm cursor-pointer ${
                    mode === "dark"
                      ? "bg-gray-800 text-gray-300 hover:bg-gray-700"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={extracting || (!menuFile && !rawText.trim())}
                  className="px-6 py-2.5 rounded-xl font-bold text-sm bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white flex items-center gap-2 transition cursor-pointer"
                >
                  {extracting ? (
                    <>
                      <BeatLoader color="#ffffff" size={6} />
                      <span>Extracting Menu...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Extract Menu with AI</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            /* Step 2: Human-in-the-Loop Verification Table */
            <div className="space-y-4">
              {/* Summary Bar */}
              <div
                className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                  mode === "dark"
                    ? "bg-gray-800 border-gray-700"
                    : "bg-green-50 border-green-200"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                  <span className="font-bold flex items-center gap-1.5 text-green-600 dark:text-green-400">
                    <CheckCircle2 className="w-4 h-4" />
                    Extracted {draftItems.length} dish(es)
                  </span>
                  {extractionMeta?.summary?.duplicateCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-600 dark:text-amber-300">
                      {extractionMeta.summary.duplicateCount} possible duplicate(s) unchecked
                    </span>
                  )}
                  {extractionMeta?.cuisineGuess && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs ${
                        mode === "dark" ? "bg-gray-700" : "bg-white"
                      }`}
                    >
                      Cuisine: {extractionMeta.cuisineGuess}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllNonDuplicates}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-green-500/40 text-green-600 dark:text-green-400 hover:bg-green-500/10 cursor-pointer"
                  >
                    Select Non-Duplicates
                  </button>
                  <button
                    type="button"
                    onClick={resetToUpload}
                    className={`text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer ${
                      mode === "dark"
                        ? "bg-gray-700 hover:bg-gray-600"
                        : "bg-white border border-gray-300 hover:bg-gray-100"
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Scan Another
                  </button>
                </div>
              </div>

              {/* Editable Dish Rows */}
              <div className="space-y-3">
                {draftItems.map((item, idx) => (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-xl border transition ${
                      item.selected
                        ? mode === "dark"
                          ? "bg-gray-800 border-green-600/60"
                          : "bg-white border-green-300 shadow-xs"
                        : mode === "dark"
                        ? "bg-gray-800/40 border-gray-700 opacity-70"
                        : "bg-gray-50 border-gray-200 opacity-75"
                    }`}
                  >
                    <div className="flex flex-wrap items-start gap-3">
                      <input
                        type="checkbox"
                        checked={Boolean(item.selected)}
                        onChange={(e) =>
                          updateDraftField(idx, "selected", e.target.checked)
                        }
                        className="mt-2.5 w-4 h-4 accent-green-600 cursor-pointer"
                      />

                      <input
                        type="text"
                        value={item.image}
                        onChange={(e) =>
                          updateDraftField(idx, "image", e.target.value)
                        }
                        className={`w-12 text-center text-xl p-1.5 rounded-lg border ${
                          mode === "dark"
                            ? "bg-gray-900 border-gray-700"
                            : "bg-gray-50 border-gray-300"
                        }`}
                        title="Dish Emoji"
                      />

                      <div className="flex-1 min-w-[200px] space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) =>
                              updateDraftField(idx, "name", e.target.value)
                            }
                            placeholder="Dish Name"
                            className={`sm:col-span-5 px-3 py-1.5 rounded-lg text-sm font-semibold border ${
                              mode === "dark"
                                ? "bg-gray-900 border-gray-700 text-white"
                                : "bg-white border-gray-300 text-gray-900"
                            }`}
                          />

                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.price}
                            onChange={(e) =>
                              updateDraftField(idx, "price", e.target.value)
                            }
                            placeholder="Price"
                            className={`sm:col-span-2 px-3 py-1.5 rounded-lg text-sm font-semibold border ${
                              mode === "dark"
                                ? "bg-gray-900 border-gray-700 text-white"
                                : "bg-white border-gray-300 text-gray-900"
                            }`}
                          />

                          <select
                            value={item.foodType}
                            onChange={(e) =>
                              updateDraftField(idx, "foodType", e.target.value)
                            }
                            className={`sm:col-span-2 px-2 py-1.5 rounded-lg text-xs font-semibold border ${
                              mode === "dark"
                                ? "bg-gray-900 border-gray-700 text-white"
                                : "bg-white border-gray-300 text-gray-900"
                            }`}
                          >
                            <option value="Vegetarian">Vegetarian</option>
                            <option value="Non-Vegetarian">Non-Vegetarian</option>
                          </select>

                          <select
                            value={item.category}
                            onChange={(e) =>
                              updateDraftField(idx, "category", e.target.value)
                            }
                            className={`sm:col-span-3 px-2 py-1.5 rounded-lg text-xs font-semibold border ${
                              mode === "dark"
                                ? "bg-gray-900 border-gray-700 text-white"
                                : "bg-white border-gray-300 text-gray-900"
                            }`}
                          >
                            {CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>

                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) =>
                            updateDraftField(idx, "description", e.target.value)
                          }
                          placeholder="Dish description"
                          className={`w-full px-3 py-1.5 rounded-lg text-xs border ${
                            mode === "dark"
                              ? "bg-gray-900 border-gray-700 text-gray-300"
                              : "bg-gray-50 border-gray-200 text-gray-700"
                          }`}
                        />

                        {(item.isDuplicate || item.notes) && (
                          <div className="flex flex-wrap gap-2 text-[11px]">
                            {item.isDuplicate && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 font-semibold">
                                Possible duplicate of "{item.duplicateOf}"
                              </span>
                            )}
                            {item.notes && (
                              <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-300">
                                {item.notes}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => removeDraftRow(idx)}
                        className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 transition cursor-pointer"
                        title="Remove row"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer for Review Mode */}
        {draftItems.length > 0 && (
          <div
            className={`px-5 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 ${
              mode === "dark"
                ? "bg-gray-800 border-gray-700"
                : "bg-gray-50 border-gray-200"
            }`}
          >
            <span className="text-xs sm:text-sm font-medium">
              {selectedItems.length} of {draftItems.length} dish(es) selected for import
            </span>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className={`px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer ${
                  mode === "dark"
                    ? "bg-gray-700 hover:bg-gray-600"
                    : "bg-gray-200 hover:bg-gray-300"
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || selectedItems.length === 0}
                onClick={handleSaveSelected}
                className="px-5 py-2 rounded-xl text-sm font-bold bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white flex items-center gap-2 transition cursor-pointer"
              >
                {saving ? (
                  <>
                    <BeatLoader color="#ffffff" size={6} />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Save {selectedItems.length} Verified Item(s)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MenuDigitizerModal;
