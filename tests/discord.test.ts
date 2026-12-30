import { describe, expect, it } from "vitest";
import {
  buildLaunchTarget,
  detectExplicitTarget,
  isValidInviteCode,
  isValidSnowflake,
  isValidTarget,
  normalizeChannelTarget,
  normalizeDmTarget,
  normalizeInviteTarget,
  normalizeServerTarget,
  normalizeTarget,
  normalizeUserTarget,
  resolveDirectTarget,
  targetAppUrl,
  targetWebUrl,
} from "../src/discord";

const dmId = "123456789012345678";
const guildId = "234567890123456789";
const channelId = "345678901234567890";
const messageId = "456789012345678901";
const userId = "567890123456789012";

describe("isValidSnowflake", () => {
  it("accepts 15 to 22 digit strings", () => {
    expect(isValidSnowflake("123456789012345")).toBe(true);
    expect(isValidSnowflake(dmId)).toBe(true);
    expect(isValidSnowflake("1234567890123456789012")).toBe(true);
  });

  it("rejects short, long, or non-numeric strings", () => {
    expect(isValidSnowflake("12345678901234")).toBe(false);
    expect(isValidSnowflake("12345678901234567890123")).toBe(false);
    expect(isValidSnowflake("12345678901234a")).toBe(false);
    expect(isValidSnowflake("")).toBe(false);
  });
});

describe("isValidInviteCode", () => {
  it("accepts valid alphanumeric and hyphenated invite codes", () => {
    expect(isValidInviteCode("AbCd-12")).toBe(true);
    expect(isValidInviteCode("xy")).toBe(true);
    expect(isValidInviteCode("discord-testers")).toBe(true);
  });

  it("rejects too short, too long, or invalid invite codes", () => {
    expect(isValidInviteCode("a")).toBe(false);
    expect(isValidInviteCode("a".repeat(65))).toBe(false);
    expect(isValidInviteCode("bad code")).toBe(false);
    expect(isValidInviteCode("bad/code")).toBe(false);
  });
});

