import { describe, expect, it } from "vitest";
import { transcriptRows } from "./course-transcript-client";
describe("bounded transcript client projection", () => {
  it("validates row count, times and text; drops all unexpected fields", () => {
    expect(transcriptRows([{sec:0,title:"Merhaba",source:"secret"},{sec:2,title:"Ders"}],2))
      .toEqual([{sec:0,title:"Merhaba"},{sec:2,title:"Ders"}]);
  });
  it("rejects partial, malformed or backwards timed payloads", () => {
    expect(transcriptRows([{sec:0,title:"a"}],2)).toBeNull();
    expect(transcriptRows([{sec:-1,title:"a"}],1)).toBeNull();
    expect(transcriptRows([{sec:0,title:" "}],1)).toBeNull();
    expect(transcriptRows([{sec:3,title:"a"},{sec:2,title:"b"}],2)).toBeNull();
  });
});
