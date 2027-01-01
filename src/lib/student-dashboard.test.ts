import { expect, it } from "vitest";
import {mergeDashboardRows,removeCourseFavorite,type FavoriteCourse} from "./student-dashboard";
import type {Yer} from "./calisma-durumu";
const favorites:FavoriteCourse[]=[
  {id:"yabanci-dil-i",name:"Yabancı Dil I",uniId:"ataturk-aof",deptId:"a"},
  {id:"yabanci-dil-i",name:"Yabancı Dil I",uniId:"ataturk-aof",deptId:"b"},
  {id:"yabanci-dil-i",name:"Yabancı Dil I",uniId:"auzef",deptId:"ortak"},
];
const position: Yer={yol:"/ataturk-aof/a/yabanci-dil-i",ad:"Yabancı Dil I",soru:"s-1",unite:1,sira:1,uniteToplam:30,kip:"cozme",zaman:123};
const progress={ders:"ataturk-aof-yabanci-dil-i",cozulen:4,dogru:3,oran:75,ikiKez:2,tekrar:1};
it("combines favorite, position, progress and concepts in one course row while preserving university identity",()=>{
  const rows=mergeDashboardRows({universities:["ataturk-aof","auzef"],favorites,positions:{"ataturk-aof/yabanci-dil-i":position},progress:[progress],concepts:[{ders:progress.ders,sayi:5,url:"/room"}],catalog:[{key:"ataturk-aof/yabanci-dil-i",name:"Yabancı Dil I",universityShort:"ATA AÖF",url:"/ataturk-aof/a/yabanci-dil-i/"}]});
  expect(rows).toHaveLength(2);
  expect(rows[0]?.key).toBe("ataturk-aof/yabanci-dil-i");
  expect(rows[0]?.position).toEqual(position);
  expect(rows[0]?.progress).toEqual(progress);
  expect(rows[0]?.concepts?.sayi).toBe(5);
  expect(rows[1]?.key).toBe("auzef/yabanci-dil-i");
});
it("preserves progress-only, concepts-only and unmatched legacy rows without inventing a course",()=>{
  const rows=mergeDashboardRows({universities:["ataturk-aof","auzef"],favorites:[],positions:{},progress:[progress,{...progress,ders:"default-course"}],concepts:[{ders:"auzef-baska-ders",sayi:2,url:null}]});
  expect(new Set(rows.map(r=>r.key))).toEqual(new Set(["ataturk-aof/yabanci-dil-i","legacy:default-course","auzef/baska-ders"]));
  expect(rows.find(r=>r.key==="legacy:default-course")?.uniId).toBeUndefined();
});
it("removing one displayed favorite does not remove the other university's record",()=>{
  expect(removeCourseFavorite(favorites,"ataturk-aof","yabanci-dil-i")).toEqual([favorites[2]]);
});
