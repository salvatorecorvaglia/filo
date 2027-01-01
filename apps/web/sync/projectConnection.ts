export type Connection = "connecting" | "disconnected" | "live";

export function subscribeToProject(
  path: string,
  refresh: () => Promise<boolean>,
  connect: (state: Connection) => void,
  invalidate: (reconnected: boolean) => void,
) {
  let stopped = false;
  let failures = 0;
  let retry = 0,
    pending = 0,
    stable = 0,
    deadline = 0;
  let socket: WebSocket | undefined;
  function disconnect() {
    if (stopped || retry) return;
    invalidate(false);
    connect("disconnected");
    clearTimeout(stable);
    clearTimeout(deadline);
    clearTimeout(pending);
    pending = 0;
    const delay = Math.min(30000, 1000 * 2 ** Math.min(failures++, 5));
    retry = window.setTimeout(
      () => {
        retry = 0;
        if (!navigator.onLine) return;
        start();
      },
      delay * (0.5 + Math.random() * 0.5),
    );
  }
  function start() {
    if (stopped || socket) return;
    if (!navigator.onLine) {
      connect("disconnected");
      return;
    }
    const url = new URL(`/api/v1/${path}/live`, location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const client = new WebSocket(url);
    socket = client;
    deadline = window.setTimeout(() => client.close(), 15000);
    client.onopen = () => {
      clearTimeout(deadline);
      if (failures) {
        invalidate(true);
      }
      connect("live");
      stable = window.setTimeout(() => {
        failures = 0;
      }, 10000);
    };
    // Older servers send "refresh" as their handshake. A late handshake
    // after HTTP fallback must reconcile any changes before subscription.
    let subscribed = false;
    client.onmessage = (event) => {
      if (event?.data === "catalog") {
        window.dispatchEvent(new Event("filo-catalog"));
        return;
      }
      if (event?.data === "ready" && subscribed) return;
      subscribed = true;
      if (initial) {
        clearTimeout(initial);
        initial = 0;
        void refresh();
        return;
      }
      if (!pending)
        pending = window.setTimeout(() => {
          pending = 0;
          void refresh();
        }, 100);
    };
    client.onclose = (event) => {
      socket = undefined;
      if (failures || event?.code === 4001) void refresh();
      disconnect();
    };
  }
  function offline() {
    socket?.close();
    disconnect();
  }
  function online() {
    clearTimeout(retry);
    retry = 0;
    start();
  }
  // Subscribe before reading so the server handshake doubles as the first
  // refresh. Fall back to HTTP when the socket is slow or unavailable.
  let initial = window.setTimeout(() => {
    initial = 0;
    void refresh();
  }, 150);
  start();
  window.addEventListener("focus", refresh);
  window.addEventListener("online", online);
  window.addEventListener("offline", offline);
  return () => {
    stopped = true;
    for (const timer of [initial, retry, pending, stable, deadline])
      clearTimeout(timer);
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = null;
      socket.close();
    }
    window.removeEventListener("focus", refresh);
    window.removeEventListener("online", online);
    window.removeEventListener("offline", offline);
  };
}
