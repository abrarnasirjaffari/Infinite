interface LogoOrbProps {
  size?: 20 | 28 | 30;
}

const ORB_CONFIG = {
  20: {
    box: "size-[20px]",
    inner: "left-[4px] top-[4px] size-[12px]",
    src: "/assets/7eb992446277ade0.svg",
  },
  28: {
    box: "size-[28px]",
    inner: "left-[6px] top-[6px] size-[16px]",
    src: "/assets/d1f2c13ca3c13c1e.svg",
  },
  30: {
    box: "size-[30px]",
    inner: "left-[7px] top-[7px] size-[17px]",
    src: "/assets/9967608757b30573.svg",
  },
} as const;

export function LogoOrb({ size = 28 }: LogoOrbProps) {
  const cfg = ORB_CONFIG[size];
  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full ${cfg.box}`}
      style={{
        background:
          "radial-gradient(circle at 37.5% 43.75%, #60a5fa 0%, #3085e7 27.5%, #0064d4 55%, #1d4ed8 100%)",
      }}
      aria-hidden="true"
    >
      <div className={`absolute ${cfg.inner}`}>
        <img alt="" className="block size-full max-w-none" src={cfg.src} />
      </div>
    </div>
  );
}
