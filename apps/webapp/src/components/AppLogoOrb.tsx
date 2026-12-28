interface AppLogoOrbProps {
  size?: 34 | 36 | 38 | 52;
}

const ORB_SIZES = {
  34: {
    box: "size-[34px]",
    inner: "left-[8px] top-[8px] size-[19px]",
    src: "/assets/0732e5d88e5aefc8.svg",
  },
  36: {
    box: "size-[36px]",
    inner: "left-[8px] top-[8px] size-[20px]",
    src: "/assets/f9a6dd0cc9ed6886.svg",
  },
  38: {
    box: "size-[38px]",
    inner: "left-[9px] top-[9px] size-[21px]",
    src: "/assets/e4ca321eb53d8bc9.svg",
  },
  52: {
    box: "size-[52px]",
    inner: "left-[12px] top-[12px] size-[29px]",
    src: "/assets/a3103e87f011b855.svg",
  },
} as const;

export function AppLogoOrb({ size = 36 }: AppLogoOrbProps) {
  const cfg = ORB_SIZES[size];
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
        <img alt="" src={cfg.src} className="block size-full max-w-none" />
      </div>
    </div>
  );
}
