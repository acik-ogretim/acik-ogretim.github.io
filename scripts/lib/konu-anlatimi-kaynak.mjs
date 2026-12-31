import { createHash } from "node:crypto";
export function topicSource(topic) {
  const title = String(topic.baslik ?? "").normalize("NFC").trim();
  const book = String(topic.metin ?? "").normalize("NFC").replace(/\r\n?/g, "\n").trim();
  return {v:1,title,bookSha256:createHash("sha256").update(book,"utf8").digest("hex")};
}
// Legacy entries stay visible; review only weak lexical grounding, not a correctness verdict.
export function writtenTopic(record,topic) {
  const text=record?.[topic.no];
  if(typeof text!=="string"||!text.trim())return {status:"missing"};
  const expected=record._provenance?.[topic.no];
  if(expected){
    const actual=topicSource(topic);
    if(expected.v!==actual.v||expected.title!==actual.title||expected.bookSha256!==actual.bookSha256)
      return {status:"stale",reason:"source identity changed"};
    return {status:"verified",text};
  }
  const words=s=>String(s??"").toLocaleLowerCase("tr").match(/\p{L}{5,}/gu)??[];
  const titleWords=words(topic.baslik);
  const textWords=words(text), bookWords=words(topic.metin);
  const bookSet=new Set(bookWords), textSet=new Set(textWords);
  const overlap=[...textSet].filter(w=>bookSet.has(w)).length/Math.max(1,textSet.size);
  const titleHit=titleWords.some(w=>textWords.some(t=>t.startsWith(w.slice(0,5))));
  const review=bookWords.length>=25&&textWords.length>=15&&(!titleHit||overlap<0.20);
  return {status:review?"legacy-review":"legacy",text};
}
