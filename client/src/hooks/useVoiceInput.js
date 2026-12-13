import { useState, useRef, useEffect, useCallback } from "react";

/**
 * Browser-native Voice Input (Web Speech API) & optional Speech Synthesis hook.
 * Gracefully degrades when SpeechRecognition is unsupported.
 */
const useVoiceInput = ({ onFinalTranscript } = {}) => {
  const SpeechRecognitionAPI =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  const isSupported = Boolean(SpeechRecognitionAPI);
  const canSpeak =
    typeof window !== "undefined" && "speechSynthesis" in window;

  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceError, setVoiceError] = useState(null);

  const recognitionRef = useRef(null);
  const onFinalRef = useRef(onFinalTranscript);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors when already inactive
      }
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    if (!SpeechRecognitionAPI) {
      setVoiceError("Voice recognition is not supported in this browser.");
      return;
    }

    setVoiceError(null);
    setInterimTranscript("");

    try {
      const recognition = new SpeechRecognitionAPI();
      recognition.lang = "en-US";
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      let latestFinal = "";

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const segment = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            latestFinal += (latestFinal ? " " : "") + segment.trim();
          } else {
            interim += segment;
          }
        }
        setInterimTranscript(latestFinal || interim);
      };

      recognition.onerror = (event) => {
        const msg =
          event.error === "not-allowed"
            ? "Microphone permission was denied."
            : event.error === "no-speech"
            ? "No speech detected. Please try again."
            : `Voice input error: ${event.error}`;
        setVoiceError(msg);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript("");
        if (latestFinal.trim() && onFinalRef.current) {
          onFinalRef.current(latestFinal.trim());
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      setVoiceError(err.message || "Unable to start voice recognition.");
      setIsListening(false);
    }
  }, [SpeechRecognitionAPI]);

  const speak = useCallback(
    (text) => {
      if (!canSpeak || !text) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.05;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
      } catch {
        // ignore speech synthesis failures
      }
    },
    [canSpeak]
  );

  const stopSpeaking = useCallback(() => {
    if (!canSpeak) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }, [canSpeak]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return {
    isSupported,
    canSpeak,
    isListening,
    interimTranscript,
    voiceError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
};

export default useVoiceInput;
