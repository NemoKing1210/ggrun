import { describe, expect, it } from "vitest";
import { resolveBoardTheme } from "./board-theme";
import { BoardConfigSchema } from "./board";

describe("season board setting", () => {
  it("uses the inherited primary category on a legacy fantasy template", () => {
    expect(resolveBoardTheme({ gamePool: { templateId: "fantasy", filters: {} } })).toBe("fantasy");
    expect(resolveBoardTheme({ gamePool: { templateId: "fantasy", filters: { primaryTag: null } } })).toBe("expedition");
  });

  it("distinguishes hard requirements from alternative categories and soft matches", () => {
    const setting = (filters: Record<string, unknown>) => resolveBoardTheme({ gamePool: { filters } });
    expect(setting({ primaryTag: "fantasy", tags: ["action"] })).toBe("fantasy");
    expect(setting({ primaryTag: "rpg", tags: ["fantasy"] })).toBe("expedition");
    expect(setting({ tags: ["fantasy"], genres: ["action", "adventure"] })).toBe("fantasy");
    expect(setting({ tags: ["fantasy", "sci-fi"] })).toBe("expedition");
    expect(resolveBoardTheme({ board: { perCellGenre: true }, gamePool: { filters: { genres: ["fantasy"] } } })).toBe("expedition");
    expect(resolveBoardTheme({})).toBe("expedition");
  });

  it("accepts an explicit setting for a curated catalogue", () => {
    expect(resolveBoardTheme({ board: { visualTheme: "fantasy" } })).toBe("fantasy");
    expect(resolveBoardTheme({ board: { visualTheme: "expedition" }, gamePool: { templateId: "fantasy" } })).toBe("expedition");
    expect(() => BoardConfigSchema.parse({ visualTheme: "unknown" })).toThrow();
  });
});
