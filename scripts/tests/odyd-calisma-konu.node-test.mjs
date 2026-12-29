import assert from "node:assert/strict";
import test from "node:test";
import { paketSoruKonusu } from "../calisma-odasi-paketle.mjs";

const map = new Map([["11.1", 11], ["11.2", 11], ["9.4", 9], ["14.1", 14], ["2.1", 2], ["4.1", 4], ["7.1", 7], ["3.1", 3], ["5.1", 5], ["6.1", 6]]);
const aliases = new Map([["11.1.1", "11.1"]]);
const link = (q, uni = "auzef", ders = "yabanci-dil-i") =>
  paketSoruKonusu(q, uni, ders, map, aliases);

test("refreshed English topics do not inherit old question aliases or unverified exact labels", () => {
  assert.equal(link({ unitNumber: 11, section: "11.1.1", mufredatDurumu: "konu-tasindi" }), undefined);
  assert.equal(link({ unitNumber: 11, section: "11.1", mufredatDurumu: "belirsiz" }), undefined);
  assert.equal(link({ unitNumber: 11, section: "11.1" }), undefined);
  assert.equal(link({ unitNumber: 11, section: "9.4", mufredatDurumu: "konu-tasindi" }), undefined);
  assert.equal(link({ unitNumber: 11, section: "11.2", mufredatDurumu: "konu-tasindi" }), "11.2");
  assert.equal(link({ unitNumber: 14, section: "14.1.2" }), undefined);
  assert.equal(link({ unitNumber: 14, section: "14.1", mufredatDurumu: "ayni-konu" }), "14.1");
  assert.equal(link({ unitNumber: 2, section: "2.1.2", mufredatDurumu: "konu-tasindi" }), undefined);
  assert.equal(link({ unitNumber: 2, section: "2.1", mufredatDurumu: "konu-tasindi" }), "2.1");
  assert.equal(link({ unitNumber: 4, section: "4.1.8", mufredatDurumu: "ayni-konu" }), undefined);
  assert.equal(link({ unitNumber: 7, section: "7.1" }), undefined);
  assert.equal(link({ unitNumber: 7, section: "7.1", mufredatDurumu: "konu-tasindi" }), "7.1");
  assert.equal(link({ unitNumber: 3, section: "3.1.8" }), undefined);
  assert.equal(link({ unitNumber: 5, section: "5.1", mufredatDurumu: "ayni-konu" }), "5.1");
  assert.equal(link({ unitNumber: 6, section: "6.1", mufredatDurumu: "belirsiz" }), undefined);
});

test("other courses, institutions, and untouched units preserve the legacy mapping fallback", () => {
  const q = { unitNumber: 11, section: "11.1.1" };
  assert.equal(link(q, "auzef", "duyu-egitimi"), "11.1");
  assert.equal(link(q, "ataturk-aof"), "11.1");
  assert.equal(link({ ...q, unitNumber: 9 }), "11.1");
  assert.equal(link({ unitNumber: 11, section: "" }), undefined);
});
