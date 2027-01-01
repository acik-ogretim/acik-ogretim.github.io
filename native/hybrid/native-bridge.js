import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Haptics, NotificationType } from "@capacitor/haptics";
import { Network } from "@capacitor/network";
import { Share } from "@capacitor/share";
import { packagePort } from "./package-port.js";
const nativeStore = registerPlugin("PortalStore");
/* Loaded at document start only inside the installed app; ordinary web and PWA builds are unchanged. */
(() => {
  const plugin = () => Capacitor.isNativePlatform() ? nativeStore : null;
  const canonical = value => {
    try {
      const url = new URL(value, location.href);
      const here = new URL(location.href);
      return ((url.protocol === here.protocol && url.host === here.host) || url.origin === "https://acik-ogretim.github.io") ? url : null;
    } catch { return null; }
  };
  document.addEventListener("click", async event => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || event.defaultPrevented || event.button !== 0 || link.target === "_blank" || link.hasAttribute("download") || !plugin()) return;
    const url = canonical(link.href);
    if (!url || /\.(?!html$)[a-z0-9]+$/i.test(url.pathname) || url.hash && url.pathname === location.pathname && url.search === location.search) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    try {
      await plugin().prepare({path:url.pathname});
      location.assign(url.pathname + url.search + url.hash);
    } catch {
      // The local route remains the same; use the portal's real offline page when not downloaded.
      location.assign("/offline/");
    }
  }, true);
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = canonical(typeof input === "string" || input instanceof URL ? input : input.url);
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const native = plugin();
    if (!native || !url || method.toUpperCase() !== "GET" || !/\.(?:json|webp|png|svg|jpg|jpeg|woff2?)$/i.test(url.pathname)) return originalFetch(input,init);
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    if(signal?.aborted) throw new DOMException("Aborted","AbortError");
    const response = await native.read({path:url.pathname});
    if(signal?.aborted) throw new DOMException("Aborted","AbortError");
    const bytes=Uint8Array.from(atob(response.base64), c=>c.charCodeAt(0));
    return new Response(bytes,{status:200,headers:{"Content-Type":response.mime}});
  };
  // Shared UI calls these explicit capabilities; nothing vibrates or shares without user interaction.
  window.AONative = Object.freeze({
    isNative: () => Capacitor.isNativePlatform(),
    offline: packagePort(nativeStore, detail=>window.dispatchEvent(new CustomEvent("cevrimdisi:ilerleme",{detail})),()=>document.visibilityState==="visible"),
    setHaptics: enabled => localStorage.setItem("ao-native-haptics",enabled ? "1" : "0"),
    haptic: async correct => { if(localStorage.getItem("ao-native-haptics")==="1") await Haptics.notification({type:correct ? NotificationType.Success : NotificationType.Error}); },
    networkStatus: () => Network.getStatus(),
    shareCourse: async value => { const url=canonical(value);if(!url)throw new Error("Portal address required");return Share.share({url:"https://acik-ogretim.github.io"+url.pathname+url.search+url.hash}); }
  });
  if(Capacitor.isNativePlatform()){
    App.addListener("appStateChange", state=>window.dispatchEvent(new CustomEvent("ao-native-app-state",{detail:state})));
    Network.addListener("networkStatusChange", state=>window.dispatchEvent(new CustomEvent("ao-native-network",{detail:state})));
  }
  document.addEventListener("error", async event=>{
    const img=event.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.aoNativeRetried || !plugin()) return;
    const url=canonical(img.currentSrc||img.src);
    if(!url)return;
    img.dataset.aoNativeRetried="1";
    try { await plugin().prepare({path:url.pathname}); img.src=url.pathname+"?ao-native=1"; } catch { /* Keep existing missing-image handling. */ }
  }, true);
})();
