import { describe, expect, it } from "vitest";
import {
  collectRecents,
  parseRecentStorageKey,
  recentLimit,
  recentStorageKey,
  sortRecents,
} from "../src/recents-logic";

const dmId = "123456789012345678";
const guildId = "234567890123456789";
const channelId = "345678901234567890";
const uuidA = "11111111-1111-4111-8111-111111111111";
const uuidB = "22222222-2222-4222-8222-222222222222";

describe("recents logic", () => {
  it("parses valid keys and rejects malformed keys", () => {
    expect(parseRecentStorageKey(`recent:dm:${dmId}`)).toEqual({
      kind: "dm",
      target: dmId,
    });
    expect(
      parseRecentStorageKey(`recent:channel:${guildId}/${channelId}`),
    ).toEqual({
      kind: "channel",
      target: `${guildId}/${channelId}`,
    });
    expect(parseRecentStorageKey(`recent:dm:${dmId}:${uuidA}`)).toEqual({
      kind: "dm",
      target: dmId,
    });
    expect(
      parseRecentStorageKey(`recent:channel:${guildId}/${channelId}:${uuidB}`),
    ).toEqual({
      kind: "channel",
      target: `${guildId}/${channelId}`,
    });
    expect(parseRecentStorageKey(`recent:dm:${dmId}:not-a-uuid`)).toBeUndefined();
    expect(parseRecentStorageKey(`recent:dm:${dmId}:${uuidA}:extra`)).toBeUndefined();
    expect(parseRecentStorageKey("recent:dm:123")).toBeUndefined();
    expect(parseRecentStorageKey("recent:unknown:123456789012345678")).toBeUndefined();
    expect(parseRecentStorageKey("binding:alpha")).toBeUndefined();
  });

  it("deduplicates legacy and UUID keys deterministically on equal timestamps", () => {
    const legacy = `recent:dm:${dmId}`;
    const first = `recent:dm:${dmId}:${uuidA}`;
    const second = `recent:dm:${dmId}:${uuidB}`;

    const forward = collectRecents({
      [legacy]: 500,
      [first]: 500,
      [second]: 500,
    });
    const reverse = collectRecents({
      [second]: 500,
      [first]: 500,
      [legacy]: 500,
    });

    expect(forward.recents).toEqual([{ kind: "dm", target: dmId, openedAt: 500 }]);
    expect(reverse.recents).toEqual(forward.recents);
    expect(new Set(forward.staleKeys)).toEqual(new Set([legacy, first]));
    expect(new Set(reverse.staleKeys)).toEqual(new Set([legacy, first]));
  });

  it("sorts newest first and ties deterministically", () => {
    const sorted = sortRecents([
      { kind: "user", target: dmId, openedAt: 10 },
      { kind: "dm", target: dmId, openedAt: 10 },
      { kind: "server", target: guildId, openedAt: 20 },
    ]);
    expect(sorted.map((item) => item.kind)).toEqual(["server", "dm", "user"]);
  });

  it("caps recents and returns stale keys for cleanup", () => {
    const items: Record<string, unknown> = {
      "recent:dm:bad": 99999,
      "binding:keep": "{}",
    };
    for (let i = 0; i < recentLimit + 3; i++) {
      const id = String(100000000000000000n + BigInt(i));
      items[recentStorageKey("dm", id)] = 1000 + i;
    }

    const { recents, staleKeys } = collectRecents(items);
    expect(recents).toHaveLength(recentLimit);
    expect(recents[0].target).toBe(
      String(100000000000000000n + BigInt(recentLimit + 2)),
    );
    expect(staleKeys).toHaveLength(3);
  });
});
