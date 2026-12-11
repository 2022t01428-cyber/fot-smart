import React, { useState } from 'react';
import { Utensils } from 'lucide-react';

export function FoodImage({
  src,
  alt,
  className = '',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F4F1EA] to-[#E6E0D3] dark:from-[#1B2633] dark:to-[#131B24] text-[#166534] dark:text-[#4ADE80] p-4 text-center ${className}`}
      >
        <Utensils className="w-7 h-7 opacity-70 mb-1.5" />
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300 line-clamp-2 max-w-[140px]">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
