export function RahimLogo({ size = 36, showWordmark = true }: { size?: number; showWordmark?: boolean }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="48" height="48" rx="14" fill="#07142E" />
        <path
          d="M14 34V14H24.5C28.9 14 32 16.7 32 20.6C32 23.8 29.8 26.2 26.5 26.9L33 34H26.4L20.8 27.4H19.2V34H14ZM19.2 22.8H24C25.8 22.8 26.9 21.9 26.9 20.6C26.9 19.3 25.8 18.4 24 18.4H19.2V22.8Z"
          fill="white"
        />
        <path d="M31 12L37 18L31 24" stroke="#0057FF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="35.5" cy="31.5" r="3.5" fill="#0057FF" />
      </svg>
      {showWordmark && (
        <span className="font-display text-lg font-extrabold tracking-tight text-[#07142E] dark:text-white whitespace-nowrap shrink-0">
          RAHIM <span className="text-[#0057FF] dark:text-[#3B82F6]">MONEY</span>
        </span>
      )}
    </div>
  );
}
