/* Controller, export and markup checks; real browser checks are separate. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Model=require('./model.js'),{Controller,PRESETS,SPEEDS}=require('./app.js');
let checks=0;
function check(condition,message){assert.ok(condition,message);checks++;}
function equal(actual,expected,message){assert.deepEqual(actual,expected,message);checks++;}
function near(actual,expected,tolerance,message){check(Math.abs(actual-expected)<=tolerance,`${message}: ${actual} vs ${expected}`);}
const messages=[],ui=new Controller(Model,message=>messages.push(message));
equal(ui.params,{itd:200,dL:300,dR:100,tauM:200,tauS:50},'default parameters');
equal([ui.playing,ui.cursor,ui.timeView,ui.speed],[false,ui.trial.horizon,'full',.001],'full static trial at startup');
equal(ui.trial.arrivals,{tL:500,tR:700,aL:800,aR:800,mismatch:0,compensation:200},'external and internal arrivals separate');
near(ui.trial.peak.value,2,1e-12,'aligned normalized peak2');check(ui.trial.crossing!==null,'aligned trial reaches criterion');
ui.preset('uncompensated');equal([ui.params.dL,ui.params.dR,ui.trial.arrivals.mismatch],[0,0,200],'uncompensated means no relative compensation');
near(ui.trial.peak.value,1.509279333,2e-9,'uncompensated still above fixed criterion');check(ui.trial.crossing!==null,'criterion crossing is not exact coincidence');
ui.preset('reversed');equal([ui.params.itd,ui.params.dL,ui.params.dR,ui.trial.arrivals.mismatch],[-200,300,100,-400],'reversal keeps internal paths');
near(ui.trial.peak.value,1.184268810,2e-9,'reversed peak');equal(ui.trial.crossing,null,'large mismatch fails criterion');
ui.swapDelays();equal([ui.params.itd,ui.params.dL,ui.params.dR,ui.trial.arrivals.mismatch],[-200,100,300,0],'swapping internal paths restores compensation');near(ui.trial.peak.value,2,1e-12,'swapped peak2');
ui.preset('narrow');equal([ui.params.tauM,ui.params.tauS],[50,50],'narrow preset tests equal-time-constant limit');near(ui.trial.normalization.currentAmplitude,Math.E,1e-12,'equal-tau current scale');
ui.setParameters({itd:-200});near(ui.trial.peak.value,1.003022767,2e-9,'narrow large-mismatch response');equal(ui.trial.crossing,null,'narrow mismatched criterion absent');
ui.setParameters({tauM:1000});near(ui.trial.peak.value,1.716004120,2e-9,'broad window integrates separated inputs');check(ui.trial.crossing!==null,'broad mismatch reaches criterion');
ui.preset('matched');const trial=ui.trial,tuning=ui.tuning;
ui.setSpeed(.0001);ui.setTimeView('arrivals');equal(ui.trial,trial,'speed/view preserves trial');equal(ui.tuning,tuning,'speed/view preserves tuning');
equal(ui.timeDomain(),[700,1300],'near-arrival window');
ui.restart();equal([ui.cursor,ui.playing],[0,false],'restart at0 without recomputation');ui.toggle();ui.frame(10);near(ui.cursor,1,1e-12,'microsecond playback conversion at0.0001×');
ui.pause();const paused=ui.cursor;ui.frame(100);equal(ui.cursor,paused,'paused frame cannot advance');
ui.setSpeed(.001);ui.toggle();const from=ui.cursor;ui.frame(16);near(ui.cursor-from,16,1e-12,'0.001× advances1µs per wallms');
ui.setParameters({itd:205});check(ui.trial!==trial,'parameter edit creates new trial');equal([ui.cursor,ui.playing],[ui.trial.horizon,false],'new trial clears playback and showsfull');
equal(ui.params.itd,205,'selected non-grid ITD preserved exactly');near(ui.trial.peak.value,Model.peakResponse(ui.params).value,1e-12,'non-grid marker uses exact selected trial');
const beforeInvalid=JSON.stringify({params:ui.params,trial:ui.trial,tuning:ui.tuning,cursor:ui.cursor});
assert.throws(()=>ui.setParameters({tauM:0}));checks++;equal(JSON.stringify({params:ui.params,trial:ui.trial,tuning:ui.tuning,cursor:ui.cursor}),beforeInvalid,'invalid parameter change is atomic');
ui.seek(100);equal([ui.cursor,ui.playing],[100,false],'seeking pauses');check(ui.visiblePoints().every(p=>p.t<=100),'no future points in replay');
ui.showFull();equal(ui.cursor,ui.trial.horizon,'showfull restores completeview');
ui.restart();ui.setSpeed(1);ui.toggle();ui.frame(10000);equal([ui.cursor,ui.playing],[ui.trial.horizon,false],'completion clamps and pauses');
check(messages.some(x=>x.includes('Replay complete')),'completion status emitted');
for(const name of Object.keys(PRESETS)){ui.preset(name);equal(ui.params,PRESETS[name],`preset ${name} exact`);}
for(const [key,bounds] of Object.entries(Model.bounds)){for(const value of [bounds.min,bounds.max]){ui.setParameters({[key]:value});check(Number.isFinite(ui.trial.peak.value),`${key} boundary finite`);}}
ui.preset('reversed');ui.seek(900);ui.setSpeed(.01);ui.toggle();
const beforeExport=JSON.stringify({params:ui.params,trial:ui.trial,tuning:ui.tuning,cursor:ui.cursor,playing:ui.playing,speed:ui.speed,timeView:ui.timeView});
const trialCSV=ui.toTrialCSV(),tuningCSV=ui.toTuningCSV();
equal(JSON.stringify({params:ui.params,trial:ui.trial,tuning:ui.tuning,cursor:ui.cursor,playing:ui.playing,speed:ui.speed,timeView:ui.timeView}),beforeExport,'CSV exports preserve full state/playback');
check(trialCSV.startsWith('time_us,left_current_au,right_current_au'),'trial CSV declaresunits');
const trialRows=trialCSV.trimEnd().split('\n').map(line=>line.split(','));
equal(trialRows.length,ui.trial.points.length+1,'full trial exported during partialreplay');
check(trialRows.slice(1).some(row=>Number(row[0])>ui.cursor),'export contains future fulltrial samples');
equal(trialRows[1].slice(7,12),['-200','300','100','200','50'],'trial CSV parameters matchselected trial');
check(trialRows[1][16]==='','no criterion crossing exports empty field');
const tuningRows=tuningCSV.trimEnd().split('\n').map(line=>line.split(','));equal(tuningRows.length,122,'tuning CSV has121ITDs plusheader');
equal([tuningRows[1][0],tuningRows.at(-1)[0]],['-600','600'],'full tuningrange exported');
equal(tuningRows[1].slice(5,9),['300','100','200','50'],'tuning CSV parameter context');
for(const speed of SPEEDS){ui.setSpeed(speed);equal(ui.speed,speed,'speed option supported');}
for(const fn of [()=>ui.setSpeed(0),()=>ui.setTimeView('invalid'),()=>ui.preset('invalid'),()=>ui.frame(-1),()=>ui.seek(-1),()=>ui.seek(ui.trial.horizon+1)]){assert.throws(fn);checks++;}

const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8'),app=fs.readFileSync(path.join(__dirname,'app.js'),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);equal(new Set(ids).size,ids.length,'HTML ids unique');
for(const match of app.matchAll(/\$\('([^']+)'\)/g))check(ids.includes(match[1]),`DOM binding ${match[1]}`);
for(const key of ['itd','dL','dR','tauM']){
 check(ids.includes(key)&&ids.includes(key+'Slider'),`paired numeric/range controls ${key}`);
 check(html.includes(`for="${key}"`),`visible numericlabel ${key}`);
 for(const id of [key,key+'Slider']){const tag=html.match(new RegExp(`<input id="${id}"[^>]+>`))[0];check(tag.includes(`min="${Model.bounds[key].min}"`)&&tag.includes(`max="${Model.bounds[key].max}"`),`declared bounds ${id}`);}
}
for(const id of ['arrivals','currents','membrane','tuning'])check(new RegExp(`<canvas id="${id}"[^>]+aria-label=`).test(html),`accessible canvas ${id}`);
const speedMarkup=html.match(/<select id="speed">([\s\S]*?)<\/select>/)[1],speedValues=[...speedMarkup.matchAll(/value="([^"]+)"/g)].map(x=>x[1]);
for(const speed of SPEEDS)check(speedValues.includes(String(speed)),`canonical speed option ${speed}`);
check(/value="0\.001" selected/.test(speedMarkup),'initial speed optionselected');
check(html.indexOf('src="model.js"')<html.indexOf('src="app.js"'),'model loads beforeUI');
check(html.includes('../../iteraural-time-difference-coding-and-sound-localization/#additional-resources'),'CN-relativelessonbacklink');
check(html.includes('href="../../"'),'CN-relativecoursehome');
check(!/github\.com\/[^"\s]*private|gregconradismith\.github\.io\/simulations\//.test(html),'no private oracademic-hosting navigation');
console.log(`Passed ${checks} controller, CSV, bounds, and markup checks. Real browser rendering/download verification is separate.`);
