import { describe, expect, it, vi } from "vitest";
import { ilerlemeEsitle, ilerlemeKayitlari, type IlerlemeDeposu, type IlerlemeTasiyici, type Kayitlar, type UzakIlerleme, type YerelIlerleme } from "./ilerleme-esitleme";

const kapsam = { dersler: new Set(["auzef/anatomi", "ataturk-aof/programlama-temelleri"]), universiteler: new Set(["auzef", "ataturk-aof"]) };
const k = "cevaplar-auzef-anatomi";
const cevap = (zaman: number, secim = "A") => ({ secim, dogru: secim === "A", zaman });
const metin = (c: Record<string, ReturnType<typeof cevap>>) => JSON.stringify({ surum: 1, cevaplar: c });
const kayit = (c: Record<string, ReturnType<typeof cevap>>): Kayitlar => ({ [k]: metin(c) });
const oturum = (hesap = "a") => ({ hesap, izin: true as const, gecerli: () => true });
let fixtureNum = 0;
function fixture() {
  const device = ++fixtureNum;
  const accounts = new Map<string,YerelIlerleme>();
  const remote = new Map<string,UzakIlerleme>();
  const receipts = new Map<string, { kabul: boolean; uzak: UzakIlerleme }>();
  let id = 0;
  const make = () => "receipt-"+device+"-"+(++id);
  const init = (h: string): YerelIlerleme => accounts.get(h) ?? { revizyon: 0, kayitlar: {}, taban: null, bekleyen: null };
  const get = (h: string): UzakIlerleme => remote.get(h) ?? { hesap: h, surum: null, kayitlar: {} };
  const depo: IlerlemeDeposu = { oku: async h => structuredClone(init(h)), degistir: async (h,r,n) => {
    if (init(h).revizyon !== r) return false;
    accounts.set(h, structuredClone(n)); return true;
  } };
  const transport: IlerlemeTasiyici = { oku: vi.fn(async h => structuredClone(get(h))), yaz: vi.fn(async (h,b) => {
    const receipt = h+"/"+b.makbuz;
    if (receipts.has(receipt)) return structuredClone(receipts.get(receipt)!);
    const current = get(h);
    const accepted = current.surum === b.tabanSurum;
    const u = accepted ? { hesap: h, surum: make(), kayitlar: b.kayitlar } : current;
    if (accepted) remote.set(h,structuredClone(u));
    const response = { kabul:accepted, uzak:u };
    receipts.set(receipt,structuredClone(response));
    return response;
  }) };
  const edit = (h: string, data: Kayitlar) => { const d=init(h); accounts.set(h, {...d,revizyon:d.revizyon+1,kayitlar:data}); };
  const run = (o=oturum(), t=transport, d=depo) => ilerlemeEsitle(o,kapsam,d,t,make);
  return { accounts, remote, receipts, depo, transport, edit, run, init, get };
}
describe("opt-in account progress sync", () => {
  it("never reads storage or transport as a guest or expired session", async () => {
    const f=fixture(); const depo={...f.depo,oku:vi.fn(f.depo.oku)};
    await expect(ilerlemeEsitle(null,kapsam,depo,f.transport,()=> "id")).resolves.toBe("misafir");
    await expect(f.run({...oturum(),gecerli:()=>false},f.transport,depo)).resolves.toBe("misafir");
    expect(depo.oku).not.toHaveBeenCalled(); expect(f.transport.oku).not.toHaveBeenCalled(); expect(f.transport.yaz).not.toHaveBeenCalled();
  });
  it("exports only actual progress from the canonical catalog, never chat, provider keys or settings", () => {
    const all = new Map(Object.entries({...kayit({q:cevap(1)}),"favorite-universities":'["auzef"]',"quiz-progress-auzef-anatomi":'{"q":[true]}',"quiz-progress-default-course":'{"q":[true]}',"sohbet-gecmis":"secret","provider-api-key":"secret","google-esitleme-token":"secret","quiz-settings":"secret","cevaplar-fake":"secret","favorite-arbitrary":"secret"}));
    const d={length:all.size,key:(i:number)=>[...all.keys()][i]??null,getItem:(key:string)=>all.get(key)??null};
    expect(Object.keys(ilerlemeKayitlari(d,kapsam))).toEqual([k,"favorite-universities","quiz-progress-auzef-anatomi"].sort());
  });
  it("durably preserves the receipt and local edits when server commits before timeout", async () => {
    const f=fixture(); f.edit("a",kayit({q:cevap(1)}));
    const interrupted={...f.transport,yaz:vi.fn(async (...args:Parameters<IlerlemeTasiyici["yaz"]>) => {await f.transport.yaz(...args); throw new Error("offline");})};
    await expect(f.run(oturum(),interrupted)).rejects.toThrow("offline");
    const pending=f.init("a").bekleyen!; expect(pending.makbuz).toBeTruthy();
    f.edit("a",kayit({q:cevap(1),q2:cevap(2)}));
    await expect(f.run()).resolves.toBe("esitlendi");
    expect(f.transport.yaz).toHaveBeenCalledWith("a",pending);
    expect(f.get("a").kayitlar).toEqual(kayit({q:cevap(1),q2:cevap(2)}));
    expect(f.init("a").bekleyen).toBeNull(); expect(f.receipts.size).toBe(2);
  });
  it("merges concurrent devices from shared base, preserving new answers and a newer answer", async () => {
    const f=fixture(); f.edit("a",kayit({q:cevap(1),remove:cevap(1)})); await f.run();
    const other=fixture(); other.remote.set("a",f.get("a")); await other.run();
    f.edit("a",kayit({q:cevap(3,"B"),left:cevap(3)})); await f.run();
    other.edit("a",kayit({q:cevap(2),remove:cevap(1),right:cevap(2)}));
    // First pull sees stale revision; CAS detects another device's committed state.
    const stale=other.get("a"); const t={oku:async()=>stale,yaz:f.transport.yaz};
    await expect(other.run(oturum(),t)).resolves.toBe("esitlendi");
    expect(JSON.parse(f.get("a").kayitlar[k]).cevaplar).toEqual({q:cevap(3,"B"),left:cevap(3),right:cevap(2)});
  });
  it("replays the same receipt after a local edit wins the in-flight CAS", async () => {
    const f=fixture(); f.edit("a",kayit({q:cevap(1)})); let edited=false;
    const t={...f.transport,yaz:async (...args:Parameters<IlerlemeTasiyici["yaz"]>) => {
      const result=await f.transport.yaz(...args);
      if (!edited) { edited=true; f.edit("a",kayit({q:cevap(1),later:cevap(9)})); }
      return result;
    }};
    await expect(f.run(oturum(),t)).resolves.toBe("esitlendi");
    expect(f.get("a").kayitlar).toEqual(kayit({q:cevap(1),later:cevap(9)}));
    expect(f.receipts.size).toBe(2);
    expect(f.transport.yaz).toHaveBeenCalledTimes(3);
  });
  it("rejects malformed/secret/other-account remote data without overwriting progress", async () => {
    const f=fixture(); f.edit("a",kayit({q:cevap(1)}));
    for(const bad of [
      {hesap:"b",surum:"x",kayitlar:{}},
      {hesap:"a",surum:"x",kayitlar:{"provider-api-key":"secret"}},
      {hesap:"a",surum:"x",kayitlar:{[k]:'{"surum":1,"cevaplar":{"q":{"secim":"F","dogru":true,"zaman":1}}}'}},
    ]) await expect(f.run(oturum(),{...f.transport,oku:async()=>bad})).rejects.toThrow();
    expect(f.init("a").kayitlar).toEqual(kayit({q:cevap(1)})); expect(f.transport.yaz).not.toHaveBeenCalled();
  });
  it("isolates account caches and refuses to upload after the user changes account", async () => {
    const f=fixture(); f.edit("a",kayit({q:cevap(1)})); f.edit("b",kayit({b:cevap(2)}));
    let active=true;
    const t={...f.transport,oku:async()=>{active=false;return f.get("a");}};
    await expect(f.run({...oturum(),gecerli:()=>active},t)).resolves.toBe("bekliyor");
    expect(f.transport.yaz).not.toHaveBeenCalled();
    await f.run(oturum("b"));
    expect(f.get("b").kayitlar).toEqual(kayit({b:cevap(2)})); expect(f.get("a").kayitlar).toEqual({});
    expect(f.init("a").kayitlar).toEqual(kayit({q:cevap(1)}));
  });
});
