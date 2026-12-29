import { useState } from "react";
import { curatedModels, modelDetails, otherChatModels, validModelId, knownNonChat } from "../../lib/chat/model-catalog";
import type { ProviderId } from "../../lib/chat/providers";

export default function ModelSecici({ id, provider, model, live, onSelect }: {
  id: string; provider: ProviderId; model: string; live: readonly string[]; onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [manual, setManual] = useState("");
  const selected = curatedModels(provider);
  const details = modelDetails(provider, model);
  const others = otherChatModels(provider, live);
  const matches = others.filter((name) => name.toLowerCase().includes(query.trim().toLowerCase()));
  const curated = selected.some((item) => item.id === model);
  const muted = { color: "var(--text-color-muted)" };
  const manualValid = validModelId(manual.trim()) && !knownNonChat(manual.trim());
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label className="flex flex-col gap-1" htmlFor={id}>
        <span className="text-xs font-medium" style={muted}>Sohbet modeli</span>
        <select id={id} value={model} onChange={(event) => onSelect(event.target.value)} className="sohbet-input w-full min-w-0">
          {!curated && <option value={model}>{model} (özel seçim)</option>}
          {selected.map((item) => (
            <option key={item.id} value={item.id}>{item.label}{item.free === true ? " · Ücretsiz katman" : item.free === false ? " · Ücretli" : ""}</option>
          ))}
        </select>
      </label>
      <div className="rounded-lg border p-2 text-xs leading-relaxed break-words" style={{ borderColor: "var(--border-color)", ...muted }}>
        <div className="font-medium">{details.free === true ? "Ücretsiz katman (kota dahilinde)" : details.free === false ? "Ücretli API" : "Ücret bilgisi doğrulanmadı"}</div>
        {details.priceNote && <p className="mt-1">{details.priceNote} {provider === "openrouter" ? "" : " Tutarlar 1 milyon belirteç başına ABD dolarıdır. Hesabınızın kullanım koşulları geçerlidir."}</p>}
        {knownNonChat(model) && <p>Bu eski seçim sohbet için uygun görünmüyor. Yukarıdan bir sohbet modeli seçin.</p>}
        <a className="underline" href={details.priceUrl} target="_blank" rel="noreferrer">Resmî fiyatlar</a>
        {details.checkedAt && <span> · {details.checkedAt.split("-").reverse().join(".")} kontrolü</span>}
      </div>
      <details className="min-w-0 rounded-lg border p-2" style={{ borderColor: "var(--border-color)" }}>
        <summary className="cursor-pointer py-1 text-sm">Diğerleri ({others.length}) ve özel model</summary>
        <label className="mt-2 flex flex-col gap-1" htmlFor={id + "-other"}>
          <span className="text-xs" style={muted}>Sağlayıcının canlı listesindeki sohbet modellerini ara</span>
          <input id={id + "-other"} type="search" className="sohbet-input w-full min-w-0" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Model adı veya kimliği" />
        </label>
        <div role="status" className="mt-1 text-xs" style={muted}>
          {others.length === 0 ? "Canlı listeyi yenilemek için aşağıdaki Modelleri yenile düğmesini kullanın." : matches.length + " eşleşme"}
        </div>
        {matches.length > 0 && <ul className="mt-2 max-h-48 overflow-y-auto space-y-1">
          {matches.map((name) => <li key={name}>
            <button type="button" className="yz-btn w-full min-w-0 break-all text-left" aria-pressed={model === name} onClick={() => onSelect(name)}>{name}</button>
          </li>)}
        </ul>}
        <label className="mt-3 flex flex-col gap-1" htmlFor={id + "-manual"}>
          <span className="text-xs" style={muted}>Model kimliğini kendin gir</span>
          <input id={id + "-manual"} className="sohbet-input w-full min-w-0" value={manual} onChange={(event) => setManual(event.target.value)} spellCheck={false} autoComplete="off" placeholder="Sağlayıcının sohbet modeli kimliği" />
        </label>
        <button type="button" disabled={!manualValid} className="yz-btn mt-2 w-full" onClick={() => { onSelect(manual.trim()); setManual(""); }}>Modeli seç</button>
        {manual.trim() && !manualValid && <p className="text-xs" style={muted}>Geçerli bir sohbet modeli kimliği girin; ses, görsel ve benzeri özel modeller uygun değildir.</p>}
      </details>
    </div>
  );
}
