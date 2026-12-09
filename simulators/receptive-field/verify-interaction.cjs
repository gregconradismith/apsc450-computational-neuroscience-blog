/* Controller, export and markup checks; browser screenshots are separate. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Model=require('./model.js'),{Controller,PRESETS,SPEEDS,formatTick}=require('./app.js');
let checks=0;
function check(value,message){assert.ok(value,message);checks++;}
function equal(actual,expected,message){assert.deepEqual(actual,expected,message);checks++;}
function near(actual,expected,tolerance,message){check(Math.abs(actual-expected)<=tolerance,`${message}: ${actual} vs ${expected}`);}
const messages=[],ui=new Controller(Model,message=>messages.push(message));
equal(ui.params,PRESETS.heldbright,'held bright default');equal([ui.playing,ui.cursor,ui.fullView,ui.playbackSpeed],[false,ui.trial.horizon,true,1],'static full trial initially');
near(ui.reference.total,.26074718645317224,1e-12,'default signed spatial generator');near(ui.reference.rate,46.07471864531722,1e-10,'default illustrative steady rate');
equal([ui.trial.protocol.onset,ui.trial.protocol.offset,ui.trial.horizon],[500,1500,2000],'default held timing');
ui.preset('helddark');check(ui.reference.total<0,'central dark bar suppresses ON-center model');equal([ui.reference.rate,ui.trial.trough.value],[0,0],'dark steady/trial rate rectified');
ui.preset('broadbar');equal(ui.params.width,6,'broad bar finitewidth6');near(ui.reference.rate,20.134989803,1e-8,'broad finitebar nearlybalances');check(ui.reference.rate>20&&ui.reference.rate<22,'finite broadbar notexactuniformcancellation');
ui.preset('sweepright');const right=ui.trial;ui.preset('sweepleft');const left=ui.trial;
equal([left.protocol.onset,left.protocol.duration,left.protocol.offset,left.horizon],[500,2000,2500,3000],'default sweep timing');equal(left.points.length,right.points.length,'centered mirrored protocols share sampling');
for(const index of [0,40,200,500,left.points.length-1]){const a=left.points[index],b=right.points[index];near(a.position,-b.position,1e-12,'mirroredpositions');near(a.total,b.total,1e-12,'mirroredgenerator');near(a.rate,b.rate,1e-10,'mirroredrate');}
ui.setParameters({position:.7});const offCenter=ui.trial,oldDirection=ui.params.direction;ui.mirror();equal([ui.params.position,ui.params.direction],[-.7,-oldDirection],'true mirror flipsmidpointanddirection');near(ui.trial.peak.value,offCenter.peak.value,1e-9,'true offcenter mirror peak');near(ui.trial.trough.value,offCenter.trough.value,1e-9,'true offcenter mirror trough');
const mirrored=ui.trial;for(const t of [500,600,1200,1900,2500]){const a=Model.sampleAt(t,offCenter),b=Model.sampleAt(t,mirrored);near(a.position,-b.position,1e-12,'true mirror positions');near(a.u,b.u,1e-10,'true mirror filteredstate');}
ui.setParameters({position:.7,direction:1});const forward=ui.trial;ui.setParameters({direction:-1});const backward=ui.trial;check(Math.abs(Model.sampleAt(600,forward).total-Model.sampleAt(600,backward).total)>1e-4,'direction-only reversal offcenter is not an identicalhistory');
ui.preset('heldbright');const scan=ui.scan,steady=ui.reference.rate;ui.setParameters({tau:500});equal(ui.scan,scan,'tau leaves equilibriumscanunchanged');equal(ui.reference.rate,steady,'tau leaves steadyrateunchanged');check(ui.trial.peak.value<steady,'finiteheldbar neednotreach equilibrium atlongtau');
ui.seek(600);check(!ui.fullView,'partialreplay distinguished fromreferenceview');check(ui.current().active,'selectedtime afteronsethasinput');
const t0=ui.trial;ui.setParameters({width:1.2});check(ui.trial!==t0,'parameter edit createsnewtrial');equal([ui.cursor,ui.playing,ui.trial.initialState[0],ui.trial.initialState[1]],[ui.trial.horizon,false,0,0],'newtrial resetsplaybackandstate');
const unchanged=JSON.stringify({params:ui.params,trial:ui.trial,scan:ui.scan,cursor:ui.cursor});assert.throws(()=>ui.setParameters({tau:0}));checks++;equal(JSON.stringify({params:ui.params,trial:ui.trial,scan:ui.scan,cursor:ui.cursor}),unchanged,'invalidrecomputeatomic');
ui.preset('heldbright');const fixedTrial=ui.trial;ui.setPlaybackSpeed(.1);ui.setTimeView('focus');ui.setShowTarget(false);equal(ui.trial,fixedTrial,'view/layer/speed preserve trial');equal(ui.timeDomain(),[450,800],'held focuscoversonset');
ui.restart();ui.toggle();ui.frame(100);near(ui.cursor,10,1e-12,'playback1wallms gives.1modelms at.1x');ui.pause();const paused=ui.cursor;ui.frame(200);equal(ui.cursor,paused,'pausedplayback');
ui.setPlaybackSpeed(1);ui.toggle();const before=ui.cursor;ui.frame(16);near(ui.cursor-before,16,1e-12,'1xmodelms perwallms');ui.showFull();equal([ui.cursor,ui.playing,ui.fullView],[ui.trial.horizon,false,true],'showfull');
ui.preset('sweepright');ui.setTimeView('focus');const domain=ui.timeDomain();check(domain[0]>=0&&domain[1]<=ui.trial.horizon&&domain[1]>domain[0],'finitefocusdomain');
for(const p of [-3,3]){ui.setParameters({position:p});const d=ui.timeDomain();check(d.every(Number.isFinite)&&d[1]>d[0],'edge-midpointfocusfinite');}
ui.preset('heldbright');ui.restart();ui.setPlaybackSpeed(10);ui.toggle();ui.frame(1000);equal([ui.cursor,ui.playing],[ui.trial.horizon,false],'delayedframecapsandendscorrectly');check(messages.some(x=>x.includes('Replay complete')),'completionstatus');
for(const name of Object.keys(PRESETS)){ui.preset(name);equal(ui.params,PRESETS[name],`preset ${name}`);}
for(const key of ['position','width','contrast','tau','speed'])for(const value of [Model.bounds[key].min,Model.bounds[key].max]){ui.setParameters({[key]:value});check(Number.isFinite(ui.trial.peak.value)&&Number.isFinite(ui.trial.trough.value),`boundary ${key}`);}
ui.preset('sweepright');ui.seek(1000);ui.setPlaybackSpeed(.1);ui.toggle();
const snapshot=JSON.stringify({params:ui.params,trial:ui.trial,scan:ui.scan,cursor:ui.cursor,playing:ui.playing,playbackSpeed:ui.playbackSpeed,timeView:ui.timeView});
const trialCSV=ui.toTrialCSV(),scanCSV=ui.toScanCSV();equal(JSON.stringify({params:ui.params,trial:ui.trial,scan:ui.scan,cursor:ui.cursor,playing:ui.playing,playbackSpeed:ui.playbackSpeed,timeView:ui.timeView}),snapshot,'CSVpreservesparametersandplayback');
const rows=trialCSV.trimEnd().split('\n').map(s=>s.split(','));equal(rows.length,ui.trial.points.length+1,'wholetrialexported');check(rows.slice(1).some(row=>Number(row[0])>ui.cursor),'exportcontainsfuturewholetrialdata');equal(rows[0][19],'stimulus_step_ms','stepmetadataqualifiessampling');equal(rows[1].slice(10,19),['sweep','0','1','0.5','50','3','1','20','100'],'CSVparametersandunits');check(rows.slice(1).some(row=>row[20]==='stimulus onset'),'stimulusonseteventexported');
const scanRows=scanCSV.trimEnd().split('\n').map(s=>s.split(','));equal(scanRows.length,ui.scan.length+1,'wholeposition_scanexported');equal(scanRows[0][7],'tau_ms_context_only','equilibriumtaucontextclear');equal(scanRows[1].slice(5,10),['1','0.5','50','20','100'],'scansettings');
equal(formatTick(-.510997),'-0.511','negativegeneratortickdoesnotclip');equal(formatTick(.255498),'0.255','autoscaletick3significantdigits');equal(formatTick(0),'0','zerotick');
for(const speed of SPEEDS){ui.setPlaybackSpeed(speed);equal(ui.playbackSpeed,speed,'listedplaybackspeed');}
for(const fn of [()=>ui.preset('bad'),()=>ui.setPlaybackSpeed(0),()=>ui.setTimeView('bad'),()=>ui.seek(-1),()=>ui.seek(ui.trial.horizon+1),()=>ui.frame(-1),()=>ui.setParameters({direction:0}),()=>ui.setParameters({mode:'bad'})]){assert.throws(fn);checks++;}

const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8'),app=fs.readFileSync(path.join(__dirname,'app.js'),'utf8');const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);equal(new Set(ids).size,ids.length,'uniqueHTMLids');for(const match of app.matchAll(/\$\('([^']+)'\)/g))check(ids.includes(match[1]),`DOMbinding ${match[1]}`);
for(const key of ['position','width','contrast','tau','speed']){check(ids.includes(key)&&ids.includes(key+'Slider'),`pairedcontrols ${key}`);check(html.includes(`for="${key}"`),`numericlabel ${key}`);for(const id of [key,key+'Slider']){const tag=html.match(new RegExp(`<input id="${id}"[^>]+>`))[0];check(tag.includes(`min="${Model.bounds[key].min}"`)&&tag.includes(`max="${Model.bounds[key].max}"`),`HTMLbounds ${id}`);}}
for(const id of ['spaceCanvas','generatorScan','rateScan','generatorTime','rateTime'])check(new RegExp(`<canvas id="${id}"[^>]+aria-label=`).test(html),`accessiblecanvas ${id}`);
const markup=html.match(/<select id="playbackSpeed">([\s\S]*?)<\/select>/)[1],values=[...markup.matchAll(/value="([^"]+)"/g)].map(m=>m[1]);for(const speed of SPEEDS)check(values.includes(String(speed)),`canonicalspeedvalue ${speed}`);check(/value="1" selected/.test(markup),'initialspeedselection');
check(html.indexOf('src="model.js"')<html.indexOf('src="app.js"'),'scriptdependencyorder');check(html.includes('../../feature-detectors-what-the-frogs-eye-tells-the-frogs-brain/#additional-resources'),'CNlessonbacklink');check(html.includes('href="../../"'),'CNcoursehome');check(!/github\.com\/[^"\s]*private|gregconradismith\.github\.io\/simulations\//.test(html),'no private orotherhostingnavigation');
console.log(`Passed ${checks} controller, CSV, symmetry, tick-formatting and markup checks. Real browser verification is separate.`);
