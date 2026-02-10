import React, { useState, useEffect } from 'react';

interface SecureImageProps {
  src: string;
  alt: string;
  className?: string;
  seed?: string; // For fallback generation
}

export const SecureImage: React.FC<SecureImageProps> = ({ src, alt, className, seed }) => {
  const [imgSrc, setImgSrc] = useState(src);
  const [isError, setIsError] = useState(false);
  const [usingSecondary, setUsingSecondary] = useState(false);

  useEffect(() => {
    setImgSrc(src);
    setIsError(false);
    setUsingSecondary(false);
  }, [src]);

  const handleError = () => {
    // Если мы еще не пробовали запасную модель, пробуем переключиться на zimage
    if (!usingSecondary) {
      try {
        const urlObj = new URL(imgSrc);
        // Переключаем модель на zimage
        urlObj.searchParams.set('model', 'zimage');
        
        console.log(`[SecureImage] Primary model failed. Retrying with zimage: ${urlObj.toString()}`);
        setImgSrc(urlObj.toString());
        setUsingSecondary(true);
      } catch (e) {
        console.error("Error constructing fallback URL:", e);
        setIsError(true);
      }
    } else {
      // Если и вторая модель не сработала
      console.warn("[SecureImage] All models failed. Showing placeholder.");
      setIsError(true);
    }
  };

  if (isError) {
    return (
      <div className={`${className} bg-zinc-800 flex flex-col items-center justify-center border border-gray-700 p-4 text-center overflow-hidden`}>
         <div className="text-4xl mb-2 opacity-30 grayscale">🕵️</div>
         <div className="text-[10px] text-gray-500 font-mono uppercase">Изображение засекречено</div>
      </div>
    );
  }

  return (
    <img 
        src={imgSrc} 
        alt={alt} 
        className={className}
        onError={handleError}
        loading="lazy"
    />
  );
};