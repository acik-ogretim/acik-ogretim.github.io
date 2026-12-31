import type { Department } from "./types";

type ProgramMode = "Açık öğretim" | "Uzaktan öğretim";
export type ProgramVariant = { department: Department; mode: ProgramMode };
export type ProgramFamily = Department & { variants: ProgramVariant[]; searchNames: string[] };

// Audited source identities, not title similarity. These pairs have distinct curricula.
// IDs and source codes are retained; this is only a navigation projection.
const AUZEF_FAMILIES = [
  { degree: "onlisans", duration: 4, ids: [["cocuk-gelisimi-onlisans","15370"],["cocuk-gelisimi-onlisans-uzaktan","543"]] },
  { degree: "lisans", duration: 8, ids: [["iktisat","1268"],["iktisat-uzaktan","8726"]] },
  { degree: "lisans", duration: 8, ids: [["isletme","1269"],["isletme-uzaktan","8730"]] },
] as const;

export function programFamilies(uniId: string, departments: readonly Department[]): ProgramFamily[] {
  const byId = new Map(departments.map(d => [d.id,d]));
  const grouped = new Map<string,ProgramFamily>();
  const hidden = new Set<string>();
  if (uniId === "auzef") for (const f of AUZEF_FAMILIES) {
    const [first,second] = f.ids;
    const a = byId.get(first[0]), b = byId.get(second[0]);
    if (!a || !b || a.code !== first[1] || b.code !== second[1] ||
        a.degree !== f.degree || b.degree !== f.degree || a.duration !== f.duration || b.duration !== f.duration) continue;
    const variants: ProgramVariant[] = [{department:a,mode:"Açık öğretim"},{department:b,mode:"Uzaktan öğretim"}];
    grouped.set(a.id,{...a,active:variants.some(v=>v.department.active!==false),variants,searchNames:[a.name,b.name,...variants.map(v=>v.mode),a.code,b.code]});
    hidden.add(b.id);
  }
  return departments.flatMap(d => hidden.has(d.id) ? [] : [grouped.get(d.id) ?? {...d,variants:[],searchNames:[d.name]}]);
}

export function programFamilyOf(uniId: string, departments: readonly Department[], departmentId: string): ProgramFamily | undefined {
  return programFamilies(uniId,departments).find(d=>d.id===departmentId||d.variants.some(v=>v.department.id===departmentId));
}
