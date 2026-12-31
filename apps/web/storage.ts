function preferences(area: "localStorage" | "sessionStorage") {
  const fallback = new Map<string, string | null>();
  function write(key: string, value: string | null) {
    try {
      if (value === null) window[area].removeItem(key);
      else window[area].setItem(key, value);
      fallback.delete(key);
      return true;
    } catch {
      fallback.set(key, value);
      return false;
    }
  }
  return {
    getItem(key: string) {
      if (fallback.has(key)) return fallback.get(key) ?? null;
      try {
        return window[area].getItem(key);
      } catch {
        return null;
      }
    },
    setItem: write,
    removeItem: (key: string) => write(key, null),
  };
}
export const local = preferences("localStorage");
export const tabStore = preferences("sessionStorage");
export function rememberProject(id: string) {
  tabStore.setItem("project", id);
  local.setItem("project", id);
}
