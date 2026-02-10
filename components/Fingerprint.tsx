import React, { useState, useEffect } from 'react';
import { FINGERPRINT_URLS } from '../constants';

interface FingerprintProps {
  id?: number;
  className?: string;
  onZoom?: (url: string) => void;
}

export const Fingerprint: React.FC<FingerprintProps> = ({ id = 1, className = "w-full h-full", onZoom }) => {
  const [error, setError] = useState(false);
  
  // Ensure ID is within 1-8 range
  const safeId = Math.max(1, Math.min(8, id || 1));
  const imageUrl = FINGERPRINT_URLS[safeId - 1];

  // Reset error state when ID changes
  useEffect(() => {
    setError(false);
  }, [safeId]);

  if (error) {
      return (
          <div className={`${className} bg-gray-200 border-2 border-dashed border-red-300 flex flex-col items-center justify-center p-2 overflow-hidden`}>
              <div className="text-center w-full">
                  <span className="text-2xl">⚠️</span>
                  <p className="text-[10px] font-bold text-gray-600 mt-1">Ошибка загрузки</p>
                  <a 
                    href={imageUrl} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="text-[8px] bg-white px-1 py-0.5 rounded mt-1 block truncate text-blue-500 hover:underline"
                    title={imageUrl}
                  >
                      Ссылка
                  </a>
              </div>
          </div>
      );
  }

  return (
    <img 
      src={imageUrl}
      alt={`Fingerprint ${safeId}`}
      className={`${className} object-contain mix-blend-multiply ${onZoom ? 'cursor-zoom-in hover:opacity-90' : ''}`}
      onClick={onZoom ? (e) => { e.stopPropagation(); onZoom(imageUrl); } : undefined}
      onError={(e) => {
        console.error(`Fingerprint load error for ID ${safeId}: ${imageUrl}`);
        setError(true);
      }}
    />
  );
};