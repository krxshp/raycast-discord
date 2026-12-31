import { beforeEach, describe, expect, it } from "vitest";
import { LocalStorage, getPreferenceValues } from "./raycast-api";
import { openModeStorageKey, readEffectiveOpenMode } from "../src/launcher";

let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  getPreferenceValues.mockReturnValue({ openIn: "app" });
  LocalStorage.getItem.mockImplementation(async (key: string) => store.get(key));
  LocalStorage.setItem.mockImplementation(async (key: string, value: string) => {
    store.set(key, value);
  });
  LocalStorage.removeItem.mockImplementation(async (key: string) => {
    store.delete(key);
  });
});

describe("open mode override", () => {
  it("keeps a current override that still disagrees with Settings", async () => {
    store.set(openModeStorageKey, JSON.stringify({ mode: "web", basedOnPref: "app" }));
    expect(await readEffectiveOpenMode()).toBe("web");
    expect(store.has(openModeStorageKey)).toBe(true);
  });

  it("clears an override that matches the current preference", async () => {
    store.set(openModeStorageKey, JSON.stringify({ mode: "app", basedOnPref: "app" }));
    expect(await readEffectiveOpenMode()).toBe("app");
    expect(store.has(openModeStorageKey)).toBe(false);
  });

  it("does not revive a stale override after Settings cycle desktop to browser and back", async () => {
    store.set(openModeStorageKey, JSON.stringify({ mode: "web", basedOnPref: "app" }));

    getPreferenceValues.mockReturnValue({ openIn: "web" });
    expect(await readEffectiveOpenMode()).toBe("web");
    expect(store.has(openModeStorageKey)).toBe(false);

    getPreferenceValues.mockReturnValue({ openIn: "app" });
    expect(await readEffectiveOpenMode()).toBe("app");
  });

  it("clears an unreadable override", async () => {
    store.set(openModeStorageKey, "{bad");
    expect(await readEffectiveOpenMode()).toBe("app");
    expect(store.has(openModeStorageKey)).toBe(false);
  });
});
