import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalStorage } from "./raycast-api";
import { clearRecents, readRecents, recordRecent, removeRecent } from "../src/recents";

const dmId = "123456789012345678";
const guildId = "234567890123456789";
const channelId = "345678901234567890";

let store: Map<string, string | number | boolean>;

beforeEach(() => {
  store = new Map();
  LocalStorage.getItem.mockImplementation(async (key: string) => store.get(key));
  LocalStorage.setItem.mockImplementation(async (key: string, value: string | number | boolean) => {
    store.set(key, value);
  });
  LocalStorage.removeItem.mockImplementation(async (key: string) => {
    store.delete(key);
  });
  LocalStorage.allItems.mockImplementation(async () => Object.fromEntries(store.entries()));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("recents storage", () => {
  it("keeps a newer concurrent launch when an older snapshot prunes the previous visit", async () => {
    let now = 1000;
    vi.spyOn(Date, "now").mockImplementation(() => now);

    const legacyKey = `recent:dm:${dmId}`;
    store.set(legacyKey, 500);

    let firstAllItemsRead = false;
    let releaseFirstSnapshot!: () => void;
    const firstSnapshotPaused = new Promise<void>((resolve) => {
      releaseFirstSnapshot = resolve;
    });

    LocalStorage.allItems.mockImplementation(async () => {
      const snapshot = Object.fromEntries(store.entries());
      if (!firstAllItemsRead) {
        firstAllItemsRead = true;
        await firstSnapshotPaused;
      }
      return snapshot;
    });

    const firstLaunch = recordRecent("dm", dmId);
    while (!firstAllItemsRead) {
      await Promise.resolve();
    }

    now = 2000;
    await recordRecent("dm", dmId);

    releaseFirstSnapshot();
    await firstLaunch;

    expect(await readRecents()).toEqual([{ kind: "dm", target: dmId, openedAt: 2000 }]);
  });

  it("retains exactly one key when two launches occur at the same timestamp with opposite key orders", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1500);
    const uuidA = "11111111-1111-4111-8111-111111111111";
    const uuidB = "22222222-2222-4222-8222-222222222222";
    vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(uuidA).mockReturnValueOnce(uuidB);

    let call = 0;
    LocalStorage.allItems.mockImplementation(async () => {
      call += 1;
      const entries = [...store.entries()];
      return Object.fromEntries(call === 2 ? entries.reverse() : entries);
    });

    await Promise.all([recordRecent("dm", dmId), recordRecent("dm", dmId)]);

    const remainingKeys = [...store.keys()].filter((key) => key.startsWith(`recent:dm:${dmId}`));
    expect(remainingKeys).toEqual([`recent:dm:${dmId}:${uuidB}`]);
    expect(await readRecents()).toEqual([{ kind: "dm", target: dmId, openedAt: 1500 }]);
  });

  it("removes both legacy and per-launch keys and continues past partial failures", async () => {
    const legacyKey = `recent:channel:${guildId}/${channelId}`;
    const uuidKey = `${legacyKey}:33333333-3333-4333-8333-333333333333`;
    const otherKey = `recent:dm:${dmId}:44444444-4444-4444-8444-444444444444`;
    store.set(legacyKey, 100);
    store.set(uuidKey, 200);
    store.set(otherKey, 300);

    LocalStorage.removeItem.mockImplementation(async (key: string) => {
      if (key === legacyKey) throw new Error("Delete failed");
      store.delete(key);
    });

    await expect(removeRecent("channel", `${guildId}/${channelId}`)).rejects.toThrow("Delete failed");
    expect(store.has(legacyKey)).toBe(true);
    expect(store.has(uuidKey)).toBe(false);
    expect(store.has(otherKey)).toBe(true);
  });

  it("deletes all other recents during clearRecents when one removal rejects", async () => {
    const firstKey = `recent:dm:${dmId}:11111111-1111-4111-8111-111111111111`;
    const secondKey = `recent:server:${guildId}:22222222-2222-4222-8222-222222222222`;
    const bindingKey = "binding:keep";
    store.set(firstKey, 100);
    store.set(secondKey, 200);
    store.set(bindingKey, "{}");

    LocalStorage.removeItem.mockImplementation(async (key: string) => {
      if (key === firstKey) throw new Error("Partial failure");
      store.delete(key);
    });

    await expect(clearRecents()).rejects.toThrow("Partial failure");
    expect(store.has(firstKey)).toBe(true);
    expect(store.has(secondKey)).toBe(false);
    expect(store.has(bindingKey)).toBe(true);
  });
});
