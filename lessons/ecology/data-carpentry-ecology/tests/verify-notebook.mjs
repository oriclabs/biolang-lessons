// Run every notebook cell in the actual Studio WASM runtime, then check geometry.
// node tests/verify-notebook.mjs [runtime-directory] [optional-output-directory]
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join,basename} from 'node:path';
import {pathToFileURL} from 'node:url';

const lesson=resolve(import.meta.dirname,'..');
const runtime=resolve(process.argv[2] || resolve(import.meta.dirname,'../../../../../biolang-studio/public/runtime'));
const output=process.argv[3] && resolve(process.argv[3]);
if(output) mkdirSync(output,{recursive:true});
const csv=readFileSync(join(lesson,'surveys_complete_77_89.csv'));
assert.equal(createHash('sha256').update(csv).digest('hex'),'5f55b7670b9ee155021fa4e31bf92976fe66ffec9ef83b7b50a6c921d50e766a');
assert.equal(csv.length,1206176);
globalThis.window={__blFetch:{sync:requested=>basename(requested)==='surveys_complete_77_89.csv' ? csv.toString('utf8') : 'ERROR:Unexpected input '+requested}};
const wasm=await import(pathToFileURL(join(runtime,'bl_wasm.js')));
const core=wasm.initSync({module:readFileSync(join(runtime,'bl_wasm_bg.wasm'))});
wasm.init();
const notebook=readFileSync(join(lesson,'lesson.bln'),'utf8');
const figures=JSON.parse(readFileSync(join(import.meta.dirname,'figures.json'),'utf8'));
assert.deepEqual([...notebook.matchAll(/<!-- source-figure: ([\w-]+) -->/g)].map(m=>m[1]),figures.map(f=>f.id));
assert.equal(figures.length,32);
assert.doesNotMatch(notebook,/!\[[^\]]*\]\(|<image\b|data:image\//i,'no copied or embedded source images');
assert.doesNotMatch(notebook,/ecology_plot|fn dc_|<svg\b/,'plotting belongs to the shared library');
const cells=[...notebook.matchAll(/```biolang\r?\n([\s\S]*?)```/g)].map(m=>m[1]);
assert.equal(cells.length,40,'preserve all 32 figures and the four original appendix cells');
function evaluate(code){
  const result=JSON.parse(wasm.evaluate(code));
  assert.equal(result.ok,true,result.error || 'WASM cell failed');
  return result;
}
function json(code){
  evaluate(`let dc_test_value = ${code}`);
  return JSON.parse(Buffer.from(wasm.export_variable('dc_test_value','json',4*1024*1024)).toString('utf8'));
}
const rendered=[];
for(let i=0;i<cells.length;i++){
  const before=performance.now();
  const result=evaluate(cells[i]);
  const plots=(result.results||[]).filter(r=>r.kind==='plot');
  for(const plot of plots){
    assert.equal(plot.format,'svg');
    assert.match(plot.data,/<svg\b/);
    assert.match(plot.data,/viewBox=['"]0 0 700 700['"]/,'square source aspect ratio');
    assert.doesNotMatch(plot.data,/NaN|Infinity|<image\b|<script\b/);
    const figure=figures[rendered.length];
    assert.ok(figure,'unexpected extra plot');
    if(output) writeFileSync(join(output,`${String(rendered.length+1).padStart(2,'0')}-${figure.id}.svg`),plot.data);
    rendered.push({id:figure.id,svg:plot.data});
  }
  console.log(`Cell ${i+1}/${cells.length}: OK (${Math.round(performance.now()-before)} ms; ${plots.length} plot; WASM ${Math.round(core.memory.buffer.byteLength/1048576)} MiB)`);
}
assert.equal(rendered.length,32,'all published plot stages render');
const svg=id=>rendered.find(f=>f.id===id).svg;
const points=(id,panel='all')=>[...svg(id).matchAll(/<g data-layer='observations' data-panel='([^']*)'>([\s\S]*?)<\/g>/g)].filter(m=>m[1]===panel).reduce((n,m)=>n+[...m[2].matchAll(/<(circle|path|rect)\b/g)].length,0);
for(const id of ['bare-plot','plot-with-axes','blank-boxplot','boxplot','boxplot-color','boxplot-fill','boxplot-label-wrap']) assert.equal(points(id),0,id);
for(const id of ['scatter-plot','change-alpha','change-color','color-plot-type','modify-color-challenge-answer','scale-viridis','scale-log']) assert.equal(points(id),13797,id);
const shapeN=13797;
assert.equal(points('modify-points-challenge-answer'),shapeN);
for(const f of figures.slice(15,31)) assert.equal(points(f.id),14145,f.id);
for(const [sex,n] of [['',27],['F',6636],['M',7482]]) assert.equal(points('facet-wrap',sex),n);
assert.deepEqual([...svg('facet-wrap').matchAll(/data-layer='observations' data-panel='([^']*)'/g)].map(m=>m[1]),['','F','M']);
for(const id of ['reverse-layers','fill-na','violin-challenge-answer','violin-challenge-answer-2']) assert.ok(svg(id).indexOf("data-layer='observations'")<svg(id).indexOf("data-layer='summary'"),id);
assert.ok(svg('geom-color').indexOf("data-layer='summary'")<svg('geom-color').indexOf("data-layer='observations'"));
assert.match(svg('fill-na'),/fill='none'/);
assert.match(svg('scale-log'),/>300<\/text>/);
assert.match(svg('customizing-challenge-answer'),/Long-term dataset from Portal, AZ/);
assert.match(svg('customizing-challenge-answer'),/font-weight='bold'/);

// Independent CSV-to-position checks: no helper-derived coordinates as the oracle.
const sourceRows=readCsv('../surveys_complete_77_89.csv');
const finite=v=>v!=='' && v!=='NA' && Number.isFinite(Number(v));
const pairs=sourceRows.filter(r=>finite(r.weight) && finite(r.hindfoot_length));
const footRows=sourceRows.filter(r=>finite(r.hindfoot_length));
const layer=id=>svg(id).match(/<g data-layer='observations' data-panel='all'>([\s\S]*?)<\/g>/)[1];
const circles=id=>[...layer(id).matchAll(/<circle cx='([^']+)' cy='([^']+)'/g)].map(m=>[Number(m[1]),Number(m[2])]);
for(const [id,log] of [['scatter-plot',false],['scale-log',true]]){
  const actual=circles(id),width=log?443:646;
  const min=log?Math.log10(4):4,max=log?Math.log10(278):278;
  const lower=min-0.05*(max-min),span=1.1*(max-min);
  assert.equal(actual.length,pairs.length);
  pairs.forEach((r,i)=>{
    const x=47+((log?Math.log10(Number(r.weight)):Number(r.weight))-lower)/span*width;
    const y=655-(Number(r.hindfoot_length)-2.8)/70.4*648;
    assert.ok(Math.abs(actual[i][0]-x)<1e-9 && Math.abs(actual[i][1]-y)<1e-9,`${id}: original observation ${r.record_id}`);
  });
}
const glyphs=[...layer('modify-points-challenge-answer').matchAll(/<(circle|path|rect)\b/g)].map(m=>m[1]);
pairs.forEach((r,i)=>assert.equal(glyphs[i],r.sex==='F'?'path':r.sex==='M'?'rect':'circle',`shape for original observation ${r.record_id}`));
const treatmentOrder=[...new Set(sourceRows.map(r=>r.plot_type))].sort();
const jittered=circles('fill-na');
footRows.forEach((r,i)=>{
  const g=treatmentOrder.indexOf(r.plot_type),cx=47+(g+0.6)/5.2*443;
  const y=655-(Number(r.hindfoot_length)-2.8)/70.4*648;
  assert.ok(Math.abs(jittered[i][0]-cx)<=0.4*443/5.2+1e-9,'jitter remains inside the original observation category');
  assert.ok(Math.abs(jittered[i][1]-y)<=0.4*648/70.4+1e-9,'jitter remains within the original measurement displacement');
});

function readCsv(file){
  const [header,...rows]=readFileSync(join(import.meta.dirname,file),'utf8').trim().split(/\r?\n/).map(line=>line.split(',').map(s=>s.replace(/^"|"$/g,'')));
  return rows.map(row=>Object.fromEntries(header.map((key,i)=>[key,row[i]])));
}
const pooled=json('layered_plot(complete_old, merge(group_options, {layers:[box_layer], format:"data"})).panels');
const faceted=json('layered_plot(complete_old, merge(finalplot_options, {layers:[box_layer], format:"data"})).panels');
for(const ref of readCsv('reference-boxplots.csv')){
  const panel=[...pooled,...faceted].find(p=>p.name===(ref.panel==='NA'?'':ref.panel));
  const b=panel.layers[0].groups.find(g=>g.name===ref.group);
  for(const [key,actual] of [['q1',b.q1],['median',b.median],['q3',b.q3],['low',b.whisker_low],['high',b.whisker_high]]) assert.equal(actual,Number(ref[key]),`${ref.panel}/${ref.group}/${key}`);
  assert.equal(b.n,Number(ref.n));
}
const density=json('violin_geometry |> map(|v| {bandwidth:v.bandwidth,x:v.data |> col("x"),density:v.data |> col("density")})');
const groups=json('plot_types');
let maxDensityError=0;
for(const ref of readCsv('reference-violin.csv')){
  const d=density[groups.indexOf(ref.group)],i=Number(ref.index);
  assert.ok(Math.abs(d.bandwidth-Number(ref.bandwidth))<1e-12,'R bandwidth');
  assert.ok(Math.abs(d.x[i]-Number(ref.x))<1e-12,'R trimmed grid');
  maxDensityError=Math.max(maxDensityError,Math.abs(d.density[i]-Number(ref.density)));
}
// R uses a binned FFT; BioLang evaluates the Gaussian sum directly.
assert.ok(maxDensityError<0.0005,`KDE error ${maxDensityError}`);
const report={cells:cells.length,figures:rendered.length,boxplots:20,densityPositions:2560,maxDensityError,shapePoints:shapeN,wasmMemoryMiB:core.memory.buffer.byteLength/1048576,runtimeSha256:createHash('sha256').update(readFileSync(join(runtime,'bl_wasm_bg.wasm'))).digest('hex')};
if(output) writeFileSync(join(output,'verification.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
