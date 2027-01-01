import { expect, it } from "vitest";
import { groupRoomCards, roomAssetCounts, type RoomCard } from "./room-directory";
const card: RoomCard = {uniId:"ata",university:"Atatürk",programId:"ortak",program:"Ortak dersler",degree:"",courseId:"yabanci-dil",courseName:"Yabancı Dil",additionalPrograms:12,path:"/ata/ortak/yabanci-dil/calisma/",video:1,audio:2,topics:6};
it("deduplicates the canonical shared room but keeps the same course name across universities", () => {
  const groups=groupRoomCards([card,{...card,programId:"x",program:"Başka program"},{...card,uniId:"auzef",university:"İstanbul",path:"/auzef/ortak/yabanci-dil/calisma/"}]);
  expect(groups).toHaveLength(2);
  expect(groups.map(g=>g.count)).toEqual([1,1]);
  expect(groups[0]?.programs[0]?.id).toBe("ortak");
  expect(groups[0]?.programs[0]?.rooms[0]?.path).toBe(card.path);
});
it("keeps program hierarchy and course semester order", () => {
  const groups=groupRoomCards([card,{...card,programId:"tasarim",program:"Görsel İletişim",degree:"Lisans",courseId:"t2",courseName:"A",semester:2},{...card,programId:"tasarim",program:"Görsel İletişim",degree:"Lisans",courseId:"t1",courseName:"Z",semester:1}]);
  expect(groups[0]?.programs.map(p=>p.id)).toEqual(["ortak","tasarim"]);
  expect(groups[0]?.programs[1]?.rooms.map(r=>r.courseId)).toEqual(["t1","t2"]);
});
it("does not mislabel audio as video and deduplicates actual media source", () => {
  expect(roomAssetCounts({uni:"ata",ders:"x",konuSayisi:8,medyalar:[{tur:"youtube",kaynak:"a"},{tur:"youtube",kaynak:"a"},{tur:"ses",kaynak:"b"},{tur:"ses",kaynak:"c"}]})).toEqual({video:1,audio:2,topics:8});
});
