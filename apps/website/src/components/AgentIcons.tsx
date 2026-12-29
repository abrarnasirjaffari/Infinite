import { AntigravityIcon } from "./AntigravityIcon";
import { LogoOrb } from "./LogoOrb";

export type AgentBrandId =
  | "infinite"
  | "claude"
  | "opencode"
  | "openclaw"
  | "hermes"
  | "codex"
  | "antigravity"
  | "cursor"
  | "vscode";

export function AgentBrandTile({
  id,
  dark = false,
}: {
  id: AgentBrandId;
  dark?: boolean;
}) {
  if (id === "infinite") {
    return (
      <div className="flex size-[34px] shrink-0 items-center justify-center">
        <LogoOrb size={30} />
      </div>
    );
  }

  if (id === "opencode") {
    return (
      <div className="flex size-[34px] shrink-0 items-center justify-center overflow-hidden rounded-[9px] bg-[#131010]">
        <img
          src="/assets/167f74be9d8fe53a.svg"
          alt="OpenCode"
          width={34}
          height={34}
          className="size-[34px] shrink-0"
        />
      </div>
    );
  }

  const baseCls = dark
    ? "border-[#34332e] bg-[#23221f]"
    : "border-[#e5e2d9] bg-[#f7f6f2]";

  return (
    <div
      className={`flex size-[34px] shrink-0 items-center justify-center overflow-hidden rounded-[9px] border ${baseCls}`}
    >
      {id === "claude" && (
        <img
          src="/assets/42f9607ebbcefd60.svg"
          alt="Claude Code"
          width={22}
          height={22}
          className="size-[22px]"
        />
      )}
      {id === "codex" && (
        <img
          src="/assets/4af9df745be732b3.svg"
          alt="Codex"
          width={22}
          height={22}
          className="size-[22px]"
        />
      )}
      {id === "antigravity" && (
        <div className="scale-[0.68]">
          <AntigravityIcon />
        </div>
      )}
      {id === "hermes" && (
        <img
          src="/assets/hermesagent.svg"
          alt="Hermes Agent"
          width={23}
          height={23}
          className="size-[23px]"
        />
      )}
      {id === "openclaw" && (
        <svg
          width="24"
          height="24"
          viewBox="0 0 120 120"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="ocGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ff4d4d" />
              <stop offset="100%" stopColor="#991b1b" />
            </linearGradient>
          </defs>
          <path
            d="M60 10 C30 10 15 35 15 55 C15 75 30 95 45 100 L45 110 L55 110 L55 100 C55 100 60 102 65 100 L65 110 L75 110 L75 100 C90 95 105 75 105 55 C105 35 90 10 60 10Z"
            fill="url(#ocGrad)"
          />
          <path
            d="M20 45 C5 40 0 50 5 60 C10 70 20 65 25 55 C28 48 25 45 20 45Z"
            fill="url(#ocGrad)"
          />
          <path
            d="M100 45 C115 40 120 50 115 60 C110 70 100 65 95 55 C92 48 95 45 100 45Z"
            fill="url(#ocGrad)"
          />
          <path
            d="M45 15 Q35 5 30 8"
            stroke="#ff4d4d"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M75 15 Q85 5 90 8"
            stroke="#ff4d4d"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="45" cy="35" r="6" fill="#181A1F" />
          <circle cx="75" cy="35" r="6" fill="#181A1F" />
          <circle cx="46" cy="34" r="2.5" fill="#DDE2E9" />
          <circle cx="76" cy="34" r="2.5" fill="#DDE2E9" />
        </svg>
      )}
      {id === "cursor" && (
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            fill="#1C1B18"
            fillRule="evenodd"
            clipRule="evenodd"
            d="M22.106 5.68L12.5.135a.998.998 0 00-.998 0L1.893 5.68a.84.84 0 00-.419.726v11.186c0 .3.16.577.42.727l9.607 5.547a.999.999 0 00.998 0l9.608-5.547a.84.84 0 00.42-.727V6.407a.84.84 0 00-.42-.726zm-.603 1.176L12.228 22.92c-.063.108-.228.064-.228-.061V12.34a.59.59 0 00-.295-.51l-9.11-5.26c-.107-.062-.063-.228.062-.228h18.55c.264 0 .428.286.296.514z"
          />
        </svg>
      )}
      {id === "vscode" && (
        <svg
          width="21"
          height="21"
          viewBox="0 0 128 128"
          fill="none"
          aria-hidden="true"
        >
          <path
            fill="#0065A9"
            d="M123.471 13.82 97.097 1.12A7.973 7.973 0 0 0 88 2.668L1.662 81.387a5.333 5.333 0 0 0 .006 7.887l7.052 6.411a5.333 5.333 0 0 0 6.811.303l103.971-78.875c3.488-2.646 8.498-.158 8.498 4.22v-.306a8.001 8.001 0 0 0-4.529-7.208Z"
          />
          <path
            fill="#007ACC"
            d="m123.471 114.181-26.374 12.698A7.973 7.973 0 0 1 88 125.333L1.662 46.613a5.333 5.333 0 0 1 .006-7.887l7.052-6.411a5.333 5.333 0 0 1 6.811-.303l103.971 78.874c3.488 2.647 8.498.159 8.498-4.219v.306a8.001 8.001 0 0 1-4.529 7.208Z"
          />
          <path
            fill="#1F9CF0"
            d="M97.098 126.882A7.977 7.977 0 0 1 88 125.333c2.952 2.952 8 .861 8-3.314V5.98c0-4.175-5.048-6.266-8-3.313a7.977 7.977 0 0 1 9.098-1.549L123.467 13.8A8 8 0 0 1 128 21.01v85.982a8 8 0 0 1-4.533 7.21l-26.369 12.681Z"
          />
        </svg>
      )}
    </div>
  );
}