describe("target normalizers", () => {
  it.each([
    dmId,
    `@me/${dmId}`,
    `dm:${dmId}`,
    `https://discord.com/channels/@me/${dmId}`,
    `https://ptb.discord.com/channels/@me/${dmId}/`,
    `https://canary.discord.com/channels/@me/${dmId}/${messageId}?source=share#top`,
    `https://discordapp.com/channels/@me/${dmId}`,
    `discord://-/channels/@me/${dmId}`,
    `discord://channels/@me/${dmId}/${messageId}`,
    `discord://discord.com/channels/@me/${dmId}`,
    `discord.com/channels/@me/${dmId}`,
  ])("normalizes DM input: %s", (input) => {
    expect(normalizeDmTarget(input)).toBe(dmId);
  });

  it.each([
    `${guildId}/${channelId}`,
    `${guildId}/${channelId}/${messageId}`,
    `https://discord.com/channels/${guildId}/${channelId}`,
    `https://canary.discord.com/channels/${guildId}/${channelId}/${messageId}`,
    `http://discordapp.com/channels/${guildId}/${channelId}/`,
    `discord://-/channels/${guildId}/${channelId}`,
    `discord://channels/${guildId}/${channelId}/${messageId}`,
    `discord://ptb.discord.com/channels/${guildId}/${channelId}`,
  ])("normalizes channel input: %s", (input) => {
    expect(normalizeChannelTarget(input)).toBe(`${guildId}/${channelId}`);
  });

  it.each([
    userId,
    `user:${userId}`,
    `https://discord.com/users/${userId}`,
    `https://canary.discordapp.com/users/${userId}/`,
    `discord://-/users/${userId}`,
    `discord://users/${userId}`,
    `discord://discord.com/users/${userId}`,
  ])("normalizes user input: %s", (input) => {
    expect(normalizeUserTarget(input)).toBe(userId);
  });

  it.each([
    guildId,
    `server:${guildId}`,
    `guild:${guildId}`,
    `https://discord.com/channels/${guildId}`,
    `https://ptb.discord.com/channels/${guildId}/?foo=bar`,
    `discord://-/channels/${guildId}`,
    `discord://channels/${guildId}`,
    `discord.com/channels/${guildId}`,
  ])("normalizes server input: %s", (input) => {
    expect(normalizeServerTarget(input)).toBe(guildId);
  });

  it.each([
    "AbCd-12",
    "invite:AbCd-12",
    "INVITE:AbCd-12",
    "https://discord.gg/AbCd-12",
    "https://discord.gg/invite/AbCd-12",
    "http://www.discord.gg/AbCd-12/?source=share",
    "discord.gg/AbCd-12",
    "https://discord.com/invite/AbCd-12",
    "https://ptb.discord.com/invite/AbCd-12/",
    "https://canary.discordapp.com/invite/AbCd-12",
    "discord://-/invite/AbCd-12",
    "discord://invite/AbCd-12",
    "discord://discord.com/invite/AbCd-12",
  ])("normalizes invite input while preserving case: %s", (input) => {
    expect(normalizeInviteTarget(input)).toBe("AbCd-12");
  });

  it("rejects unrelated hosts, malformed paths, and wrong shapes", () => {
    expect(
      normalizeDmTarget(`https://discord.com@example.org/channels/@me/${dmId}`),
    ).toBeUndefined();
    expect(
      normalizeDmTarget(`https://discord.com.example.org/channels/@me/${dmId}`),
    ).toBeUndefined();
    expect(
      resolveDirectTarget(
        `https://discord.com@example.org/channels/@me/${dmId}`,
      ),
    ).toBeUndefined();
    expect(
      resolveDirectTarget(
        `https://discord.com.example.org/channels/@me/${dmId}`,
      ),
    ).toBeUndefined();
    expect(
      normalizeInviteTarget("https://discord.gg@example.org/AbCd-12"),
    ).toBeUndefined();
    expect(
      normalizeInviteTarget("https://discord.gg@example.org/invite/AbCd-12"),
    ).toBeUndefined();
    expect(
      normalizeInviteTarget("https://discord.gg.example.org/AbCd-12"),
    ).toBeUndefined();
    expect(
      normalizeInviteTarget("https://discord.com@example.org/invite/AbCd-12"),
    ).toBeUndefined();
    expect(
      resolveDirectTarget("https://discord.gg@example.org/AbCd-12"),
    ).toBeUndefined();
    expect(
      resolveDirectTarget("https://discord.gg.example.org/AbCd-12"),
    ).toBeUndefined();
    expect(
      resolveDirectTarget("https://discord.com@example.org/invite/AbCd-12"),
    ).toBeUndefined();
    expect(normalizeInviteTarget("a")).toBeUndefined();
    expect(normalizeInviteTarget("bad code")).toBeUndefined();
    expect(isValidTarget("invite", "AbCd-12")).toBe(true);
    expect(isValidTarget("invite", "a")).toBe(false);
    expect(
      normalizeDmTarget(`https://example.org/channels/@me/${dmId}`),
    ).toBeUndefined();
    expect(
      normalizeDmTarget(`discord://example.org/channels/@me/${dmId}`),
    ).toBeUndefined();
    expect(
      normalizeDmTarget(`https://discord.com/channels/${guildId}/${channelId}`),
    ).toBeUndefined();
    expect(
      normalizeServerTarget(`https://discord.com/channels/@me`),
    ).toBeUndefined();
    expect(
      normalizeServerTarget(
        `https://discord.com/channels/${guildId}/${channelId}`,
      ),
    ).toBeUndefined();
    expect(
      normalizeChannelTarget(`https://discord.com/channels/${guildId}`),
    ).toBeUndefined();
    expect(normalizeTarget("user", `server:${guildId}`)).toBeUndefined();
    expect(isValidTarget("channel", `${guildId}/short`)).toBe(false);
    expect(isValidTarget("channel", `${guildId}/${channelId}`)).toBe(true);
  });
});

