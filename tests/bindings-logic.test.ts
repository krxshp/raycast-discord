import { describe, expect, it } from "vitest";
import {
  bindingSearchHaystack,
  collectBindings,
  exportBindingsJson,
  findBindingByNickname,
  matchesBindingQuery,
  nicknameFromStorageKey,
  normalizeNickname,
  normalizeNote,
  normalizeStoredNickname,
  normalizeTag,
  noteMaxLength,
  parseBindingValue,
  parseImportPayload,
  serializeBindingValue,
  sortBindings,
  suggestNicknames,
} from "../src/bindings-logic";

const dmId = "123456789012345678";
const guildId = "234567890123456789";
const channelId = "345678901234567890";

describe("normalization", () => {
  it("normalizes case and internal whitespace for nicknames", () => {
    expect(normalizeNickname("  Design   Team ")).toBe("design team");
    expect(normalizeNickname("dev_general_1")).toBe("dev_general_1");
  });

  it("rejects empty, overlong, invalid, or colon nicknames", () => {
    expect(normalizeNickname("")).toBeUndefined();
    expect(normalizeNickname("-bad")).toBeUndefined();
    expect(normalizeNickname("a".repeat(41))).toBeUndefined();
    expect(normalizeNickname("bad/name")).toBeUndefined();
    expect(normalizeNickname("invite:abc")).toBeUndefined();
    expect(normalizeNickname("dev:general_1")).toBeUndefined();
    expect(normalizeStoredNickname("invite:abc")).toBe("invite:abc");
    expect(nicknameFromStorageKey("binding:invite:abc")).toBe("invite:abc");
  });

  it("normalizes tags and notes and caps length", () => {
    expect(normalizeTag("  Core   Team  ")).toBe("Core Team");
    expect(normalizeTag("   ")).toBeUndefined();
    expect(normalizeTag("x".repeat(25))).toBeUndefined();
    expect(normalizeNote("  Acme   Server · #design  ")).toBe("Acme Server · #design");
    expect(normalizeNote("   ")).toBeUndefined();
    expect(normalizeNote("x".repeat(noteMaxLength + 1))).toBeUndefined();
  });
});

