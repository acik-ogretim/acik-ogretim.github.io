import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { programFamilies, programFamilyOf } from "./program-families";
import type { University } from "./types";

const catalog=JSON.parse(readFileSync(new URL("../../data/universities.json",import.meta.url),"utf8")) as University[];
const auzef=catalog.find(u=>u.id==="auzef")!;
const children=["cocuk-gelisimi-onlisans","cocuk-gelisimi-onlisans-uzaktan"];

describe("program family presentation",()=>{
 it("groups exactly three audited pairs; every raw program remains reachable",()=>{
   const before=structuredClone(auzef.departments);
   const families=programFamilies("auzef",auzef.departments);
   expect(families.length).toBe(auzef.departments.length-3);
   expect(families.filter(f=>f.variants.length).map(f=>f.id).sort()).toEqual(["cocuk-gelisimi-onlisans","iktisat","isletme"]);
   expect(families.flatMap(f=>f.variants.length?f.variants.map(v=>v.department.id):[f.id]).sort()).toEqual(auzef.departments.map(d=>d.id).sort());
   expect(auzef.departments).toEqual(before);
   expect(families.find(f=>f.id==="cocuk-gelisimi")?.variants).toEqual([]);
 });
 it("keeps code, degree, passive status and actual curriculum URLs per variant",()=>{
   const family=programFamilyOf("auzef",auzef.departments,children[1]!)!;
   expect(family.id).toBe(children[0]);
   expect(family.degree).toBe("onlisans");
   expect(family.variants.map(v=>[v.department.id,v.department.code,v.department.active])).toEqual([[children[0],"15370",false],[children[1],"543",false]]);
   expect(family.variants.map(v=>v.department.curriculumUrl)).toHaveLength(2);
   expect(family.variants[0]!.department.curriculumUrl).toContain("id=15370");
   expect(family.variants[1]!.department.curriculumUrl).toContain("id=543");
   const economics=programFamilyOf("auzef",auzef.departments,"iktisat-uzaktan")!;
   expect(economics.active).toBe(true);
   expect(economics.variants.map(v=>v.department.active)).toEqual([true,false]);
 });
 it("does not collapse same title in another university or a changed/missing source identity",()=>{
   for(const uni of catalog.filter(u=>u.id!=="auzef")) expect(programFamilies(uni.id,uni.departments)).toHaveLength(uni.departments.length);
   const drifted=auzef.departments.map(d=>d.id===children[1]?{...d,code:"NEW"}:d);
   expect(programFamilies("auzef",drifted)).toHaveLength(drifted.length-2);
   expect(programFamilies("auzef",auzef.departments.filter(d=>d.id!==children[0])).find(f=>f.id===children[1])?.variants).toEqual([]);
 });
})
