import { beforeEach, expect, it, vi } from "vitest";
import { showFailureToast } from "@raycast/utils";
import { LocalStorage, closeMainWindow, getPreferenceValues, open, showHUD, showToast } from "./raycast-api";
import chat from "../src/open-chat";
import dms from "../src/open-discord-dms";
import { openModeStorageKey } from "../src/launcher";
import toggleMode from "../src/toggle-open-mode";

vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));

const dmId = "123456789012345678";
const guildId = "234567890123456789";
const channelId = "345678901234567890";

beforeEach(() => {
  vi.resetAllMocks();
  getPreferenceValues.mockReturnValue({});
  LocalStorage.allItems.mockResolvedValue({});
});

function run(query: string) {
  return chat({ arguments: { query } } as Parameters<typeof chat>[0]);
}

it("opens DMs in the desktop app by default without adding a recent", async () => {
  await dms();
  expect(open).toHaveBeenCalledWith("discord://-/channels/@me");
  expect(LocalStorage.setItem).not.toHaveBeenCalled();
  expect(closeMainWindow).toHaveBeenCalledOnce();
});

it("opens DMs in the selected browser when web mode is enabled", async () => {
  const browser = {
    name: "Example browser",
    path: "/Applications/Example.app",
  };
  getPreferenceValues.mockReturnValue({ openIn: "web", browser });
  await dms();
  expect(open).toHaveBeenCalledWith("https://discord.com/channels/@me", browser);
  expect(LocalStorage.setItem).not.toHaveBeenCalled();
  expect(closeMainWindow).toHaveBeenCalledOnce();
});

it("opens a saved channel nickname in desktop app mode and records its recent", async () => {
  LocalStorage.allItems.mockResolvedValue({
    "binding:design": JSON.stringify({
      kind: "channel",
      target: `${guildId}/${channelId}`,
      pinned: true,
    }),
  });

  await run("Design");
  expect(open).toHaveBeenCalledWith(`discord://-/channels/${guildId}/${channelId}`);
  expect(LocalStorage.setItem).toHaveBeenCalledWith(
    expect.stringMatching(new RegExp(`^recent:channel:${guildId}/${channelId}:[0-9a-f-]{36}$`)),
    expect.any(Number),
  );
  expect(closeMainWindow).toHaveBeenCalledOnce();
});

it("opens a saved DM nickname in browser mode with the chosen browser", async () => {
  const browser = {
    name: "Example browser",
    path: "/Applications/Example.app",
  };
  getPreferenceValues.mockReturnValue({ openIn: "web", browser });
  LocalStorage.allItems.mockResolvedValue({
    "binding:squad": JSON.stringify({
      kind: "dm",
      target: dmId,
      pinned: false,
    }),
  });

  await run("squad");
  expect(open).toHaveBeenCalledWith(`https://discord.com/channels/@me/${dmId}`, browser);
  expect(LocalStorage.setItem).toHaveBeenCalledWith(
    expect.stringMatching(new RegExp(`^recent:dm:${dmId}:[0-9a-f-]{36}$`)),
    expect.any(Number),
  );
  expect(closeMainWindow).toHaveBeenCalledOnce();
});

it("opens an invite link in desktop app and web modes", async () => {
  await run("https://discord.gg/AbCd-12");
  expect(open).toHaveBeenCalledWith("discord://-/invite/AbCd-12");
  expect(LocalStorage.setItem).toHaveBeenCalledWith(
    expect.stringMatching(/^recent:invite:AbCd-12:[0-9a-f-]{36}$/),
    expect.any(Number),
  );

  const browser = {
    name: "Example browser",
    path: "/Applications/Example.app",
  };
  getPreferenceValues.mockReturnValue({ openIn: "web", browser });
  await run("invite:AbCd-12");
  expect(open).toHaveBeenCalledWith("https://discord.com/invite/AbCd-12", browser);
});

it("suggests close nicknames when a shortcut is not found", async () => {
  LocalStorage.allItems.mockResolvedValue({
    "binding:design": JSON.stringify({
      kind: "dm",
      target: dmId,
      pinned: true,
    }),
    "binding:design-ops": JSON.stringify({
      kind: "server",
      target: guildId,
      pinned: false,
    }),
  });

  await run("des");
  expect(open).not.toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledWith({
    style: "failure",
    title: "Shortcut Not Found",
    message: "Did you mean: design, design-ops?",
  });
});

it("rejects unrelated links without opening anything", async () => {
  await run("https://example.org/test");
  expect(open).not.toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledOnce();
});

it("never falls back when nickname lookup fails", async () => {
  LocalStorage.allItems.mockRejectedValueOnce(new Error("Unavailable"));
  await run(dmId);
  expect(open).not.toHaveBeenCalled();
  expect(showFailureToast).toHaveBeenCalledOnce();
});

it("keeps a failed launch out of recents", async () => {
  open.mockRejectedValueOnce(new Error("Unavailable"));
  await run(`user:${dmId}`);
  expect(showFailureToast).toHaveBeenCalledOnce();
  expect(closeMainWindow).not.toHaveBeenCalled();
  expect(LocalStorage.setItem).not.toHaveBeenCalled();
});

it("toggles open mode between desktop app and web browser", async () => {
  const store = new Map<string, string>();
  LocalStorage.getItem.mockImplementation(async (key: string) => store.get(key));
  LocalStorage.setItem.mockImplementation(async (key: string, value: string) => {
    store.set(key, value);
  });
  LocalStorage.removeItem.mockImplementation(async (key: string) => {
    store.delete(key);
  });

  await toggleMode();
  expect(store.get(openModeStorageKey)).toBe(JSON.stringify({ mode: "web", basedOnPref: "app" }));
  expect(showHUD).toHaveBeenLastCalledWith("Discord Shortcuts: Web Browser");

  await toggleMode();
  expect(store.has(openModeStorageKey)).toBe(false);
  expect(showHUD).toHaveBeenLastCalledWith("Discord Shortcuts: Desktop App");
});

it("honors a toggled override and resets when the preference changes", async () => {
  const browser = {
    name: "Example browser",
    path: "/Applications/Example.app",
  };
  getPreferenceValues.mockReturnValue({ openIn: "app", browser });
  LocalStorage.getItem.mockResolvedValue(JSON.stringify({ mode: "web", basedOnPref: "app" }));
  LocalStorage.allItems.mockResolvedValue({
    "binding:squad": JSON.stringify({
      kind: "dm",
      target: dmId,
      pinned: false,
    }),
  });

  await run("squad");
  expect(open).toHaveBeenLastCalledWith(`https://discord.com/channels/@me/${dmId}`, browser);

  await dms();
  expect(open).toHaveBeenLastCalledWith("https://discord.com/channels/@me", browser);

  // Stale override created under "app" should be cleared once preference changes to "web".
  getPreferenceValues.mockReturnValue({ openIn: "web", browser });
  const store = new Map<string, string>([[openModeStorageKey, JSON.stringify({ mode: "app", basedOnPref: "app" })]]);
  LocalStorage.getItem.mockImplementation(async (key: string) => store.get(key));
  LocalStorage.setItem.mockImplementation(async (key: string, value: string) => {
    store.set(key, value);
  });
  LocalStorage.removeItem.mockImplementation(async (key: string) => {
    store.delete(key);
  });
  await dms();
  expect(open).toHaveBeenLastCalledWith("https://discord.com/channels/@me", browser);
  expect(store.has(openModeStorageKey)).toBe(false);

  getPreferenceValues.mockReturnValue({ openIn: "app", browser });
  await dms();
  expect(open).toHaveBeenLastCalledWith("discord://-/channels/@me");
});
