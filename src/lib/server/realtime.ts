type Listener = (payload: { event: string; data: unknown }) => void;

const globalForRealtime = globalThis as unknown as {
  __pulseRealtimeChannels?: Map<string, Set<Listener>>;
};

function getTopicMap(): Map<string, Set<Listener>> {
  if (!globalForRealtime.__pulseRealtimeChannels) {
    globalForRealtime.__pulseRealtimeChannels = new Map();
  }
  return globalForRealtime.__pulseRealtimeChannels;
}

export function subscribeTopic(topic: string, listener: Listener): () => void {
  const map = getTopicMap();
  let set = map.get(topic);
  if (!set) {
    set = new Set();
    map.set(topic, set);
  }
  set.add(listener);
  return () => {
    const cur = map.get(topic);
    if (!cur) return;
    cur.delete(listener);
    if (cur.size === 0) map.delete(topic);
  };
}

export function publishTopic(
  topic: string,
  event: string,
  data: unknown
): void {
  const set = getTopicMap().get(topic);
  if (!set || set.size === 0) return;
  for (const listener of set) {
    try {
      listener({ event, data });
    } catch {
      // noop
    }
  }
}

export function isValidImageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 1_800_000) return false;
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(
      trimmed
    )
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
