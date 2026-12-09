/* Meaningful controller/export checks; browser rendering is checked separately. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Model=require('./model.js'),{Controller,PRESETS,SPEEDS,number,formatTick,weightPlaneSpan}=require('./app.js');
let checks=0;
function check(value,message){assert.ok(value,message);checks++;}
function equal(actual,expected,message){assert.deepEqual(actual,expected,message);checks++;}
function near(actual,expected,tolerance,message){check(Math.abs(actual-expected)<=tolerance,`${message}: ${actual} vs ${expected}`);}
const messages=[],ui=new Controller(Model,message=>messages.push(message));
equal(ui.params,PRESETS.default,'default initial parameters');equal([ui.cursor,ui.playing,ui.trainingSpeed],[0,false,5],'initial cursor0 paused');
equal([ui.current().h,ui.current().y,ui.current().loss,ui.current().grad1,ui.current().grad2],[2,6,.5,3,2],'default forward/gradientstate');
const fd0=ui.gradientCheck();near(fd0.grad1,3,1e-8,'initial FD1');near(fd0.grad2,2,1e-8,'initial FD2');
ui.step();equal(ui.cursor,1,'Step advancesexactlyone');near(ui.current().w1,1.97,1e-14,'simultaneous w1');near(ui.current().w2,2.98,1e-14,'simultaneous w2');near(ui.current().y,5.8706,1e-12,'updatedprediction');near(ui.current().loss,.37897218,1e-12,'updatedloss');equal([ui.params.w1,ui.params.w2],[2,3],'training doesnotrewriteinitialcontrols');
ui.reset();ui.toggle();ui.frame(100);equal(ui.cursor,0,'fractionaltime retainedbeforewholeupdate');ui.step();equal([ui.cursor,ui.playing,ui.remainder],[1,false,0],'Stepduringplaypausesandadvancesone');
ui.reset();ui.setTrainingSpeed(2);ui.toggle();for(const ms of [200,200,100])ui.frame(ms);equal(ui.cursor,1,'fractionalframes accumulateoneupdate');
ui.pause();const paused=ui.cursor;ui.frame(250);equal(ui.cursor,paused,'pausedframe cannotadvance');
ui.reset();ui.setTrainingSpeed(20);ui.toggle();ui.frame(10000);equal(ui.cursor,5,'delayedframecapped250wallms');
const oldTrace=ui.trace;ui.setParameters({eta:.021});check(ui.trace!==oldTrace,'setupchange recomputestrace');equal([ui.cursor,ui.playing,ui.current().w1,ui.current().w2],[0,false,2,3],'setupchange returnsinitialstate');
const old=JSON.stringify({params:ui.params,trace:ui.trace,cursor:ui.cursor});assert.throws(()=>ui.setParameters({steps:0}));checks++;equal(JSON.stringify({params:ui.params,trace:ui.trace,cursor:ui.cursor}),old,'invalidedits atomic');
ui.preset('overshoot');ui.step();near(ui.current().loss,.9248,1e-12,'overshoot firstloss increases');check(ui.current().loss>ui.trace.points[0].loss,'finiteηcanraiseloss');
ui.preset('guard');equal([ui.trace.completedSteps,ui.trace.points.length,ui.cursor],[3,4,0],'precomputedguardstopdoesnotchangecurrentcursor');check(ui.trace.stopped,'guardtraceflag');equal([ui.current().w1,ui.current().w2],[2,3],'futureguardstate notshownat0');
ui.step();const planeSpan=weightPlaneSpan(ui.visiblePoints(),ui.trace.points[ui.cursor+1]);check(planeSpan>5,'nextaccepted[5,-5]insideplaneview');
ui.step();check(weightPlaneSpan(ui.visiblePoints(),ui.trace.points[ui.cursor+1])>145,'largeacceptednextpointinsideplaneview');
ui.showFull();equal([ui.cursor,ui.current().w1,ui.current().w2],[3,-145,145],'lastsafeweightsnotclippedtosliders');equal([ui.params.w1,ui.params.w2],[2,3],'initialcontrolsstillinitial');const guardLast=JSON.stringify(ui.current());ui.step();equal(JSON.stringify(ui.current()),guardLast,'Stepafterguarddoesnotacceptcandidate');
check(ui.trace.points.every(p=>p.step<=3),'no rejectedstep4inthetrace');check(ui.gradientCheck().relativeError1<1e-6,'FDworksoutsideinitialcontrolrange');
ui.preset('zero');equal(ui.current().loss,12.5,'positive-loss zero-gradientpreset');check(ui.current().grad1===0&&ui.current().grad2===0,'zero-gradientpreset permits signedfloatingzero');ui.step();equal([ui.current().step,ui.current().w1,ui.current().w2],[1,0,0],'zero-gradientstepretainsweightsbutincrementsiteration');
ui.preset('scale');equal([ui.current().y,ui.current().loss,ui.current().grad1,ui.current().grad2],[6,.5,4,1.5],'samepredictiondifferentcredit');
ui.preset('default');ui.setParameters({eta:0});ui.step();equal([ui.current().w1,ui.current().w2,ui.current().loss],[2,3,.5],'η0doesnotmovetrainedstate');
ui.setParameters({x:0,eta:.01});equal([ui.current().y,ui.current().loss],[0,12.5],'zero-inputflatobjectivecase');check(ui.current().grad1===0&&ui.current().grad2===0,'zero-inputgradientvanishes');
ui.preset('default');ui.setParameters({steps:1});ui.toggle();ui.setTrainingSpeed(20);ui.frame(100);equal([ui.cursor,ui.playing],[1,false],'completionclampslastacceptedstate');check(messages.some(x=>x.includes('complete')),'completionstatus');
for(const name of Object.keys(PRESETS)){ui.preset(name);equal(ui.params,PRESETS[name],`preset ${name}`);}
for(const [key,b] of Object.entries(Model.bounds))for(const value of [b.min,b.max]){ui.preset('default');ui.setParameters({[key]:value});check(Number.isFinite(ui.current().loss)&&ui.cursor===0,`validboundary ${key}`);}
ui.preset('default');ui.seek(2);ui.toggle();ui.frame(40);const beforeExport=JSON.stringify({params:ui.params,trace:ui.trace,cursor:ui.cursor,playing:ui.playing,remainder:ui.remainder,trainingSpeed:ui.trainingSpeed});
const text=ui.toCSV(),rows=text.trimEnd().split('\n').map(line=>line.split(','));equal(JSON.stringify({params:ui.params,trace:ui.trace,cursor:ui.cursor,playing:ui.playing,remainder:ui.remainder,trainingSpeed:ui.trainingSpeed}),beforeExport,'CSVpreservesfullcontrollerstate');equal(rows.length,ui.trace.points.length+1,'CSVfullacceptedtrace');equal(rows[0][22],'displayed_iteration','displayediterationmetadata');check(rows.slice(1).every(row=>Number(row[22])===2),'CSVretainsselectediterationcontext');equal(rows[1].slice(13,18),['2','3','1','5','0.01'],'CSVinitialparamsdistinctfromtrained');near(Number(rows[2][1]),1.97,1e-14,'CSVacceptedstate1');near(Number(rows[1][9]),3,1e-8,'CSVnumericalgradient');
ui.preset('guard');ui.showFull();const guarded=ui.toCSV().trimEnd().split('\n').map(line=>line.split(','));equal(guarded.length,5,'CSVrejectscandidate4');equal(guarded.at(-1).slice(0,3),['3','-145','145'],'CSVlastsafeunclippedweights');equal(guarded.at(-1)[20],'1','CSVguardflag');check(guarded.at(-1)[21].includes('guard'),'CSVstopreason');
check(number(1.817080345e-11)!=='0','smallnonzerolossnotroundedaway');near(Number(number(1.817080345e-11))/1.817080345e-11,1,1e-5,'scientificreadoutfaithful');equal(formatTick(-221130450),'-2.21e+8','largeaxislabelscompact');equal(formatTick(-.510997),'-0.511','negativeaxistickcompact');equal(weightPlaneSpan([{w1:0,w2:0}]),1,'zerostatefiniteplanespan');
for(const speed of SPEEDS){ui.setTrainingSpeed(speed);equal(ui.trainingSpeed,speed,'supportedplaybackrate');}
for(const fn of [()=>ui.preset('bad'),()=>ui.setTrainingSpeed(0),()=>ui.seek(.5),()=>ui.seek(-1),()=>ui.seek(ui.trace.completedSteps+1),()=>ui.frame(-1),()=>ui.setParameters({eta:NaN}),()=>ui.setParameters({w1:6})]){assert.throws(fn);checks++;}

const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8'),app=fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);equal(new Set(ids).size,ids.length,'uniqueHTMLids');for(const match of app.matchAll(/\$\('([^']+)'\)/g))check(ids.includes(match[1]),`DOMbinding ${match[1]}`);
for(const key of ['x','target','w1','w2','eta','steps']){check(ids.includes(key)&&ids.includes(key+'Slider'),`pairedcontrol ${key}`);check(html.includes(`for="${key}"`),`numericlabel ${key}`);for(const id of [key,key+'Slider']){const tag=html.match(new RegExp(`<input id="${id}"[^>]+>`))[0];check(tag.includes(`min="${Model.bounds[key].min}"`)&&tag.includes(`max="${Model.bounds[key].max}"`),`HTMLbounds ${id}`);}}
check(html.includes('for="w1">Initial')&&html.includes('for="w2">Initial'),'weightcontrolsmarkedinitial');check(html.includes('Current trained <var>w</var>'),'readoutsmarkedcurrent');
for(const id of ['lossPlot','weightsPlot','weightPlane'])check(new RegExp(`<canvas id="${id}"[^>]+aria-label=`).test(html),`accessiblecanvas ${id}`);
const options=html.match(/<select id="trainingSpeed">([\s\S]*?)<\/select>/)[1],values=[...options.matchAll(/value="([^"]+)"/g)].map(m=>m[1]);for(const speed of SPEEDS)check(values.includes(String(speed)),`canonicalspeed ${speed}`);check(/value="5" selected/.test(options),'defaultspeedselected');
check(html.indexOf('src="model.js"')<html.indexOf('src="app.js"'),'modelbeforeUI');check(html.includes('../../therecentexcitmentaboutneuralnetworks/#additional-resources'),'CNlessonbacklink');check(html.includes('href="../../"'),'CNcoursehome');check(!/github\.com\/[^"\s]*private|gregconradismith\.github\.io\/simulations\//.test(html),'no privateorothercoursehosting');
console.log(`Passed ${checks} controller, CSV, one-step, guard, formatting and markup checks. Browser rendering/download verification is separate.`);
