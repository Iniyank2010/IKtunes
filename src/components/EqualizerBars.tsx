import React from 'react';

interface EqualizerBarsProps {
  isPlaying: boolean;
  className?: string;
  barClassName?: string;
}

export const EqualizerBars: React.FC<EqualizerBarsProps> = ({
  isPlaying,
  className = 'h-3.5 w-3.5',
  barClassName = 'bg-violet-300',
}) => {
  return (
    <span
      className={`inline-flex items-end justify-center gap-[2px] ${className}`}
      aria-hidden="true"
    >
      <span
        className={`w-[2.5px] h-full rounded-full ${barClassName} ${isPlaying ? 'ik-eq-bar' : 'opacity-65'}`}
        style={{
          animationDelay: '0ms',
          animationDuration: '760ms',
          transform: isPlaying ? undefined : 'scaleY(0.35)',
        }}
      />
      <span
        className={`w-[2.5px] h-full rounded-full ${barClassName} ${isPlaying ? 'ik-eq-bar' : 'opacity-65'}`}
        style={{
          animationDelay: '180ms',
          animationDuration: '620ms',
          transform: isPlaying ? undefined : 'scaleY(0.75)',
        }}
      />
      <span
        className={`w-[2.5px] h-full rounded-full ${barClassName} ${isPlaying ? 'ik-eq-bar' : 'opacity-65'}`}
        style={{
          animationDelay: '340ms',
          animationDuration: '840ms',
          transform: isPlaying ? undefined : 'scaleY(0.5)',
        }}
      />
    </span>
  );
};
