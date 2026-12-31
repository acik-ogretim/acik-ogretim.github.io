import { describe, expect, it } from "vitest";
import { courseEventParams, publicCourseFromUrl } from "./analytics-course-events";
const origin = "https://acik-ogretim.github.io";
describe("allowlisted public course signals", () => {
  it("returns public IDs only, dropping search/hash, and distinguishes course/room", () => {
    expect(publicCourseFromUrl(origin+"/auzef/ortak/anne-baba-egitimi/?email=person#private", origin))
      .toEqual({ institution_id:"auzef", course_id:"anne-baba-egitimi", kind:"course" });
    expect(publicCourseFromUrl("/auzef/ortak/anne-baba-egitimi/calisma/?konu=1.1", origin)?.kind).toBe("room");
  });
  it.each(["https://else.test/auzef/ortak/ders/","/test-uni/b/ders/","/auzef/b/ders/materyaller/","/auzef/b/a@example.com/","/auzef/b/","/auzef/b/ders/extra/path"])("rejects outside public course route %s",raw=>expect(publicCourseFromUrl(raw,origin)).toBeNull());
  it("constructs only fixed categorical/course fields; never forwards arbitrary data", () => {
    const course = { ...publicCourseFromUrl("/auzef/b/ders/", origin)!, answer:"private", query:"private", user_id:"private" };
    expect(courseEventParams("course_search_select",course,origin+"/")).toEqual({
      institution_id:"auzef",course_id:"ders",page_location:origin+"/",page_referrer:"",
    });
    expect(courseEventParams("answer_submitted",course,origin+"/")).toBeNull();
    expect(courseEventParams("study_room_open",course,origin+"/")).toBeNull();
    expect(courseEventParams("quiz_start",publicCourseFromUrl("/auzef/b/ders/calisma/",origin),origin+"/")).toBeNull();
  });
});
