import type { Yer } from "./calisma-durumu";
import type { DersOzeti, KavramYildizOzeti } from "./ilerleme";

export type FavoriteCourse = { id: string; name?: string; code?: string; uniId: string; deptId: string };
export type CatalogCourse = {key: string; name: string; universityShort: string; url: string};
export type DashboardRow = {
  key: string; suffix: string; uniId?: string; courseId?: string;
  favorite?: FavoriteCourse; position?: Yer; progress?: DersOzeti; concepts?: KavramYildizOzeti; catalog?: CatalogCourse;
};

/** Storage uses uni-course; match a known university prefix instead of splitting hyphenated ids. */
function identity(suffix: string, universities: readonly string[]) {
  const uniId=[...universities].sort((a,b)=>b.length-a.length).find(u=>suffix.startsWith(u+"-"));
  const courseId=uniId ? suffix.slice(uniId.length+1) : undefined;
  return uniId && courseId ? {key:`${uniId}/${courseId}`,uniId,courseId} : {key:`legacy:${suffix}`};
}
export function mergeDashboardRows(input: {
  universities: readonly string[]; favorites: readonly FavoriteCourse[]; positions: Readonly<Record<string,Yer>>;
  progress: readonly DersOzeti[]; concepts: readonly KavramYildizOzeti[]; catalog?: readonly CatalogCourse[];
}): DashboardRow[] {
  const rows=new Map<string,DashboardRow>();
  const row=(suffix:string)=> {
    const id=identity(suffix,input.universities);
    let r=rows.get(id.key);
    if(!r){r={...id,suffix};rows.set(id.key,r)}
    return r;
  };
  for(const f of input.favorites) {
    if(!f?.uniId||!f.id||!f.deptId)continue;
    const r=row(`${f.uniId}-${f.id}`);
    r.favorite??=f;
  }
  for(const [key,position] of Object.entries(input.positions)) {
    const [uni,course]=key.split("/");
    if(uni&&course)row(`${uni}-${course}`).position=position;
  }
  for(const progress of input.progress)row(progress.ders).progress=progress;
  for(const concepts of input.concepts)row(concepts.ders).concepts=concepts;
  for(const c of input.catalog??[]) {
    if(!c?.key)continue;
    const r=rows.get(c.key);
    if(r)r.catalog=c;
  }
  return [...rows.values()].sort((a,b)=>
    Number(!!b.favorite)-Number(!!a.favorite) ||
    (b.position?.zaman??0)-(a.position?.zaman??0) ||
    (b.progress?.cozulen??0)-(a.progress?.cozulen??0) ||
    a.key.localeCompare(b.key,"tr"),
  );
}

/** Removing a displayed favorite removes duplicate program bookmarks for that same university/course only. */
export function removeCourseFavorite(favorites: readonly FavoriteCourse[], uniId:string, courseId:string): FavoriteCourse[] {
  return favorites.filter(f=>f?.uniId!==uniId||f?.id!==courseId);
}
