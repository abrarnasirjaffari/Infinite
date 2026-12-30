import { useId } from "react";

interface LogoOrbProps {
  size?: 20 | 28 | 30 | 32 | 40;
}

const TILE_CONFIG = {
  20: {
    box: "size-[20px] rounded-[5px]",
    shadow:
      "0 0 0 0.75px rgba(15, 23, 42, 0.09), 0 2px 5px -1px rgba(15, 23, 42, 0.14), 0 1px 2px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 1)",
  },
  28: {
    box: "size-[28px] rounded-[7px]",
    shadow:
      "0 0 0 0.75px rgba(15, 23, 42, 0.09), 0 3px 8px -1px rgba(15, 23, 42, 0.14), 0 1px 2px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 1)",
  },
  30: {
    box: "size-[30px] rounded-[7.5px]",
    shadow:
      "0 0 0 0.75px rgba(15, 23, 42, 0.09), 0 3.5px 9px -1px rgba(15, 23, 42, 0.14), 0 1px 2.5px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 1)",
  },
  32: {
    box: "size-[32px] rounded-[8px]",
    shadow:
      "0 0 0 0.75px rgba(15, 23, 42, 0.09), 0 4px 10px -1px rgba(15, 23, 42, 0.14), 0 1px 2.5px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 1)",
  },
  40: {
    box: "size-[40px] rounded-[10px]",
    shadow:
      "0 0 0 0.75px rgba(15, 23, 42, 0.09), 0 5px 14px -2px rgba(15, 23, 42, 0.15), 0 1.5px 3px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 1)",
  },
} as const;

export function LogoOrb({ size = 28 }: LogoOrbProps) {
  const uid = useId().replace(/:/g, "");
  const cfg = TILE_CONFIG[size];

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${cfg.box}`}
      style={{
        background:
          "linear-gradient(180deg, #FFFFFF 0%, #FAFBFD 68%, #EFF1F5 100%)",
        boxShadow: cfg.shadow,
      }}
      aria-hidden="true"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 256 256"
        fill="none"
        shapeRendering="geometricPrecision"
        className="block size-full"
      >
        <defs>
          <linearGradient
            id={`${uid}-main`}
            x1="32"
            y1="84"
            x2="226"
            y2="174"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#1AC6FF" />
            <stop offset="20%" stopColor="#05A2FF" />
            <stop offset="46%" stopColor="#007BFF" />
            <stop offset="72%" stopColor="#005BE6" />
            <stop offset="100%" stopColor="#003EC2" />
          </linearGradient>
          <radialGradient
            id={`${uid}-lglow`}
            cx="72"
            cy="90"
            r="58"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#5CE1FF" stopOpacity="0.72" />
            <stop offset="55%" stopColor="#0EB4FF" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0080FF" stopOpacity="0" />
          </radialGradient>
          <radialGradient
            id={`${uid}-rtop`}
            cx="176"
            cy="88"
            r="52"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#189BFF" stopOpacity="0.62" />
            <stop offset="60%" stopColor="#0068EA" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#0044C8" stopOpacity="0" />
          </radialGradient>
          <radialGradient
            id={`${uid}-rdeep`}
            cx="216"
            cy="144"
            r="54"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#002DA0" stopOpacity="0.52" />
            <stop offset="65%" stopColor="#003BB8" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#004CD6" stopOpacity="0" />
          </radialGradient>
          <linearGradient
            id={`${uid}-shadow`}
            x1="103"
            y1="158"
            x2="153"
            y2="98"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#00195E" stopOpacity="0" />
            <stop offset="28%" stopColor="#00195E" stopOpacity="0.26" />
            <stop offset="50%" stopColor="#001247" stopOpacity="0.54" />
            <stop offset="72%" stopColor="#00195E" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#00195E" stopOpacity="0" />
          </linearGradient>
          <linearGradient
            id={`${uid}-sheen`}
            x1="80"
            y1="86"
            x2="174"
            y2="170"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#7EE8FF" stopOpacity="0" />
            <stop offset="35%" stopColor="#5CD6FF" stopOpacity="0.22" />
            <stop offset="65%" stopColor="#1EA8FF" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#005CE0" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M 128 128 C 146 101, 159 85, 179 85 C 202 85, 217 103, 217 128 C 217 153, 202 171, 179 171 C 159 171, 146 155, 128 128 C 110 101, 97 85, 77 85 C 54 85, 39 103, 39 128 C 39 153, 54 171, 77 171 C 97 171, 110 155, 128 128 Z"
          stroke={`url(#${uid}-main)`}
          strokeWidth="29"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 103 158 C 112 149, 120 139, 128 128 C 136 117, 144 107, 153 98"
          stroke={`url(#${uid}-shadow)`}
          strokeWidth="29"
          strokeLinecap="butt"
        />
        <path
          d="M 77 85 C 97 85, 110 101, 128 128 C 146 155, 159 171, 179 171"
          stroke={`url(#${uid}-main)`}
          strokeWidth="29"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 128 128 C 110 101, 97 85, 77 85 C 54 85, 39 103, 39 128 C 39 144, 46 157, 58 164"
          stroke={`url(#${uid}-lglow)`}
          strokeWidth="29"
          strokeLinecap="round"
        />
        <path
          d="M 142 108 C 154 92, 165 85, 179 85 C 202 85, 217 103, 217 128"
          stroke={`url(#${uid}-rtop)`}
          strokeWidth="29"
          strokeLinecap="round"
        />
        <path
          d="M 213 110 C 216 115, 217 121, 217 128 C 217 153, 202 171, 179 171 C 166 171, 156 165, 146 153"
          stroke={`url(#${uid}-rdeep)`}
          strokeWidth="29"
          strokeLinecap="round"
        />
        <path
          d="M 80 86 C 98 87, 111 102, 128 128 C 144 152, 156 167, 174 170"
          stroke={`url(#${uid}-sheen)`}
          strokeWidth="14"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