describe("URL builders and direct target resolution", () => {
  it("builds desktop app and web URLs for every kind", () => {
    expect(targetAppUrl("dm", dmId)).toBe(`discord://-/channels/@me/${dmId}`);
    expect(targetWebUrl("dm", dmId)).toBe(
      `https://discord.com/channels/@me/${dmId}`,
    );
    expect(targetAppUrl("channel", `${guildId}/${channelId}`)).toBe(
      `discord://-/channels/${guildId}/${channelId}`,
    );
    expect(targetWebUrl("channel", `${guildId}/${channelId}`)).toBe(
      `https://discord.com/channels/${guildId}/${channelId}`,
    );
    expect(targetAppUrl("user", userId)).toBe(`discord://-/users/${userId}`);
    expect(targetWebUrl("user", userId)).toBe(
      `https://discord.com/users/${userId}`,
    );
    expect(targetAppUrl("server", guildId)).toBe(
      `discord://-/channels/${guildId}`,
    );
    expect(targetWebUrl("server", guildId)).toBe(
      `https://discord.com/channels/${guildId}`,
    );
    expect(targetAppUrl("invite", "AbCd-12")).toBe(
      "discord://-/invite/AbCd-12",
    );
    expect(targetWebUrl("invite", "AbCd-12")).toBe(
      "https://discord.com/invite/AbCd-12",
    );
  });

  it("detects explicit links without classifying bare snowflakes or words", () => {
    expect(detectExplicitTarget(dmId)).toBeUndefined();
    expect(detectExplicitTarget("AbCd-12")).toBeUndefined();
    expect(detectExplicitTarget(`@me/${dmId}`)).toEqual({
      kind: "dm",
      target: dmId,
    });
    expect(detectExplicitTarget(`dm:${dmId}`)).toEqual({
      kind: "dm",
      target: dmId,
    });
    expect(
      detectExplicitTarget(
        `https://discord.com/channels/${guildId}/${channelId}/${messageId}`,
      ),
    ).toEqual({
      kind: "channel",
      target: `${guildId}/${channelId}`,
    });
    expect(detectExplicitTarget(`user:${userId}`)).toEqual({
      kind: "user",
      target: userId,
    });
    expect(detectExplicitTarget(`server:${guildId}`)).toEqual({
      kind: "server",
      target: guildId,
    });
    expect(detectExplicitTarget(`guild:${guildId}`)).toEqual({
      kind: "server",
      target: guildId,
    });
    expect(detectExplicitTarget("https://discord.gg/AbCd-12")).toEqual({
      kind: "invite",
      target: "AbCd-12",
    });
    expect(detectExplicitTarget("invite:AbCd-12")).toEqual({
      kind: "invite",
      target: "AbCd-12",
    });
  });

  it("resolves bare snowflakes as DMs, explicit invites, and rejects invalid queries", () => {
    expect(resolveDirectTarget(dmId)).toEqual(buildLaunchTarget("dm", dmId));
    expect(resolveDirectTarget(`server:${guildId}`)).toEqual(
      buildLaunchTarget("server", guildId),
    );
    expect(resolveDirectTarget("https://discord.gg/AbCd-12")).toEqual(
      buildLaunchTarget("invite", "AbCd-12"),
    );
    expect(resolveDirectTarget("invite:AbCd-12")).toEqual(
      buildLaunchTarget("invite", "AbCd-12"),
    );
    expect(resolveDirectTarget("AbCd-12")).toBeUndefined();
    expect(resolveDirectTarget("https://example.org/test")).toBeUndefined();
    expect(resolveDirectTarget("general")).toBeUndefined();
    expect(resolveDirectTarget("   ")).toBeUndefined();
  });
});
