import { afterEach, describe, expect, it, vi } from "vitest";

// Cliente falso com a mesma regra do realtime-js: channel() devolve o canal
// existente do tópico, e .on() depois de subscribe() lança erro.
const fake = vi.hoisted(() => {
  const open = new Map<string, FakeChannel>();
  const filters: string[] = [];
  class FakeChannel {
    subscribed = false;
    constructor(readonly topic: string) {}
    on(_type: string, config: { filter: string }) {
      if (this.subscribed) {
        throw new Error("cannot add callbacks after subscribe()");
      }
      filters.push(config.filter);
      return this;
    }
    subscribe() {
      this.subscribed = true;
      return this;
    }
  }
  const client = {
    channel(topic: string) {
      const channel = open.get(topic) ?? new FakeChannel(topic);
      open.set(topic, channel);
      return channel;
    },
    async removeChannel(channel: FakeChannel) {
      await Promise.resolve();
      open.delete(channel.topic);
      return "ok";
    },
    from: () => ({
      select: () => ({ in: async () => ({ data: [], error: null }) }),
    }),
  };
  return { client, filters };
});

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => fake.client,
}));
vi.mock("react", () => ({
  useCallback: (callback: unknown) => callback,
  useSyncExternalStore: (subscribe: (listener: () => void) => unknown) => {
    subscribe(() => undefined);
    return null;
  },
}));

import {
  setPresenceViewer,
  usePresence,
} from "@/modules/profiles/presence-store";

describe("presence-store", () => {
  afterEach(() => vi.useRealTimers());

  it("recria o canal privado quando a lista de usuários observados cresce", async () => {
    vi.useFakeTimers();
    setPresenceViewer("viewer");
    usePresence("alice");
    await vi.advanceTimersByTimeAsync(600);
    usePresence("bruno");
    await vi.advanceTimersByTimeAsync(600);

    expect(fake.filters).toEqual([
      "user_id=in.(alice)",
      "user_id=in.(alice,bruno)",
    ]);
  });
});
