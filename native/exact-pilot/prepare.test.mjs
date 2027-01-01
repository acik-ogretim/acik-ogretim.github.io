import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { root, loadUnit, compilePilot } from './prepare.mjs';
const dir=resolve(root,'public/calisma/ataturk-aof/programlama-temelleri');
const manifest=JSON.parse(await readFile(resolve(dir,'manifest.json'),'utf8'));
const bytes=await readFile(resolve(dir,'unite-02.json'));
const unit=loadUnit(manifest,bytes,2);
function changed(mutator){const d=JSON.parse(bytes);mutator(d);const b=Buffer.from(JSON.stringify(d));const m=structuredClone(manifest);const e=m.uniteler.find(x=>x.no===2);e.boyut=b.length;e.sha256=createHash('sha256').update(b).digest('hex');return [m,b];}
test('canonical receipt and exact verified unit-2 question/answer identities', async () => {
  assert.deepEqual(unit.sorular.map(q => [q.id, q.answer]), [['415643','B'],['415644','A'],['415645','D'],['415646','E'],['415647','A'],['415649','A'],['415650','C'],['415652','C'],['s-7fc68af0d78e','B']]);
  assert.equal(unit.baslik, 'Algoritmalar ve Akış Diyagramları');
  // The verified question-bank alignment moved these two, rather than losing them.
  for (const [number, id, answer] of [[5,'s-1af282e95e79','B'],[6,'415648','C']]) {
    const moved = loadUnit(manifest, await readFile(resolve(dir, `unite-0${number}.json`)), number);
    assert.equal(moved.sorular.filter(q => q.id === id && q.answer === answer).length, 1);
  }
});
test('modified bytes refused',()=>assert.throws(()=>loadUnit(manifest,Buffer.concat([bytes,Buffer.from(' ')]),2),/receipt/));
test('wrong unit refused even with matching receipt',()=>assert.throws(()=>loadUnit(...changed(d=>{d.unite=3}),2),/identity/));
test('duplicate question ids refused',()=>assert.throws(()=>loadUnit(...changed(d=>{d.sorular[1].id=d.sorular[0].id}),2),/Duplicate/));
test('incorrect answer key refused',()=>assert.throws(()=>loadUnit(...changed(d=>{d.sorular[0].answer='Z'}),2),/Missing answer/));
test('all actual options rendered; persistent progress and double answer guard',()=>{const {contract,tests}=compilePilot(unit);for(const q of unit.sorular){assert.ok(contract.includes(JSON.stringify(q.text)));for(const [k,v] of Object.entries(q.options))assert.ok(contract.includes(JSON.stringify(k+' · '+v)));}assert.match(contract,/state questionIndex = 0 persist/);assert.match(contract,/if selected == ""/);assert.match(tests,/reload/);});

test('missing explanations are reported honestly, not invented',()=>{const missing=unit.sorular.filter(q=>!q.explanation.trim());assert.equal(missing.length,4);assert.ok(compilePilot(unit).contract.includes('Bu sorunun kaynak açıklaması henüz eklenmemiş.'));});

test('manual unsigned CI binds both binaries to the same pinned target and allows cold compilation', async () => {
  const workflow = await readFile(resolve(root, '.github/workflows/native-exact-pilot.yml'), 'utf8');
  assert.match(workflow, /on:\n  workflow_dispatch:/);
  assert.match(workflow, /runs-on: xcode-27/);
  assert.match(workflow, /timeout-minutes: 150/);
  assert.match(workflow, /ref: 842725f1227875679d93fb16b789c4bc42624f7a/);
  assert.match(workflow, /rustup target add --toolchain 1\.100\.1 aarch64-apple-ios/);
  assert.match(workflow, /cargo build --locked --release -p exact-cli -p exact-apple-tool --bin exact --bin exact-apple-tool/);
  assert.match(workflow, /CARGO_TARGET_DIR="\$RUNNER_TEMP\/exact-target"/);
  assert.match(workflow, /"\$CARGO_TARGET_DIR\/release\/exact-apple-tool" pack-dev-device/);
  assert.doesNotMatch(workflow, /cargo install|cargo run/);
  assert.match(workflow, /exact build ios --profile app-drop --unsigned --host-pack/);
});

test('pinned Xcode and bridge probe precede expensive compiler and device-pack steps', async () => {
  const workflow = await readFile(resolve(root, '.github/workflows/native-exact-pilot.yml'), 'utf8');
  assert.ok(workflow.includes('DEVELOPER_DIR: /Applications/Xcode_27.2.app/Contents/Developer'));
  assert.ok(workflow.includes("grep -Fx 'Xcode 27.2'"));
  assert.ok(workflow.includes('-import-objc-header "$probe/Bridge.h"'));
  assert.ok(workflow.includes('test -s "$probe/Probe.o"'));
  const ordered = ['Verify pinned Apple toolchain', 'Bootstrap pinned compiler', 'Native contract preflight', 'Build pinned unsigned device host pack', 'Native compiler and unsigned iOS build'].map(name => workflow.indexOf(name));
  assert.ok(ordered.every((index, i) => index >= 0 && (i === 0 || index > ordered[i - 1])));
});

test('UIKit SDK preflight checks the actual API members that broke the prior host pack', async () => {
  const workflow = await readFile(resolve(root, '.github/workflows/native-exact-pilot.yml'), 'utf8');
  for (const member of ['isCollapsedByDefault', 'prominentTabIdentifier', 'preferredPlacement', 'visibilityPriority', 'axisBehavior']) {
    assert.ok(workflow.includes(member), member);
  }
  assert.ok(workflow.includes("= '27.2'"));
  assert.ok(workflow.includes('test -s "$probe/UIKitProbe.o"'));
  assert.ok(workflow.indexOf('UIKitProbe.o') < workflow.indexOf('Bootstrap pinned compiler'));
  assert.doesNotMatch(workflow, /xcode-27-xlarge|xcode-install|xcodes install/);
});

test('locked iOS target dependencies are fetched before the offline device host pack', async () => {
  const workflow = await readFile(resolve(root, '.github/workflows/native-exact-pilot.yml'), 'utf8');
  const fetchTarget = workflow.indexOf('cargo fetch --locked --target aarch64-apple-ios');
  const offlineVerify = workflow.indexOf('cargo fetch --locked --offline --target aarch64-apple-ios');
  const devicePack = workflow.indexOf('"$CARGO_TARGET_DIR/release/exact-apple-tool" pack-dev-device');
  assert.ok(fetchTarget > workflow.indexOf('rustup target add --toolchain 1.100.1 aarch64-apple-ios'));
  assert.ok(offlineVerify > fetchTarget && devicePack > offlineVerify);
  assert.doesNotMatch(workflow, /cargo update|cargo fetch --target/);
});