describe("serialization and collection", () => {
  it("round-trips valid binding records including notes and invites", () => {
    const serialized = serializeBindingValue({
      kind: "channel",
      target: `${guildId}/${channelId}`,
      pinned: true,
      tag: "  Work  ",
      note: "  Acme   · #design  ",
    });
    expect(parseBindingValue(serialized)).toEqual({
      kind: "channel",
      target: `${guildId}/${channelId}`,
      pinned: true,
      tag: "Work",
      note: "Acme · #design",
    });

    const invite = serializeBindingValue({
      kind: "invite",
      target: "AbCd-12",
      pinned: false,
    });
    expect(parseBindingValue(invite)).toEqual({
      kind: "invite",
      target: "AbCd-12",
      pinned: false,
    });
  });

  it("ignores corrupt entries and non-binding keys", () => {
    expect(nicknameFromStorageKey("recent:dm:123")).toBeUndefined();
    expect(nicknameFromStorageKey("binding:Upper")).toBeUndefined();
    expect(parseBindingValue("not-json")).toBeUndefined();
    expect(parseBindingValue(JSON.stringify({ kind: "invalid", target: dmId, pinned: false }))).toBeUndefined();
    expect(parseBindingValue(JSON.stringify({ kind: "dm", target: "123", pinned: false }))).toBeUndefined();
    expect(parseBindingValue(JSON.stringify({ kind: "dm", target: dmId, pinned: "yes" }))).toBeUndefined();

    const collected = collectBindings({
      "binding:zeta": serializeBindingValue({
        kind: "dm",
        target: dmId,
        pinned: false,
      }),
      "binding:alpha": serializeBindingValue({
        kind: "server",
        target: guildId,
        pinned: true,
        tag: "Community",
      }),
      "binding:invite": serializeBindingValue({
        kind: "invite",
        target: "AbCd-12",
        pinned: false,
        note: "Community invite",
      }),
      "binding:broken": "{bad",
      "recent:dm:123456789012345678": 100,
    });

    expect(collected).toEqual([
      {
        nickname: "alpha",
        kind: "server",
        target: guildId,
        pinned: true,
        tag: "Community",
      },
      {
        nickname: "invite",
        kind: "invite",
        target: "AbCd-12",
        pinned: false,
        note: "Community invite",
      },
      {
        nickname: "zeta",
        kind: "dm",
        target: dmId,
        pinned: false,
      },
    ]);
  });

  it("sorts pinned bindings first then by nickname", () => {
    const sorted = sortBindings([
      { nickname: "b", kind: "dm", target: dmId, pinned: false },
      { nickname: "z", kind: "dm", target: dmId, pinned: true },
      { nickname: "a", kind: "dm", target: dmId, pinned: true },
    ]);
    expect(sorted.map((item) => item.nickname)).toEqual(["a", "z", "b"]);
  });

  it("matches search queries across nickname, target, kind aliases, tags, and notes", () => {
    const channel = {
      nickname: "general",
      kind: "channel" as const,
      target: `${guildId}/${channelId}`,
      pinned: false,
      tag: "Eng",
      note: "Acme Server · #general",
    };
    expect(bindingSearchHaystack(channel)).toContain(guildId);
    expect(bindingSearchHaystack(channel)).toContain(channelId);
    expect(bindingSearchHaystack(channel)).toContain("Acme Server · #general");
    expect(matchesBindingQuery(channel, "eng")).toBe(true);
    expect(matchesBindingQuery(channel, "acme")).toBe(true);
    expect(matchesBindingQuery(channel, "guild")).toBe(true);
    expect(matchesBindingQuery(channel, channelId)).toBe(true);
    expect(matchesBindingQuery(channel, "missing")).toBe(false);
  });

  it("finds bindings by normalized nickname", () => {
    const bindings = [{ nickname: "design team", kind: "dm" as const, target: dmId, pinned: false }];
    expect(findBindingByNickname(bindings, "  Design  Team ")).toEqual(bindings[0]);
    expect(findBindingByNickname(bindings, "other")).toBeUndefined();
  });

  it("suggests prefix matches before substring matches up to the limit", () => {
    const bindings = [
      { nickname: "team-design", kind: "dm" as const, target: dmId, pinned: false },
      { nickname: "design-ops", kind: "dm" as const, target: dmId, pinned: false },
      { nickname: "design", kind: "dm" as const, target: dmId, pinned: true },
      { nickname: "product-design", kind: "dm" as const, target: dmId, pinned: false },
      { nickname: "design-qa", kind: "dm" as const, target: dmId, pinned: false },
    ];
    expect(suggestNicknames(bindings, "  DES ")).toEqual(["design", "design-ops", "design-qa"]);
    expect(suggestNicknames(bindings, "team")).toEqual(["team-design"]);
    expect(suggestNicknames(bindings, "   ")).toEqual([]);
  });
});

describe("export and import helpers", () => {
  it("exports versioned sorted JSON and parses both object and array payloads", () => {
    const bindings = [
      {
        nickname: "zeta",
        kind: "invite" as const,
        target: "AbCd-12",
        pinned: false,
        note: "Main server",
      },
      {
        nickname: "alpha",
        kind: "dm" as const,
        target: dmId,
        pinned: true,
        tag: "Friends",
      },
    ];

    const exported = exportBindingsJson(bindings);
    const parsedJson = JSON.parse(exported) as {
      version: number;
      shortcuts: unknown[];
    };
    expect(parsedJson.version).toBe(1);
    expect(parseImportPayload(exported)).toEqual({
      entries: [bindings[1], bindings[0]],
      skipped: 0,
    });

    expect(
      parseImportPayload(
        JSON.stringify([
          {
            nickname: "  Alpha ",
            kind: "dm",
            target: `https://discord.com/channels/@me/${dmId}`,
          },
          {
            nickname: "alpha",
            kind: "server",
            target: guildId,
          },
          {
            nickname: "bad-kind",
            kind: "unknown",
            target: dmId,
          },
          "not-an-object",
          {
            nickname: "inv",
            kind: "invite",
            target: "https://discord.gg/JoinMe-9",
            pinned: true,
            note: "  Welcome  ",
          },
          {
            nickname: "invite:abc",
            kind: "invite",
            target: "JoinMe-9",
          },
        ]),
      ),
    ).toEqual({
      entries: [
        { nickname: "alpha", kind: "dm", target: dmId, pinned: false },
        {
          nickname: "inv",
          kind: "invite",
          target: "JoinMe-9",
          pinned: true,
          note: "Welcome",
        },
      ],
      skipped: 4,
    });
  });

  it("returns undefined for invalid JSON or unrecognized shapes", () => {
    expect(parseImportPayload("{not-json")).toBeUndefined();
    expect(parseImportPayload(JSON.stringify({ version: 1 }))).toBeUndefined();
    expect(parseImportPayload(JSON.stringify("hello"))).toBeUndefined();
  });
});
