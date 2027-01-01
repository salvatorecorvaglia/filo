// Display hint only. Never persist the raw user agent or rely on it for identity.
export function sessionDevice(agent = ""): string | null {
  const browser = [
    [/Edg(?:A|iOS|e)?\//, "Edge"],
    [/OPR\//, "Opera"],
    [/(?:Firefox|FxiOS)\//, "Firefox"],
    [/(?:Chrome|CriOS)\//, "Chrome"],
    [/Version\/.*Safari\//, "Safari"],
  ] as const;
  const platforms = [
    [/Android/, "Android"],
    [/iPhone|iPad|iPod/, "iOS"],
    [/Windows/, "Windows"],
    [/CrOS/, "ChromeOS"],
    [/Macintosh/, "macOS"],
    [/Linux/, "Linux"],
  ] as const;
  return (
    [
      browser.find(([pattern]) => pattern.test(agent))?.[1],
      platforms.find(([pattern]) => pattern.test(agent))?.[1],
    ]
      .filter(Boolean)
      .join(" · ") || null
  );
}
