import { expect, it } from "vitest";
import { courseCatalogSearchRows, type CourseCatalogEntry } from "./course-catalog-search";
const base: CourseCatalogEntry={key:"u/giris",name:"Girişimcilik",code:"GIR1",semester:1,universityShort:"ATA AÖF",department:"Çocuk Gelişimi",departmentId:"cocuk",programId:"cocuk",degree:"Ön Lisans",url:"/u/cocuk/giris/"};
it("shows actual degree for a single program",()=>{expect(courseCatalogSearchRows([base])[0]?.meta).toBe("ATA AÖF · Çocuk Gelişimi · Ön Lisans · 1. dönem")});
it("shows shared course without falsely assigning one department",()=>{const [r]=courseCatalogSearchRows([base,{...base,department:"İşletme",departmentId:"isletme",programId:"isletme",degree:"Lisans",semester:3}]);expect(r?.meta).toBe("ATA AÖF · Ortak ders · 2 program · Ön Lisans / Lisans");expect(r?.n).toContain("isletme");});
it("retains one program family and distinguishes other canonical identifiers",()=>{const rows=courseCatalogSearchRows([base,{...base,departmentId:"uzaktan",programId:"cocuk"},{...base,key:"other/giris"}]);expect(rows).toHaveLength(2);expect(rows[0]?.meta).not.toContain("2 program");});
