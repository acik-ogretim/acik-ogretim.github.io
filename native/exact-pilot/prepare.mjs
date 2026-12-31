import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const root = resolve(here, '../..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const literal = value => JSON.stringify(value);
const check = (condition, message) => { if (!condition) throw new Error(message); };

export function loadUnit(manifest, bytes, unitNumber) {
  check(Number.isInteger(unitNumber) && unitNumber >= 1 && unitNumber <= 99, 'Invalid unit');
  const entry = manifest.uniteler.find(item => item.no === unitNumber);
  check(entry && entry.boyut === bytes.length && entry.sha256 === sha(bytes), 'Unit receipt mismatch');
  const unit = JSON.parse(bytes.toString('utf8'));
  check(unit.uni === manifest.uni && unit.ders === manifest.ders && unit.unite === unitNumber && unit.baslik === entry.baslik, 'Unit identity mismatch');
  check(unit.sorular.length === entry.soruSayisi && unit.sorular.length > 0, 'Question count mismatch');
  const ids = new Set();
  for (const q of unit.sorular) {
    check(q.id != null && !ids.has(String(q.id)), 'Duplicate question id');
    ids.add(String(q.id));
    check(typeof q.text === 'string' && q.text.trim() && q.options && typeof q.options === 'object' && !Array.isArray(q.options), 'Invalid question');
    check(Object.keys(q.options).length >= 2 && Object.values(q.options).every(v => typeof v === 'string' && v.trim()), 'Invalid options');
    check(Object.hasOwn(q.options, q.answer) && typeof q.explanation === 'string', 'Missing answer or explanation field');
  }
  check(unit.konular.length >= 2 && unit.konular.slice(0,2).every(t => typeof t.baslik === 'string' && typeof t.metin === 'string' && t.metin.trim()), 'Missing reading sample');
  return unit;
}

export function compilePilot(unit) {
  const n = unit.sorular.length;
  const lines = [
    '// Generated from the canonical verified course package. Do not edit.',
    'component StudyPilot:',
    '  state studying = false persist',
    '  state questionIndex = 0 persist',
    '  state selected = "" persist',
    '  state score = 0 persist',
    '  action readLesson:',
    '    studying = false',
    '  action startQuiz:',
    '    studying = true',
    '  action choose(key: string, correct: string):',
    '    if selected == "":',
    '      selected = key',
    '      if key == correct:',
    '        score = score + 1',
    '  action advance:',
    '    if selected != "" && questionIndex < '+n+':',
    '      questionIndex = questionIndex + 1',
    '      selected = ""',
    '  view:',
    '    main width="100%" height="100%":',
    '      scroll position="absolute" inset=0:',
    '        column padding=20 gap=16:',
    '          text "Açıköğretim" role="heading" aria-level=1 font="-exact-title1" testId="app-title"',
    '          text "Native pilot • Programlama Temelleri" color="-exact-secondary-label"',
    '          text '+literal(unit.baslik)+' role="heading" aria-level=2 testId="unit-title"',
    '          if !studying:',
    '            text "Ünite okuma örneği • İlk iki konu" color="-exact-secondary-label"',
  ];
  for(const t of unit.konular.slice(0,2)) lines.push('            text '+literal(t.baslik)+' role="heading" aria-level=3','            text '+literal(t.metin));
  lines.push('            button "11 çalışma sorusuna geç" press=startQuiz buttonStyle="filled" testId="start"'.replace('11',String(n)),
    '          if studying:',
    '            button "Okuma örneği" press=readLesson testId="reading"',
    '            progress value=questionIndex max='+n+' testId="progress"',
    '            text (questionIndex.toString() + " / '+n+'") testId="completed"',
    '            if questionIndex == '+n+':',
    '              text "Çalışma tamamlandı" role="heading" aria-level=3 testId="finished"',
    '              text (score.toString() + " doğru / '+n+'") testId="score"');
  for(const [index,q] of unit.sorular.entries()) {
    lines.push('            if questionIndex == '+index+':','              text '+literal(q.text)+' testId="question"');
    for(const [key,value] of Object.entries(q.options)) lines.push('              button '+literal(key+' · '+value)+' press=choose('+literal(key)+', '+literal(q.answer)+') disabled=(selected != "") testId='+literal('answer-'+key));
    lines.push('              if selected != "":','                text (selected == '+literal(q.answer)+' ? "Doğru!" : "Doğru cevap: '+q.answer+'") testId="feedback"','                text '+literal(q.explanation.trim() || 'Bu sorunun kaynak açıklaması henüz eklenmemiş.')+' testId="explanation"','                button "Sonraki" press=advance buttonStyle="filled" testId="next"');
  }
  const tests=['test "Opens the real unit and records an answer":','  expect text "unit-title" == '+literal(unit.baslik),'  tap "start"','  expect text "question" == '+literal(unit.sorular[0].text),'  tap '+literal('answer-'+unit.sorular[0].answer),'  expect text "feedback" == "Doğru!"','  expect disabled '+literal('answer-'+unit.sorular[0].answer),'  tap "next"','  expect text "completed" == "1 / '+n+'"','  reload','  expect text "completed" == "1 / '+n+'"'];
  return { contract: lines.join('\n')+'\n', tests: tests.join('\n')+'\n' };
}
export async function prepare(out, unitNumber=2) {
  const path = resolve(root,'public/calisma/ataturk-aof/programlama-temelleri');
  const manifest = JSON.parse(await readFile(resolve(path,'manifest.json'),'utf8'));
  const bytes = await readFile(resolve(path,'unite-'+String(unitNumber).padStart(2,'0')+'.json'));
  const unit = loadUnit(manifest, bytes, unitNumber);
  const { contract, tests } = compilePilot(unit);
  await mkdir(out,{recursive:true});
  const app={ name:'Açıköğretim Pilot', short_name:'Açıköğretim', id:'website.zeki.acikogretim.pilot', start_url:'/', display:'standalone', theme_color:'#ffffff', background_color:'#ffffff', app:{id:'website.zeki.acikogretim.pilot',name:'Açıköğretim Pilot'},host:{ios:{minimumOS:'17.0',deviceFamily:['iphone','ipad']}},deploy:{store:{ios:'0'}} };
  const receipt={ uni:manifest.uni, course:manifest.ders, unit:unitNumber, sourceSha256:sha(bytes), sourceBytes:bytes.length, sampleTopics:2, questions:unit.sorular.length, missingExplanations:unit.sorular.filter(q => !q.explanation.trim()).map(q => String(q.id)) };
  await Promise.all([writeFile(resolve(out,'app.json'),JSON.stringify(app,null,2)+'\n'),writeFile(resolve(out,'app.contract'),contract),writeFile(resolve(out,'app.test.contract'),tests),writeFile(resolve(out,'source-receipt.json'),JSON.stringify(receipt,null,2)+'\n')]);
  return receipt;
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const out=resolve(here,'.generated'); const result=await prepare(out,Number(process.argv[2]??2)); console.log(JSON.stringify({out,...result}));
}
