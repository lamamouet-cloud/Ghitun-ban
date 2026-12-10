export function OrangeMoneyLogo({ size = 40 }: { size?: number }) {
  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Logo Orange Money"
        className="rounded-xl shrink-0"
      >
        <rect width="48" height="48" rx="12" fill="#FF7900" />
        {/* Iconic opposing transfer arrows */}
        <path
          d="M14 19H31L26.5 14.5"
          stroke="#FFFFFF"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M34 29H17L21.5 33.5"
          stroke="#111827"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="11" y="39" width="26" height="3" rx="1.5" fill="#FFFFFF" fillOpacity="0.9" />
      </svg>
      <div className="leading-tight">
        <p className="font-display text-sm font-extrabold tracking-tight text-[#07142E] dark:text-white">
          Orange <span className="text-[#FF7900]">Money</span>
        </p>
        <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">Côte d’Ivoire</p>
      </div>
    </div>
  );
}

export function WaveLogo({ size = 40 }: { size?: number }) {
  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Logo Wave"
        className="rounded-xl shrink-0"
      >
        <rect width="48" height="48" rx="12" fill="#1DC4FF" />
        {/* Stylized Wave droplet/penguin emblem */}
        <ellipse cx="24" cy="25.5" rx="10.5" ry="12" fill="#07142E" />
        <ellipse cx="24" cy="27.5" rx="6.8" ry="8.2" fill="#FFFFFF" />
        <circle cx="20.8" cy="20.5" r="1.4" fill="#FFFFFF" />
        <circle cx="27.2" cy="20.5" r="1.4" fill="#FFFFFF" />
        <path d="M22.2 22.8H25.8L24 25.2L22.2 22.8Z" fill="#FF9F1C" />
        <path
          d="M10 38C14.5 35.5 19 35.5 24 38C29 40.5 33.5 40.5 38 38"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
      <div className="leading-tight">
        <p className="font-display text-sm font-extrabold tracking-tight text-[#07142E] dark:text-white">
          Wave <span className="text-[#0EA5E9]">CI</span>
        </p>
        <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">Mobile Money</p>
      </div>
    </div>
  );
}
