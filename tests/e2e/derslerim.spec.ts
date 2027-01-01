import { expect, test } from "@playwright/test";

test("one learner dashboard preserves records and combines progress at phone widths", async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.addInitScript(() => {
    if(sessionStorage.getItem("dashboard-fixture"))return;
    sessionStorage.setItem("dashboard-fixture","1");
    const put=(key:string,value:unknown)=>localStorage.setItem(key,JSON.stringify(value));
    put("favorite-courses",[
      {uniId:"ataturk-aof",deptId:"bilgi-yonetimi",id:"programlama-temelleri",name:"Programlama Temelleri"},
      {uniId:"ataturk-aof",deptId:"grafik-sanatlar",id:"programlama-temelleri",name:"Programlama Temelleri"},
      {uniId:"auzef",deptId:"cocuk-gelisimi",id:"anne-baba-egitimi",name:"Anne Baba Eğitimi"},
    ]);
    put("favorite-departments",["ataturk-aof/bilgi-yonetimi","auzef/cocuk-gelisimi"]);
    put("quiz-progress-ataturk-aof-programlama-temelleri",{a:[true,true],b:[false,true],c:[false],d:[true,true]});
    put("quiz-progress-auzef-anne-baba-egitimi",{x:[true,true],y:[false],z:[true]});
    put("quiz-progress-default-course",{old:[false]});
    put("kaldigin-yer",{surum:2,dersler:{"ataturk-aof/programlama-temelleri":{yol:"/ataturk-aof/bilgi-yonetimi/programlama-temelleri",ad:"Programlama Temelleri",soru:"fixture-1",unite:3,sira:5,uniteToplam:20,kip:"cozme",zaman:100}}});
    put("yildizli-kavramlar-ataturk-aof-programlama-temelleri",[{terim:"Fonksiyon",konu:"3.1",zaman:1},{terim:"Döngü",konu:"3.2",zaman:2}]);
  });
  await page.goto("/derslerim/");
  const deny=page.locator("[data-analytics-deny]");
  if(await deny.isVisible())await deny.click();
  await expect(page.locator("[data-olcu]")).toHaveText(["8","%63","3","4"]);
  await expect(page.locator(".student-metrics > div > span:last-child")).toHaveText(["Çözülen soru","Son denemede doğru","Üst üste iki kez doğru","Tekrar gereken"]);
  const hero = page.locator('[data-course-row="ataturk-aof/programlama-temelleri"]');
  await expect(hero.locator(".student-position")).toHaveText(/Ünite 3.*Soru 5 \/ 20.*Devam et/);
  await expect(hero.getByRole("progressbar")).toHaveAttribute("aria-label","Son denemede doğru oranı");
  await hero.locator("summary").click();
  await expect(hero.getByRole("link",{name:"Programlama Temelleri: 2 yıldızlı kavram"})).toBeVisible();
  await hero.locator("summary").click();
  await expect(page.locator("#liste .liste-baslik")).toHaveText(["Programlama Temelleri","Anne Baba Eğitimi"]);
  await expect(page.locator(".student-legacy summary")).toHaveText("Eski kayıtlar · 1 soru");
  await page.locator(".student-legacy summary").click();
  await expect(page.locator(".student-legacy")).toContainText("1 tekrar gereken");
  await page.locator(".student-legacy summary").click();
  expect(await hero.locator(".student-continue-label").evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await expect(page.locator(".sekme-cubugu .sekme-ad")).toHaveText(["Ana sayfa","Derslerim","Ara","Ayarlar"]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  await page.setViewportSize({width:430,height:932});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  const lastAction=page.locator(".student-tools a").last();
  await lastAction.evaluate(el=>el.scrollIntoView({block:"end"}));
  await expect.poll(()=>lastAction.evaluate(el=>el.getBoundingClientRect().bottom <= document.querySelector(".sekme-cubugu")!.getBoundingClientRect().top+1)).toBe(true);
  await page.locator("#duzenle").click();
  await page.getByRole("button",{name:"Programlama Temelleri yıldızını kaldır"}).click();
  const stored=await page.evaluate(()=>({
    favorites:JSON.parse(localStorage.getItem("favorite-courses")??"[]"),
    progress:JSON.parse(localStorage.getItem("quiz-progress-ataturk-aof-programlama-temelleri")??"{}"),
    concepts:JSON.parse(localStorage.getItem("yildizli-kavramlar-ataturk-aof-programlama-temelleri")??"[]"),
    position:JSON.parse(localStorage.getItem("kaldigin-yer")??"{}"),
  }));
  expect(stored.favorites).toHaveLength(1);
  expect(Object.keys(stored.progress)).toHaveLength(4);
  expect(stored.concepts).toHaveLength(2);
  expect(stored.position.dersler["ataturk-aof/programlama-temelleri"]).toBeDefined();
  await expect(page.locator("#liste .liste-baslik").filter({hasText:"Programlama Temelleri"})).toHaveCount(1);
  await page.goto("/ilerleme/");
  await expect(page).toHaveURL(/\/derslerim\/?$/);
  await expect(page.locator("h1").first()).toHaveText("Derslerim");
});


test("university favorite is one button inside each card and the detail shares its state", async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  const deny=page.locator("[data-analytics-deny]");
  if(await deny.isVisible())await deny.click();
  const star=page.locator('#universities button[data-uni-favori="auzef"]');
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed","true");
  expect(await star.evaluate(el=>el.closest("a")===null)).toBe(true);
  await expect(page.locator("#universities [data-uni-sirala] > [data-uni-sira]").first()).toHaveAttribute("data-uni-sira","auzef");
  await page.goto("/auzef/");
  const detail=page.locator('button[data-uni-favori="auzef"]');
  await expect(detail).toHaveAttribute("aria-pressed","true");
  await detail.click();
  await expect(detail).toHaveAttribute("aria-pressed","false");
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("favorite-universities")??"[]"))).toEqual([]);
});
