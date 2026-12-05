import { hashSync, verify } from "@node-rs/argon2";
import { describe, expect, it } from "vitest";
import { argon2idHash, isArgon2idPhc, mapPosRole, normalizePin, posUserEmail } from "@/lib/pin";

describe("POS → web role mapping", () => {
  it("maps the three POS roles", () => {
    expect(mapPosRole("owner")).toBe("owner");
    expect(mapPosRole("manager")).toBe("manager");
    expect(mapPosRole("cashier")).toBe("storekeeper");
  });

  it("rejects unknown POS roles", () => {
    expect(() => mapPosRole("barista")).toThrow();
  });
});

describe("PIN input", () => {
  it("keeps leading zeroes and trims whitespace", () => {
    expect(normalizePin(" 0123 ")).toBe("0123");
  });

  it("rejects non-digits", () => {
    expect(() => normalizePin("12ab")).toThrow("PIN must contain digits only");
  });
});

describe("Argon2id PHC hashes", () => {
  const hash = hashSync("1234", { memoryCost: 1024, timeCost: 1, parallelism: 2 });

  it("recognises the POS PHC format with or without the leading $", () => {
    expect(hash.startsWith("$argon2id$v=19$")).toBe(true);
    expect(isArgon2idPhc(hash)).toBe(true);
    expect(isArgon2idPhc(hash.slice(1))).toBe(true);
    expect(argon2idHash(hash.slice(1))).toBe(hash);
    expect(isArgon2idPhc("plain-text")).toBe(false);
  });

  it("verifies the POS no-leading-$ format against stored parameters", async () => {
    const posHash = hash.slice(1);
    expect(await verify(argon2idHash(posHash)!, "1234")).toBe(true);
    expect(await verify(argon2idHash(posHash)!, "9999")).toBe(false);
  });
});

describe("internal auth email", () => {
  it("is deterministic, unique and never shown to users", () => {
    const first = posUserEmail("POS-001");
    expect(first).toBe(posUserEmail("POS-001"));
    expect(first).not.toBe(posUserEmail("POS-002"));
    expect(first).toMatch(/^pos-[a-f0-9]+@hifeh\.example$/);
  });
});
