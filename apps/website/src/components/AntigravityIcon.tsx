export function AntigravityIcon() {
  const maskUrl = 'url("/assets/9016dd378d45b4ff.svg")';
  const maskStyle = {
    maskImage: maskUrl,
    WebkitMaskImage: maskUrl,
    maskRepeat: "no-repeat",
    WebkitMaskRepeat: "no-repeat",
    maskSize: "22.126px 20.382px",
    WebkitMaskSize: "22.126px 20.382px",
  } as const;

  const layers: Array<{
    pos: string;
    inner: string;
    maskPos: string;
    src: string;
  }> = [
    {
      pos: "inset-[-8.52%_42.47%_70.77%_14.58%]",
      inner: "inset-[-45.03%_-40.21%]",
      maskPos: "1.619px 10.595px",
      src: "/assets/b5edbddab83dabf4.svg",
    },
    {
      pos: "inset-[7.03%_-6.27%_40.68%_53.27%]",
      inner: "inset-[-167.86%_-165.73%]",
      maskPos: "-12.31px 4.997px",
      src: "/assets/19554bc9afa6daf5.svg",
    },
    {
      pos: "inset-[8.15%_50.09%_32.17%_-18.99%]",
      inner: "inset-[-120.28%_-105.74%]",
      maskPos: "13.703px 4.596px",
      src: "/assets/ef316b83447c06e0.svg",
    },
    {
      pos: "inset-[5.9%_49.9%_28.12%_-15.95%]",
      inner: "inset-[-104.16%_-104.08%]",
      maskPos: "12.61px 5.406px",
      src: "/assets/baf9e127c58a2069.svg",
    },
    {
      pos: "inset-[59%_10.63%_-9.86%_39.68%]",
      inner: "inset-[-138.31%_-141.36%]",
      maskPos: "-7.419px -13.709px",
      src: "/assets/f771a65251537760.svg",
    },
    {
      pos: "inset-[-25.12%_16.73%_58.77%_15.56%]",
      inner: "inset-[-89.28%_-87.81%]",
      maskPos: "1.267px 16.573px",
      src: "/assets/3c792218f0a8f07d.svg",
    },
    {
      pos: "inset-[35.26%_14.11%_-18.23%_6.53%]",
      inner: "inset-[-72.65%_-75.96%]",
      maskPos: "4.516px -5.164px",
      src: "/assets/3b52756d6f0fb0c3.svg",
    },
    {
      pos: "inset-[36.02%_5.99%_34.74%_62.11%]",
      inner: "inset-[-184.5%_-169.09%]",
      maskPos: "-15.492px -5.438px",
      src: "/assets/007878134461ee0f.svg",
    },
    {
      pos: "inset-[-10.13%_-15.19%_40.17%_38.65%]",
      inner: "inset-[-50.51%_-47.71%]",
      maskPos: "-7.044px 11.175px",
      src: "/assets/b19d77619e6062e4.svg",
    },
    {
      pos: "inset-[9.12%_57.86%_50.91%_10.06%]",
      inner: "inset-[-132.52%_-161.62%]",
      maskPos: "3.246px 4.245px",
      src: "/assets/223536235ed5dcb0.svg",
    },
  ];

  return (
    <div className="relative size-[36px] shrink-0 overflow-hidden">
      <div className="absolute inset-[2.21%]">
        <img
          alt=""
          src="/assets/e3c7977fdb244dbd.svg"
          className="block size-full max-w-none"
        />
      </div>
      <div className="absolute inset-[20.92%_19.46%_22.47%_19.08%]">
        <img
          alt=""
          src="/assets/b7e79d653f89fd0e.svg"
          className="block size-full max-w-none"
        />
      </div>
      {layers.map((layer, idx) => (
        <div
          key={idx}
          className={`absolute ${layer.pos}`}
          style={{
            ...maskStyle,
            maskPosition: layer.maskPos,
            WebkitMaskPosition: layer.maskPos,
          }}
        >
          <div className={`absolute ${layer.inner}`}>
            <img
              alt=""
              src={layer.src}
              className="block size-full max-w-none"
            />
          </div>
        </div>
      ))}
    </div>
  );
}
