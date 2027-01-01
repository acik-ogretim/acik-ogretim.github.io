// Capacitor 8.7.2 pinned official SPM template: avoid editing random Xcode paths/IDs.
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
const root="ios/App/App";
async function replaceOnce(file,before,after){
  const data=await readFile(file,"utf8");
  if(data.split(before).length!==2) throw new Error("Unexpected pinned template: "+file);
  await writeFile(file,data.replace(before,after));
}
const swift=(await readdir("ios-src")).filter(f=>f.endsWith(".swift")).sort();
const appended=await Promise.all(swift.map(f=>readFile(path.join("ios-src",f),"utf8")));
const delegate=path.join(root,"AppDelegate.swift");
const before=await readFile(delegate,"utf8");
if(before.includes("class PortalBridgeViewController"))throw new Error("Already configured");
await writeFile(delegate,before+"\n"+appended.join("\n"));
await replaceOnce(path.join(root,"SceneDelegate.swift"),"window?.rootViewController = CAPBridgeViewController()","window?.rootViewController = PortalBridgeViewController()");
await replaceOnce(path.join(root,"Base.lproj/Main.storyboard"),'customClass="CAPBridgeViewController" customModule="Capacitor"','customClass="PortalBridgeViewController" customModule="App"');
const js=await readFile(path.join(root,"public/native-bridge.js"),"utf8");
if(!js.length)throw new Error("Missing native bridge bundle");
console.log("Pinned iOS template configured, native Swift sources:",swift.length);
