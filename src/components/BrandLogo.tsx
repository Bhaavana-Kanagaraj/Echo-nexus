interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  showTagline?: boolean;
  variant?: 'auto' | 'light';
}

export function BrandLogo({
  size = 'md',
  showText = true,
  showTagline = false,
  variant = 'auto',
}: BrandLogoProps) {
  const boxClass =
    size === 'sm' ? 'w-8 h-8 rounded-lg' : size === 'lg' ? 'w-11 h-11 rounded-xl' : 'w-9 h-9 rounded-lg';
  const svgClass = size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';
  const titleClass =
    size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base';

  const titleColor =
    variant === 'light' ? 'text-white' : 'text-slate-900 dark:text-white';
  const taglineColor =
    variant === 'light' ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400';

  return (
    <div className="inline-flex items-center gap-2.5 min-w-0">
      <div
        className={`${boxClass} bg-gradient-to-br from-[#7C3AED] to-[#6D28D9] flex items-center justify-center shrink-0 shadow-sm shadow-[#7C3AED]/30`}
      >
        <svg viewBox="0 0 32 32" fill="none" className={svgClass} aria-hidden="true">
          <path
            d="M8 11L16 6.5L24 11V21L16 25.5L8 21V11Z"
            stroke="white"
            strokeOpacity="0.4"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M8 11L16 16M24 11L16 16M16 16V25.5M8 21L16 16M24 21L16 16"
            stroke="white"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="16" cy="6.5" r="2.2" fill="white" />
          <circle cx="8" cy="11" r="2" fill="#E0E7FF" />
          <circle cx="24" cy="11" r="2" fill="#E0E7FF" />
          <circle cx="8" cy="21" r="2" fill="#E0E7FF" />
          <circle cx="24" cy="21" r="2" fill="#E0E7FF" />
          <circle cx="16" cy="25.5" r="2.2" fill="white" />
          <circle cx="16" cy="16" r="2.8" fill="white" />
        </svg>
      </div>
      {showText && (
        <div className="min-w-0">
          <div className={`${titleClass} font-bold tracking-tight ${titleColor} leading-tight`}>
            ECHO NEXUS
          </div>
          {showTagline && (
            <div className={`text-[11px] font-medium ${taglineColor} truncate`}>
              Never solve the same problem twice.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
