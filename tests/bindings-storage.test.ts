import { beforeEach, describe, expect, it } from "vitest";
import { LocalStorage } from "./raycast-api";
import {
  importBindings,
  readBindings,
  removeBinding,
  resolveLaunchQuery,
  resolveLaunchQueryWithSuggestions,
  setBindingPinned,
  upsertBinding,
} from "../src/bindings";
import { buildLaunchTarget } from "../src/discord";

const dmId = "123456789012345678";
const guildId = "234567890123456789";
const channelId = "345678901234567890";

let store: Map<string, string | number | boolean>;

beforeEach(() => {
  store = new Map();
  LocalStorage.getItem.mockImplementation(async (key: string) =>
    store.get(key),
  );
  LocalStorage.setItem.mockImplementation(
    async (key: string, value: string | number | boolean) => {
      store.set(key, value);
    },
  );
  LocalStorage.removeItem.mockImplementation(async (key: string) => {
    store.delete(key);
  });
  LocalStorage.allItems.mockImplementation(async () =>
    Object.fromEntries(store.entries()),
  );
});

describe("binding storage", () => {
  it("adds, reads, pins, and removes bindings", async () => {
    await upsertBinding({
      nickname: "Design",
      kind: "channel",
      target: `https://discord.com/channels/${guildId}/${channelId}`,
      tag: "Work",
      note: "Acme · #design",
    });

    expect(await readBindings()).toEqual([
      {
        nickname: "design",
        kind: "channel",
        target: `${guildId}/${channelId}`,
        pinned: false,
        tag: "Work",
        note: "Acme · #design",
      },
    ]);

    await upsertBinding({
      nickname: "Design",
      previousNickname: "design",
      kind: "channel",
      target: `${guildId}/${channelId}`,
      note: "",
    });
    expect((await readBindings())[0].note).toBeUndefined();
    expect((await readBindings())[0].tag).toBe("Work");

    await setBindingPinned("design", true);
    expect((await readBindings())[0].pinned).toBe(true);

    await removeBinding("DESIGN");
    expect(await readBindings()).toEqual([]);
  });

  it("renames a binding while preserving pin and tag", async () => {
    await upsertBinding({
      nickname: "old",
      kind: "dm",
      target: dmId,
      pinned: true,
      tag: "Friends",
    });

    await upsertBinding({
      nickname: "new",
      previousNickname: "old",
      kind: "dm",
      target: dmId,
    });

    expect(await readBindings()).toEqual([
      {
        nickname: "new",
        kind: "dm",
        target: dmId,
        pinned: true,
        tag: "Friends",
      },
    ]);
  });

  it("rejects duplicate nicknames and missing originals without overwriting", async () => {
    await upsertBinding({ nickname: "one", kind: "dm", target: dmId });
    await upsertBinding({
      nickname: "two",
      kind: "server",
      target: guildId,
    });

    await expect(
      upsertBinding({
        nickname: "two",
        previousNickname: "one",
        kind: "dm",
        target: dmId,
      }),
    ).rejects.toThrow("already in use");

    expect(await readBindings()).toHaveLength(2);

    await expect(
      upsertBinding({
        nickname: "three",
        previousNickname: "ghost",
        kind: "dm",
        target: dmId,
      }),
    ).rejects.toThrow("no longer exists");
  });

  it("preserves the original binding when saving a rename fails", async () => {
    const original = await upsertBinding({
      nickname: "old",
      kind: "dm",
      target: dmId,
      pinned: true,
      tag: "Friends",
    });

    LocalStorage.setItem.mockRejectedValueOnce(new Error("Write failed"));
    await expect(
      upsertBinding({
        nickname: "new",
        previousNickname: "old",
        kind: "dm",
        target: dmId,
      }),
    ).rejects.toThrow("Write failed");

    expect(await readBindings()).toEqual([original]);
  });

  it("rolls back the new key when removing the old nickname fails", async () => {
    const original = await upsertBinding({
      nickname: "old",
      kind: "dm",
      target: dmId,
      pinned: true,
      tag: "Friends",
    });

    LocalStorage.removeItem.mockRejectedValueOnce(new Error("Remove failed"));
    await expect(
      upsertBinding({
        nickname: "new",
        previousNickname: "old",
        kind: "dm",
        target: dmId,
      }),
    ).rejects.toThrow("Remove failed");

    expect(await readBindings()).toEqual([original]);
    expect(store.has("binding:new")).toBe(false);
  });

  it("treats rename as succeeded if removing the old key threw after deleting it", async () => {
    await upsertBinding({
      nickname: "old",
      kind: "dm",
      target: dmId,
      pinned: true,
    });

    LocalStorage.removeItem.mockImplementationOnce(async (key: string) => {
      store.delete(key);
      throw new Error("Ack lost");
    });

    const renamed = await upsertBinding({
      nickname: "new",
      previousNickname: "old",
      kind: "dm",
      target: dmId,
    });

    expect(renamed.nickname).toBe("new");
    expect(await readBindings()).toEqual([renamed]);
  });

  it("reports a warning when rename rollback also fails", async () => {
    await upsertBinding({
      nickname: "old",
      kind: "dm",
      target: dmId,
    });

    LocalStorage.removeItem
      .mockRejectedValueOnce(new Error("Remove failed"))
      .mockRejectedValueOnce(new Error("Rollback failed"));

    await expect(
      upsertBinding({
        nickname: "new",
        previousNickname: "old",
        kind: "dm",
        target: dmId,
      }),
    ).rejects.toThrow(
      "Could not confirm the rename. Check both nicknames before retrying.",
    );

    expect(store.has("binding:old")).toBe(true);
    expect(store.has("binding:new")).toBe(true);
  });

  it("does not roll back over a concurrent edit to the old or new nickname", async () => {
    await upsertBinding({
      nickname: "old",
      kind: "dm",
      target: dmId,
    });

    const concurrentOld = JSON.stringify({
      kind: "server",
      target: guildId,
      pinned: false,
    });
    LocalStorage.removeItem.mockImplementationOnce(async () => {
      store.set("binding:old", concurrentOld);
      throw new Error("Remove failed");
    });

    await expect(
      upsertBinding({
        nickname: "new",
        previousNickname: "old",
        kind: "dm",
        target: dmId,
      }),
    ).rejects.toThrow(
      "Could not confirm the rename. Check both nicknames before retrying.",
    );
    expect(store.get("binding:old")).toBe(concurrentOld);
    expect(store.has("binding:new")).toBe(true);

    store.clear();
    await upsertBinding({
      nickname: "old",
      kind: "dm",
      target: dmId,
    });
    const concurrentNew = JSON.stringify({
      kind: "user",
      target: channelId,
      pinned: true,
    });
    LocalStorage.removeItem.mockImplementationOnce(async () => {
      store.set("binding:new", concurrentNew);
      throw new Error("Remove failed");
    });

    await expect(
      upsertBinding({
        nickname: "new",
        previousNickname: "old",
        kind: "dm",
        target: dmId,
      }),
    ).rejects.toThrow(
      "Could not confirm the rename. Check both nicknames before retrying.",
    );
    expect(store.get("binding:new")).toBe(concurrentNew);
  });

  it("does not recreate a deleted binding when toggling pin state", async () => {
    await upsertBinding({
      nickname: "gone",
      kind: "dm",
      target: dmId,
    });
    await removeBinding("gone");

    await setBindingPinned("gone", true);
    expect(await readBindings()).toEqual([]);
  });

  it("prioritizes saved nicknames over bare snowflakes and honors explicit prefixes", async () => {
    await upsertBinding({
      nickname: dmId,
      kind: "server",
      target: guildId,
    });

    expect(await resolveLaunchQuery(dmId)).toEqual(
      buildLaunchTarget("server", guildId),
    );
    expect(await resolveLaunchQuery(guildId)).toEqual(
      buildLaunchTarget("dm", guildId),
    );
    expect(await resolveLaunchQuery(`@me/${dmId}`)).toEqual(
      buildLaunchTarget("dm", dmId),
    );
    expect(await resolveLaunchQuery(`user:${dmId}`)).toEqual(
      buildLaunchTarget("user", dmId),
    );
    expect(await resolveLaunchQuery(`server:${dmId}`)).toEqual(
      buildLaunchTarget("server", dmId),
    );
  });

  it("imports shortcuts with skip-existing default and overwrite option", async () => {
    await upsertBinding({
      nickname: "design",
      kind: "channel",
      target: `${guildId}/${channelId}`,
      tag: "Original",
    });

    const payload = JSON.stringify({
      version: 1,
      shortcuts: [
        { nickname: "design", kind: "dm", target: dmId, tag: "Updated" },
        { nickname: "join", kind: "invite", target: "discord.gg/AbCd-12" },
        { nickname: "bad", kind: "dm", target: "123" },
      ],
    });

    expect(await importBindings(payload)).toEqual({
      added: 1,
      updated: 0,
      skipped: 2,
    });
    expect(
      (await readBindings()).find((item) => item.nickname === "design")?.tag,
    ).toBe("Original");

    expect(await importBindings(payload, { overwrite: true })).toEqual({
      added: 0,
      updated: 2,
      skipped: 1,
    });
    expect(
      (await readBindings()).find((item) => item.nickname === "design"),
    ).toEqual({
      nickname: "design",
      kind: "dm",
      target: dmId,
      pinned: false,
      tag: "Updated",
    });

    await expect(importBindings("{broken")).rejects.toThrow(
      "Invalid shortcuts JSON format.",
    );
  });

  it("returns nickname suggestions when a query does not match", async () => {
    await upsertBinding({ nickname: "design", kind: "dm", target: dmId });
    await upsertBinding({ nickname: "design-ops", kind: "dm", target: dmId });
    await upsertBinding({ nickname: "squad", kind: "server", target: guildId });

    expect(await resolveLaunchQueryWithSuggestions("des")).toEqual({
      suggestions: ["design", "design-ops"],
    });
    expect(await resolveLaunchQueryWithSuggestions("design")).toEqual({
      target: buildLaunchTarget("dm", dmId),
      suggestions: [],
    });
  });
});
