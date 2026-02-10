import React, { useState, useEffect } from 'react';

interface VoiceInputProps {
  onTranscript: (text: string) => void;
  disabled?: boolean;
}

export const VoiceInput: React.FC<VoiceInputProps> = ({ onTranscript, disabled }) => {
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(true);

  useEffect(() => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      setIsSupported(false);
    }
  }, []);

  const toggleListening = () => {
    if (isListening) {
      // Typically we rely on the browser to stop, but we can't easily force stop without a ref to the instance.
      // For simplicity in this functional component without complex ref management for the instance:
      // We will let it stop automatically on silence or valid result.
      return; 
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.lang = 'ru-RU';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = (event: any) => {
        console.error("Speech recognition error", event.error);
        setIsListening(false);
    };

    recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (transcript) {
            onTranscript(transcript);
        }
    };

    try {
        recognition.start();
    } catch (e) {
        console.error("Failed to start recognition", e);
        setIsListening(false);
    }
  };

  if (!isSupported) return null;

  return (
    <button
      onClick={toggleListening}
      disabled={disabled || isListening}
      className={`p-3 rounded-full transition-all flex items-center justify-center ${
        isListening 
          ? 'bg-red-600 hover:bg-red-700 animate-pulse shadow-[0_0_15px_rgba(220,38,38,0.5)]' 
          : 'bg-zinc-700 hover:bg-zinc-600 border border-gray-600'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      title={isListening ? "Слушаю..." : "Нажать для голосового ввода"}
    >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-white" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 10 0 2h8a1 1 0 10 0-2h-5v-2.07z" clipRule="evenodd" />
        </svg>
    </button>
  );
};