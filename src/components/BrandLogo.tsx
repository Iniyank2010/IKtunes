import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false }) => {
  return (
    <div className="flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <div className="relative h-8 w-8 rounded-xl overflow-hidden shadow-[0_6px_22px_rgba(34,211,238,0.28),0_4px_18px_rgba(37,99,235,0.45)] shrink-0 transition-transform duration-200 hover:scale-105 bg-[#040812]">
        <img
          src="/icons/icon-512.png"
          alt=""
          width={32}
          height={32}
          decoding="async"
          className="h-full w-full object-cover"
        />
      </div>
      {!compact && (
        <span className="font-display text-[20px] font-bold tracking-tight text-white">
          IK<span className="text-sky-300 font-medium">tunes</span>
        </span>
      )}
    </div>
  );
};
