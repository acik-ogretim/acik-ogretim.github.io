import { describe, expect, it } from "vitest";
import { courseProgramLinks } from "./course-programs";

describe("course program disclosure links", () => {
  it("uses verified unique real program relations without creating duplicate course pages", () => {
    expect(courseProgramLinks("auzef", [
      { id: "ortak", ad: "Ortak Dersler" },
      { id: "cocuk-gelisimi", ad: "Çocuk Gelişimi" },
      { id: "cocuk-gelisimi", ad: "Çocuk Gelişimi" },
      { id: "sosyal-hizmet", ad: "Sosyal Hizmet" },
      { id: "../invalid", ad: "Geçersiz" },
      { id: "empty", ad: " " },
    ])).toEqual([
      { id: "cocuk-gelisimi", name: "Çocuk Gelişimi", href: "/auzef/cocuk-gelisimi/" },
      { id: "sosyal-hizmet", name: "Sosyal Hizmet", href: "/auzef/sosyal-hizmet/" },
    ]);
  });
  it("does not invent programs for an empty or invalid scope", () => {
    expect(courseProgramLinks("ata", [])).toEqual([]);
    expect(courseProgramLinks("../auzef", [{ id: "test", ad: "Test" }])).toEqual([]);
  });
});
