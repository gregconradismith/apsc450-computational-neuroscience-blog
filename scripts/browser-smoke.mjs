/* Browser smoke checks in CI using Chrome's debugging pipe. No packages. */
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-pipe','--user-data-dir=/tmp/compneuro-ci-browser','--no-first-run','about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let serial=0,buffer='',sessionId;
const pending=new Map();
const itdPath='simulators/itd-coincidence/';
const rfPath='simulators/receptive-field/';
const frogPath='feature-detectors-what-the-frogs-eye-tells-the-frogs-brain/';
const creditPath='simulators/credit-assignment/';
const crickPath='therecentexcitmentaboutneuralnetworks/';
const stdpPath='simulators/stdp/';
const plasticityPath='_-spike-timing-dependent-plasticity/';
const filterPath='simulators/synaptic-filtering/';
const scalingPath='synaptic-scaling-and-redistribution/';
const mauthnerPath='simulators/mauthner-integration/';
const mauthnerLessonPath='connections/mauthner-cells-from-sensory-evidence-to-escape/';
const thalamicPath='simulators/thalamic-firing/';
const thalamusLessonPath='thalamus-firing-mode-and-synaptic-interactions/';
const placeFieldPath='simulators/place-field-sampling/';
const placeLessonPath='hippocampal-place-cells-2/';
let activeAppURL=null;
const networkRequests=new Map();
let appDiagnostics=null;
chrome.stdio[4].on('data',chunk=>{
  buffer+=chunk.toString();
  let n;
  while((n=buffer.indexOf('\0'))>=0){
    const message=buffer.slice(0,n);buffer=buffer.slice(n+1);
    if(!message)continue;
    const m=JSON.parse(message);
    if(m.id){const p=pending.get(m.id);pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(m.error):p.resolve(m.result);}
    else if(m.sessionId===sessionId){
      if(m.method==='Network.requestWillBeSent')networkRequests.set(m.params.requestId,m.params.request.url);
      if(appDiagnostics){
        if(m.method==='Runtime.exceptionThrown')appDiagnostics.javascriptErrors.push(m.params.exceptionDetails);
        if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')appDiagnostics.javascriptErrors.push({consoleError:m.params.args.map(a=>a.value??a.description).join(' ')});
        if(m.method==='Network.responseReceived'&&m.params.response.url.startsWith(activeAppURL)&&m.params.response.status>=400)appDiagnostics.resourceFailures.push({url:m.params.response.url,status:m.params.response.status});
        if(m.method==='Network.loadingFailed'&&!m.params.canceled){
          const url=networkRequests.get(m.params.requestId);
          if(url?.startsWith(activeAppURL))appDiagnostics.resourceFailures.push({url,error:m.params.errorText});
        }
      }
    }
  }
});
function request(method,params={},session){
  return new Promise((resolve,reject)=>{
    const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('Chrome timed out: '+method))},20000);
    pending.set(id,{resolve,reject,timer});
    chrome.stdio[3].write(JSON.stringify({id,method,params,...(session?{sessionId:session}:{})})+'\0');
  });
}
const send=(method,params={})=>request(method,params,sessionId);
const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
const itdState=()=>evaluate(`(()=>{
  const number=id=>Number.parseFloat(document.getElementById(id).textContent.replaceAll('−','-'));
  return {itd:Number(document.getElementById('itd').value),dL:Number(document.getElementById('dL').value),dR:Number(document.getElementById('dR').value),tauM:Number(document.getElementById('tauM').value),peak:number('peakValue'),mismatch:number('mismatch'),currentAmplitude:number('currentScale'),crossing:number('crossing'),width:document.documentElement.scrollWidth,viewport:innerWidth};
})()`);
const selectITDPreset=value=>evaluate(`(()=>{const element=document.getElementById('preset');element.value=${JSON.stringify(value)};element.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
async function checkITDControls(size){
  const cases=[];
  const snapshot=async name=>{
    const state=await itdState();
    assert(Number.isFinite(state.peak)&&Number.isFinite(state.currentAmplitude),'Nonfinite ITD response: '+size+' '+name);
    assert(state.width<=state.viewport+1,'ITD controls caused overflow: '+size+' '+name);
    cases.push({name,...state});return state;
  };
  let state=await snapshot('matched initial');
  assert(Math.abs(state.peak-2)<1e-6&&state.mismatch===0,'Default ITD compensation failed: '+JSON.stringify(state));
  assert(Number.isFinite(state.crossing),'Matched inputs did not cross the operational criterion');
  await selectITDPreset('uncompensated');state=await snapshot('uncompensated');
  assert(state.itd===200&&state.dL===0&&state.dR===0&&state.mismatch===200,'Uncompensated preset did not update the controls');
  assert(state.peak<2,'Uncompensated input should reduce peak response');
  assert(state.peak>1.5&&Number.isFinite(state.crossing),'Default uncompensated inputs should still reach criterion');
  await selectITDPreset('reversed');state=await snapshot('reversed acoustic delay');
  assert(state.itd===-200&&state.dL===300&&state.dR===100&&state.mismatch===-400,'Reversed ITD has incorrect delay sign');
  assert(state.peak<1.5&&!Number.isFinite(state.crossing),'Reversed acoustic delay should miss criterion');
  await evaluate("document.getElementById('swap').click()");state=await snapshot('swapped internal delays');
  assert(state.dL===100&&state.dR===300&&state.mismatch===0&&Math.abs(state.peak-2)<1e-6,'Swapping delays did not restore coincidence');
  await selectITDPreset('narrow');state=await snapshot('equal time constants');
  assert(state.tauM===50&&Math.abs(state.peak-2)<1e-6&&Number.isFinite(state.crossing),'Equal-time-constant preset produced invalid output');
  await selectITDPreset('matched');
  return cases;
}
const rfState=()=>evaluate(`(()=>{
  const number=id=>Number.parseFloat(document.getElementById(id).textContent.replaceAll('−','-'));
  return {mode:document.getElementById('mode').value,position:Number(document.getElementById('position').value),barWidth:Number(document.getElementById('width').value),contrast:Number(document.getElementById('contrast').value),tau:Number(document.getElementById('tau').value),direction:Number(document.getElementById('direction').value),generator:number('referenceGenerator'),steadyRate:number('steadyRate'),peak:number('peakRate'),trough:number('troughRate'),width:document.documentElement.scrollWidth,viewport:innerWidth};
})()`);
const selectRFPreset=value=>evaluate(`(()=>{const e=document.getElementById('preset');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
async function checkRFControls(size){
  const cases=[];
  const snapshot=async name=>{
    const state=await rfState();
    assert([state.generator,state.steadyRate,state.peak,state.trough].every(Number.isFinite),'Nonfinite RF response: '+size+' '+name);
    assert(state.width<=state.viewport+1,'RF controls caused overflow: '+size+' '+name);
    assert(state.trough>=0,'RF rectified rate became negative');
    cases.push({name,...state});return state;
  };
  let state=await snapshot('held bright initial');
  assert(state.mode==='held'&&state.position===0&&state.contrast===0.5,'RF default does not show the held bright comparison');
  assert(Math.abs(state.generator-0.2607471864531723)<0.0001&&Math.abs(state.steadyRate-46.07471864531723)<0.01,'RF default differs from independent Gaussian-integral reference');
  await selectRFPreset('helddark');state=await snapshot('held dark');
  assert(state.contrast<0&&state.generator<0&&state.steadyRate===0&&state.trough===0,'RF dark input should suppress this ON-center example to the rate floor');
  await selectRFPreset('broadbar');state=await snapshot('broad bright bar');
  assert(state.barWidth>1&&state.contrast>0&&state.steadyRate>20&&state.steadyRate<22,'RF broad bar should mostly cancel center and surround');
  await selectRFPreset('sweepright');const right=await snapshot('rightward sweep');
  assert(right.mode==='sweep'&&right.direction===1&&right.position===0,'RF right sweep must cross the receptive-field center');
  await selectRFPreset('sweepleft');const left=await snapshot('leftward sweep');
  assert(left.direction===-1&&left.position===0,'RF left sweep must mirror the right sweep');
  assert(Math.abs(right.peak-left.peak)<0.0001&&Math.abs(right.trough-left.trough)<0.0001,'RF mirrored sweeps must preserve response extrema');
  await evaluate("(()=>{const e=document.getElementById('position');e.value='0.7';e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  const offset=await snapshot('offset sweep');
  await evaluate("document.getElementById('mirror').click()");state=await snapshot('mirror offset stimulus');
  assert(Math.abs(state.position+offset.position)<1e-9&&state.direction===-offset.direction,'RF mirror must change midpoint and direction');
  assert(Math.abs(state.peak-offset.peak)<0.0001&&Math.abs(state.trough-offset.trough)<0.0001,'RF mirrored offset stimulus must preserve response extrema');
  await selectRFPreset('heldbright');
  return cases;
}
const creditState=()=>evaluate(`(()=>{
  const number=id=>Number.parseFloat(document.getElementById(id).textContent.replaceAll('−','-'));
  return {iteration:number('iteration'),w1:number('currentW1'),w2:number('currentW2'),prediction:number('prediction'),loss:number('loss'),grad1:number('gradient1'),grad2:number('gradient2'),fd1:number('fd1'),fd2:number('fd2'),eta:Number(document.getElementById('eta').value),width:document.documentElement.scrollWidth,viewport:innerWidth};
})()`);
const selectCreditPreset=value=>evaluate(`(()=>{const e=document.getElementById('preset');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
async function checkCreditControls(size){
  const cases=[];
  const snapshot=async name=>{
    const state=await creditState();
    assert([state.iteration,state.w1,state.w2,state.prediction,state.loss,state.grad1,state.grad2,state.fd1,state.fd2].every(Number.isFinite),'Nonfinite credit-assignment state: '+size+' '+name);
    assert(state.width<=state.viewport+1,'Credit-assignment overflow: '+size+' '+name);
    assert(state.loss>=0,'Loss must remain nonnegative');
    cases.push({name,...state});return state;
  };
  let state=await snapshot('initial example');
  assert(state.iteration===0&&state.w1===2&&state.w2===3&&state.prediction===6&&state.loss===0.5,'Credit default must show initial state');
  assert(state.grad1===3&&state.grad2===2&&Math.abs(state.fd1-3)<1e-5&&Math.abs(state.fd2-2)<1e-5,'Credit analytic/finite-difference derivatives disagree');
  await evaluate("document.getElementById('step').click()");state=await snapshot('one simultaneous update');
  assert(state.iteration===1&&Math.abs(state.w1-1.97)<1e-8&&Math.abs(state.w2-2.98)<1e-8,'Credit update did not use both old-weight derivatives');
  assert(Math.abs(state.prediction-5.8706)<1e-5&&Math.abs(state.loss-0.37897218)<1e-6,'Credit first step differs from independent reference');
  await evaluate("(()=>{const e=document.getElementById('eta');e.value='0.02';e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  state=await snapshot('parameter edit restarts training');
  assert(state.iteration===0&&state.w1===2&&state.w2===3&&state.eta===0.02,'Credit parameter changes must recompute from the initial weights');
  await selectCreditPreset('overshoot');await evaluate("document.getElementById('step').click()");state=await snapshot('large finite step increases loss');
  assert(state.eta===0.2&&Math.abs(state.loss-0.9248)<1e-6&&state.loss>0.5,'Credit overshoot example must retain the actual increased loss');
  await selectCreditPreset('guard');await evaluate("document.getElementById('full').click()");state=await snapshot('guard preserves last accepted state');
  assert(state.iteration===3&&state.w1===-145&&state.w2===145,'Credit guard must stop before the rejected fourth update, without clipping');
  await selectCreditPreset('zero');await evaluate("document.getElementById('step').click()");state=await snapshot('two-zero stationary state');
  assert(state.w1===0&&state.w2===0&&state.grad1===0&&state.grad2===0&&state.loss===12.5,'Credit zero-gradient example must preserve positive loss');
  await selectCreditPreset('scale');state=await snapshot('same prediction, different factorization');
  assert(state.iteration===0&&state.prediction===6&&state.loss===0.5&&state.grad1===4&&state.grad2===1.5,'Credit factorization example must preserve prediction but change individual gradients');
  await selectCreditPreset('default');
  return cases;
}
const stdpState=()=>evaluate(`(()=>{
  const number=id=>Number.parseFloat(document.getElementById(id).textContent.replaceAll('−','-'));
  return {tPre:Number(document.getElementById('tPre').value),tPost:Number(document.getElementById('tPost').value),deltaT:number('deltaT'),pairUpdate:number('pairUpdate'),predictedTotal:number('predictedTotal'),cumulative:number('cumulative'),pairCount:number('pairCount'),repeats:Number(document.getElementById('repeats').value),width:document.documentElement.scrollWidth,viewport:innerWidth};
})()`);
const selectSTDPPreset=value=>evaluate(`(()=>{const e=document.getElementById('preset');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
async function checkSTDPControls(size){
  const cases=[];
  const snapshot=async name=>{
    const state=await stdpState();
    assert([state.deltaT,state.pairUpdate,state.predictedTotal,state.cumulative,state.pairCount].every(Number.isFinite),'Nonfinite STDP state: '+size+' '+name);
    assert(state.width<=state.viewport+1,'STDP controls caused overflow: '+size+' '+name);
    assert(Math.abs(state.deltaT-(state.tPost-state.tPre))<1e-9,'STDP lag must be post minus pre');
    cases.push({name,...state});return state;
  };
  let state=await snapshot('isolated pre-before-post initial');
  assert(state.deltaT===20&&Math.abs(state.pairUpdate-Math.exp(-1))<1e-5&&state.pairCount===0&&state.cumulative===0,'STDP initial state differs from exponential reference');
  await evaluate("document.getElementById('step').click()");state=await snapshot('one independent pair');
  assert(state.pairCount===1&&Math.abs(state.cumulative-Math.exp(-1))<1e-5,'STDP step must add one contribution');
  await evaluate("document.getElementById('full').click()");state=await snapshot('additive repetitions');
  assert(state.pairCount===state.repeats&&Math.abs(state.cumulative-state.repeats*Math.exp(-1))<1e-4,'STDP repetitions must remain additive');
  await selectSTDPPreset('negative');state=await snapshot('post-before-pre');
  assert(state.deltaT===-20&&Math.abs(state.pairUpdate+Math.exp(-1))<1e-5&&state.pairCount===0,'STDP negative preset sign/reset failed');
  await selectSTDPPreset('zero');await evaluate("document.getElementById('full').click()");state=await snapshot('explicit zero-lag convention');
  assert(state.deltaT===0&&state.pairUpdate===0&&state.cumulative===0,'STDP exact zero convention failed');
  await selectSTDPPreset('asymmetric');state=await snapshot('asymmetric depression');
  assert(state.deltaT===-20&&Math.abs(state.pairUpdate+1.2*Math.exp(-1))<1e-5,'STDP asymmetric amplitude was ignored');
  await evaluate("(()=>{const e=document.getElementById('tPost');e.value='70';e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");state=await snapshot('absolute timing edit');
  assert(state.tPost===70&&state.pairCount===0&&state.cumulative===0,'STDP timing edit must reset repeated-pair history');
  await selectSTDPPreset('positive');
  return cases;
}
const filterState=()=>evaluate(`(()=>{
  const value=id=>document.getElementById(id).textContent;
  const number=id=>Number.parseFloat(value(id).replaceAll('−','-'));
  return {protocol:document.getElementById('protocol').value,count:Number(document.getElementById('count').value),isi:Number(document.getElementById('isi').value),gap:Number(document.getElementById('gap').value),burstSize:Number(document.getElementById('burstSize').value),U:Number(document.getElementById('U').value),first:number('firstResponse'),secondDep:number('depSecond'),secondFac:number('facSecond'),secondDepText:value('depSecond'),secondFacText:value('facSecond'),pprDep:value('pprDepression'),pprFac:value('pprFacilitation'),index:number('eventIndex'),time:number('eventTime'),qStatic:number('qStatic'),qDep:number('qDepression'),qFac:number('qFacilitation'),Rbefore:number('Rbefore'),Rafter:number('Rafter'),uBefore:number('uBefore'),uAfter:number('uAfter'),width:document.documentElement.scrollWidth,viewport:innerWidth};
})()`);
const selectFilterPreset=value=>evaluate(`(()=>{const e=document.getElementById('preset');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
async function checkFilterControls(size){
  const cases=[];
  const snapshot=async name=>{
    const state=await filterState();
    assert([state.first,state.index,state.time,state.qStatic,state.qDep,state.qFac,state.Rbefore,state.Rafter,state.uBefore,state.uAfter].every(Number.isFinite),'Nonfinite synaptic-filtering state: '+size+' '+name);
    assert(state.width<=state.viewport+1,'Synaptic-filtering overflow: '+size+' '+name);
    assert([state.Rbefore,state.Rafter,state.uBefore,state.uAfter].every(v=>v>=0&&v<=1),'Short-term state escaped unit interval');
    cases.push({name,...state});return state;
  };
  let state=await snapshot('matched first response');
  assert(state.protocol==='regular'&&state.index===1&&state.time===100&&state.first===0.2&&state.qStatic===0.2&&state.qDep===0.2&&state.qFac===0.2,'First isolated amplitudes must match');
  assert(Math.abs(state.secondDep-0.1647001238966162)<1e-5&&Math.abs(state.secondFac-0.2970449055540214)<1e-5,'Second response differs from independent closed-form reference');
  await evaluate("document.getElementById('step').click()");state=await snapshot('select second spike');
  assert(state.index===2&&state.time===200&&Math.abs(state.qDep-0.1647001238966162)<1e-5&&Math.abs(state.qFac-0.2970449055540214)<1e-5,'Step selected incorrect jump/response');
  assert(Math.abs(state.Rafter-(1-state.U)*state.Rbefore)<1e-5&&Math.abs(state.uAfter-(state.uBefore+state.U*(1-state.uBefore)))<1e-5,'Pre/post event states or jump order are inconsistent');
  await selectFilterPreset('burst');await evaluate("document.getElementById('last').click()");state=await snapshot('burst final event');
  assert(state.protocol==='burst'&&state.index===state.count&&state.time===100+(state.count-1)*state.isi+Math.floor((state.count-1)/state.burstSize)*state.gap,'Burst extra-gap timing failed');
  await selectFilterPreset('pause');await evaluate("document.getElementById('last').click()");state=await snapshot('pause final event');
  assert(state.protocol==='pause'&&state.time===100+(state.count-1)*state.isi+(state.count>1?state.gap:0),'Pause extra-gap timing failed');
  await evaluate("(()=>{const e=document.getElementById('count');e.value='1';e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");state=await snapshot('one-spike protocol');
  assert(state.count===1&&state.index===1&&/unavailable/i.test(state.secondDepText)&&/unavailable/i.test(state.secondFacText)&&/unavailable/i.test(state.pprDep)&&/unavailable/i.test(state.pprFac),'One-spike trial must label second-response ratios unavailable');
  await selectFilterPreset('regular');await evaluate("(()=>{const e=document.getElementById('U');e.value='0';e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");state=await snapshot('zero isolated response');
  assert(state.first===0&&state.qStatic===0&&state.qDep===0&&state.qFac===0&&/unavailable/i.test(state.pprDep)&&/unavailable/i.test(state.pprFac),'Zero denominator must not appear as a numerical ratio');
  await selectFilterPreset('regular');
  return cases;
}
const mauthnerState=()=>evaluate(`(()=>{
  const text=id=>document.getElementById(id).textContent;
  const number=id=>Number.parseFloat(text(id).replaceAll('−','-'));
  return {means:{A:number('meanA'),T:number('meanT'),M:number('meanM')},peaks:{A:number('peakA'),T:number('peakT'),M:number('peakM')},crossings:{A:number('crossingA'),T:number('crossingT'),M:number('crossingM')},overMax:number('enhancement'),overSum:number('summation'),overMaxText:text('enhancement'),overSumText:text('summation'),ratioNote:text('ratioNote'),threshold:Number(document.getElementById('threshold').value),inhibition:document.getElementById('inhibition').checked,gA:Number(document.getElementById('gA').value),gT:Number(document.getElementById('gT').value),EI:Number(document.getElementById('EI').value),windowStart:Number(document.getElementById('windowStart').value),windowEnd:Number(document.getElementById('windowEnd').value),width:document.documentElement.scrollWidth,viewport:innerWidth};
})()`);
const selectMauthnerPreset=value=>evaluate(`(()=>{const e=document.getElementById('preset');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
const setMauthnerControl=(id,value)=>evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(String(value))};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
async function checkMauthnerControls(size){
  const cases=[];
  const snapshot=async name=>{
    const state=await mauthnerState();
    assert([...Object.values(state.means),...Object.values(state.peaks)].every(Number.isFinite),'Nonfinite Mauthner mean/peak: '+size+' '+name);
    assert(state.width<=state.viewport+1,'Mauthner controls caused overflow: '+size+' '+name);
    cases.push({name,...state});return state;
  };
  const baseline=await snapshot('default common-window integration');
  assert(Math.abs(baseline.means.A-2.9218378929456916)<0.0001&&Math.abs(baseline.means.T-3.7583630132807455)<0.0001&&Math.abs(baseline.means.M-5.789151709542947)<0.0001,'Default Mauthner signed means differ from independent reference');
  assert(baseline.windowStart===20&&baseline.windowEnd===80&&baseline.threshold===-50,'Mauthner default window/criterion mismatch');
  assert(Object.values(baseline.crossings).every(value=>!Number.isFinite(value)),'Default Mauthner trials should remain below criterion');
  assert(Math.abs(baseline.overMax-1.5403386232479679)<0.00001&&Math.abs(baseline.overSum-0.8666134134000422)<0.00001,'Mauthner ratios must use the shared signed means');
  assert(baseline.means.M>Math.max(baseline.means.A,baseline.means.T)&&baseline.means.M<baseline.means.A+baseline.means.T,'Enhancement and supralinearity must remain distinct comparisons');
  await selectMauthnerPreset('crossing');const crossing=await snapshot('lower operational criterion');
  assert(crossing.threshold===-60&&Number.isFinite(crossing.crossings.M),'Lower criterion should reveal a first crossing');
  await setMauthnerControl('windowStart',60);await setMauthnerControl('windowEnd',100);const moved=await snapshot('move shared window independently of crossing');
  assert(moved.windowStart===60&&moved.windowEnd===100&&Math.abs(moved.crossings.M-crossing.crossings.M)<0.0001,'Moving the mean window must not redefine full-trial first crossing');
  assert(Math.abs(moved.means.M-crossing.means.M)>0.1,'Moving the measurement window should affect its mean');
  await selectMauthnerPreset('noinhibition');const noI=await snapshot('remove input-associated inhibition');
  assert(noI.inhibition===false&&noI.means.M>baseline.means.M,'Removing default shunting inhibition should increase the combined mean');
  await selectMauthnerPreset('overlap');await setMauthnerControl('gA',0);await setMauthnerControl('gT',0);const zero=await snapshot('zero excitation with shunt at rest');
  assert(zero.gA===0&&zero.gT===0&&Object.values(zero.means).every(value=>value===0),'Shunting at EL without excitation should preserve zero signed responses');
  assert(/unavailable.*zero denominator/i.test(zero.overMaxText)&&/unavailable.*zero denominator/i.test(zero.overSumText),'Zero denominators must be unavailable with their mathematical reason');
  await setMauthnerControl('EI',-85);const negative=await snapshot('signed negative responses and ratio domain');
  assert(Object.values(negative.means).every(value=>value<0)&&Number.isFinite(negative.overMax)&&Number.isFinite(negative.overSum),'Hyperpolarizing input-associated conductance must retain negative signed means and defined negative-denominator arithmetic');
  assert(/nonpositive/i.test(negative.ratioNote),'Nonpositive reference means need an explicit interpretation warning');
  await selectMauthnerPreset('overlap');
  return cases;
}
const thalamicState=()=>evaluate(`(()=>{
 const number=id=>Number.parseFloat(document.getElementById(id).textContent.replaceAll('−','-'));
 return {chosenCount:number('testCountConditioned'),referenceCount:number('testCountReference'),chosenV:number('onsetVConditioned'),referenceV:number('onsetVReference'),chosenH:number('onsetHConditioned'),referenceH:number('onsetHReference'),chosenTotal:number('totalCountConditioned'),referenceTotal:number('totalCountReference'),tCurrent:document.getElementById('tCurrent').checked,testCurrent:Number(document.getElementById('testCurrent').value),testDuration:Number(document.getElementById('testDuration').value),timeWindow:document.getElementById('timeWindow').value,width:document.documentElement.scrollWidth,viewport:innerWidth};
})()`);
const selectThalamicPreset=value=>evaluate(`(()=>{const e=document.getElementById('preset');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
async function checkThalamicControls(size){
 const cases=[];
 const snapshot=async name=>{const state=await thalamicState();assert([state.chosenCount,state.referenceCount,state.chosenV,state.referenceV,state.chosenH,state.referenceH].every(Number.isFinite),'Nonfinite thalamic readout: '+size+' '+name);assert(state.chosenH>=0&&state.chosenH<=1&&state.referenceH>=0&&state.referenceH<=1,'Invalid availability');assert(state.width<=state.viewport+1,'Thalamic page overflow: '+size+' '+name);cases.push({name,...state});return state;};
 let state=await snapshot('conditioned versus depolarized-hold reference');
 assert(state.chosenCount===5&&state.referenceCount===0,'Default IFB test-window comparison failed');
 assert(Math.abs(state.chosenV-(-71.2473221179))<0.001&&Math.abs(state.chosenH-.781455824619)<.0001,'Conditioned onset state differs from independent reference');
 assert(Math.abs(state.referenceV-(-56.6054297923))<.001&&state.referenceH===0,'Depolarized-hold reference state failed');
 await selectThalamicPreset('noT');state=await snapshot('remove T current');assert(!state.tCurrent&&state.chosenCount===0&&state.referenceCount===0,'Removing T current should remove the default low-threshold-supported response');
 await selectThalamicPreset('strongNoT');state=await snapshot('ordinary repeated spikes without T');assert(!state.tCurrent&&state.testCurrent===2&&state.testDuration===200&&state.chosenCount===7&&state.referenceCount===7,'Strong input must still produce ordinary repeated reset events without T current');
 await selectThalamicPreset('short');state=await snapshot('short conditioning history');assert(state.chosenCount===0&&state.referenceCount===0,'Short conditioning preset mismatch');
 await selectThalamicPreset('longdelay');state=await snapshot('long zero-current delay');assert(state.chosenCount===6&&state.referenceCount===5,'Long delay must allow reference availability to recover');
 await selectThalamicPreset('conditioning');state=await snapshot('restore default');
 await evaluate("(()=>{const e=document.getElementById('timeWindow');e.value='test';e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
 state=await snapshot('zoom test window without changing predictions');assert(state.timeWindow==='test'&&state.chosenCount===5&&state.referenceCount===0,'Changing view must preserve full model measurements');
 return cases;
}

const placeFieldState=()=>evaluate(`(()=>{
 const text=id=>document.getElementById(id).textContent;
 const numbers=id=>(text(id).match(/\\d+/g)||[]).map(Number);
 const rows=Array.from(document.querySelectorAll('#binTable tr')).map(row=>Array.from(row.cells).map(cell=>cell.textContent.trim()));
 return {accuracy:Number.parseFloat(text('accuracy')),correct:numbers('correctCount'),supported:numbers('supportedCount'),unsupported:numbers('unsupportedCount'),decoded:numbers('decodedCount'),errorText:text('meanError'),supportNote:text('supportNote'),missingRateBins:rows.filter(row=>/unvisited/i.test(row[4])).length,trainingSignature:rows.map(row=>row.slice(0,7)),testTruth:rows.map(row=>row[7]),windowCounts:text('windowCounts'),selectedSupport:text('selectedSupport'),selectedTrue:Number.parseInt(text('selectedTrue')),selectedPrediction:text('selectedPrediction'),seed:Number(document.getElementById('seed').value),shift:Number(document.getElementById('shiftBins').value),prior:document.getElementById('prior').value,cell:Number(document.getElementById('cell').value),bin:Number(document.getElementById('selectedBin').value),window:Number(document.getElementById('selectedWindow').value),width:document.documentElement.scrollWidth,viewport:innerWidth};
})()`);
const setPlaceFieldControl=(id,value,event='change')=>evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(String(value))};e.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));return true})()`);
const selectPlaceFieldPreset=value=>setPlaceFieldControl('preset',value);
async function checkPlaceFieldControls(size){
 const cases=[];
 const snapshot=async name=>{
  const state=await placeFieldState();
  assert(Number.isFinite(state.accuracy)&&state.correct.length===2&&state.supported.length===2&&state.unsupported.length===2&&state.decoded.length===3,'Invalid place-field score/support readout: '+size+' '+name);
  assert(state.width<=state.viewport+1,'Place-field controls caused overflow: '+size+' '+name);
  assert(Math.abs(state.accuracy-100*state.correct[0]/state.correct[1])<0.001,'Place-field main accuracy must retain ALL test windows');
  cases.push({name,...state});return state;
 };
 const baseline=await snapshot('default unequal occupancy and held-out decoding');
 assert(baseline.correct[0]===23&&baseline.correct[1]===60&&baseline.supported[0]===60&&baseline.unsupported[0]===0&&baseline.decoded[0]===60&&baseline.decoded[2]===0,'Default place-field recording/score differs from independent model reference');
 assert(baseline.missingRateBins===0&&/n=60/.test(baseline.errorText),'Default rate and decoded-error denominators must be explicit');
 await setPlaceFieldControl('cell',0);let state=await snapshot('display another cell');
 assert(state.cell===0&&state.windowCounts===baseline.windowCounts&&JSON.stringify(state.correct)===JSON.stringify(baseline.correct),'Cell selection must not resample or refit');
 await setPlaceFieldControl('cell',3);await setPlaceFieldControl('selectedBin',0);await setPlaceFieldControl('selectedWindow',2,'input');state=await snapshot('select bin and held-out window without resampling');
 assert(state.bin===0&&state.window===2&&JSON.stringify(state.trainingSignature)===JSON.stringify(baseline.trainingSignature),'Display selections must leave training records unchanged');
 await setPlaceFieldControl('selectedBin',5);await setPlaceFieldControl('selectedWindow',1,'input');
 await setPlaceFieldControl('prior','occupancy');state=await snapshot('change inference prior without changing recordings');
 assert(state.prior==='occupancy'&&state.correct[0]===21&&state.correct[1]===60,'Occupancy-prior example must use the same held-out score denominator');
 assert(JSON.stringify(state.trainingSignature)===JSON.stringify(baseline.trainingSignature)&&state.windowCounts===baseline.windowCounts,'Changing a prior must not generate new training/test recordings');
 await selectPlaceFieldPreset('remapped');state=await snapshot('test-only field shift with the old fitted decoder');
 assert(state.shift===2&&state.correct[0]===7&&state.correct[1]===60,'Default test-shift example mismatch');
 assert(JSON.stringify(state.trainingSignature)===JSON.stringify(baseline.trainingSignature)&&JSON.stringify(state.testTruth)!==JSON.stringify(baseline.testTruth),'Test-only remapping must leave training and fitted rates unchanged');
 await selectPlaceFieldPreset('missing');state=await snapshot('unvisited training bin remains in held-out denominator');
 assert(state.missingRateBins===1&&state.supported[0]===55&&state.unsupported[0]===5&&state.correct[1]===60&&state.decoded[0]===60,'Missing training support must not silently remove held-out windows');
 await setPlaceFieldControl('selectedWindow',6,'input');state=await snapshot('inspect unsupported true position');
 assert(state.selectedTrue===6&&/unvisited/i.test(state.selectedSupport)&&Number.parseInt(state.selectedPrediction)!==6,'An unvisited bin must be missing and excluded as a decoder candidate');
 await selectPlaceFieldPreset('noTraining');state=await snapshot('no training support gives explicit no-decodes');
 assert(state.missingRateBins===12&&state.correct[0]===0&&state.correct[1]===60&&state.supported[0]===0&&state.unsupported[0]===60&&state.decoded[0]===0&&state.decoded[2]===60,'No-support outcomes must retain all windows and report no decoder');
 assert(state.accuracy===0&&/unavailable.*0 decoded/i.test(state.errorText)&&state.selectedPrediction==='none','No-decodes must not fabricate a position or mean error');
 assert(state.windowCounts===baseline.windowCounts,'Removing training support must not alter held-out raw recordings');
 await selectPlaceFieldPreset('unequal');await evaluate("document.getElementById('resample').click()");state=await snapshot('explicit resample advances the recording seed');
 assert(state.seed===12346&&JSON.stringify(state.trainingSignature)!==JSON.stringify(baseline.trainingSignature),'Resampling must be explicit and reproducible through its new seed');
 await selectPlaceFieldPreset('unequal');await setPlaceFieldControl('selectedBin',5);
 return cases;
}

const olfactoryPath='simulators/olfactory-mixtures/';
const olfactionLessonPath='olfactory-coding/';
const chomskyLessonPath='_-chomsky/';
const tomLessonPath='theory-of-mind/';
const foundationPaths=['_-whats-it-like-to-be-a-bat/','materialism-and-mechanism/','the-problem-of-qualia/','the-organization-of-the-brain/','information-and-physical-computation/'];
const comparativePaths=['evolutionary-trends-in-directional-hearing/','_-template-2/','olfactory-network-dynamics/','cephalopod-brains/'];
const nextNeuralPaths=['_-cerebellum/','_-basal-ganglia-and-action-selection/','biosonar/','breathing-the-prebotc-eupnea-and-sighs/'];
const languagePaths=["consciousness-without-cortex/", "the-faculty-of-language-what-is-it-who-has-it-and-how-did-it-evolve/", "the-evolution-of-language-systems-in-the-human-brain/", "chomsky-without-language/", "thought-beyond-words/"];
const lastClassPaths=["evolution-of-human-cognition/", "social-intelligence/", "future-of-ai/", "neuroscience-story-and-reading/"];
const resource3Paths=["_-reinforcement-learning/", "_-short-unsolved-mystery-of-vision/", "_-deep-learning/", "_-conclusion-the-challenge-of-understanding-the-brain/", "electroreception/"];
const resource2Paths=["_-dendritic-computation/", "_-bursting-in-sensory-systems/", "_-cortical-microcircuits/", "_-spikes-vs-rates/", "_-sparse-representation/"];
const resource1Paths=["_-poetry-of-science/", "_-consciousness/", "_-computational-psychiatry/", "_-neural-fields/", "en-soi-and-pour-soi/"];
const olfactoryState=()=>evaluate(`(()=>{
 const s=OlfactoryApp.getState();
 return {params:s.params,rows:s.trial.rows,patterns:s.trial.patterns,pending:s.pending,
  selectedIndex:s.selectedIndex,selectedReceptor:s.selectedReceptor,time:s.time,phase:s.phase,
  width:document.documentElement.scrollWidth,viewport:innerWidth,
  normalization:document.getElementById('normalizationNote').textContent,
  exportDisabled:document.getElementById('exportData').disabled};
})()`);
const setOlfactoryControl=(id,value,event='change')=>evaluate(`(()=>{
 const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(String(value))};
 e.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));return true;
})()`);
async function captureOlfactoryExport(id){
 return evaluate(`(async()=>{
  const original=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
  let blob;
  URL.createObjectURL=function(value){blob=value;return original.call(this,value)};
  HTMLAnchorElement.prototype.click=function(){};
  try{
   document.getElementById(${JSON.stringify(id)}).click();
   for(let n=0;n<80&&!blob;n++)await new Promise(r=>setTimeout(r,25));
   if(!blob)throw Error('Export produced no Blob');
   if(blob.type.includes('csv'))return {type:blob.type,bytes:blob.size,text:await blob.text()};
   const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)});
   return {type:blob.type,bytes:blob.size,data};
  }finally{URL.createObjectURL=original;HTMLAnchorElement.prototype.click=click}
 })()`);
}
async function checkOlfactoryControls(size){
 const cases=[];
 const snapshot=async name=>{
  const s=await olfactoryState();
  assert(s.rows.length===4&&s.rows.every(r=>[r.A,r.B,r.mix,r.kdA,r.kdB].every(Number.isFinite)),'Invalid receptor response: '+size+' '+name);
  assert(s.width<=s.viewport+1,'Olfactory controls caused overflow: '+size+' '+name);
  for(const key of ['A','B','mix']){
   const raw=s.rows.map(r=>r[key]),total=raw.reduce((a,b)=>a+b,0);
   if(total===0)assert(s.patterns[key]===null,'Zero input must not manufacture a normalized identity');
   else assert(Math.abs(s.patterns[key].reduce((a,b)=>a+b,0)-1)<1e-12,'L1 pattern must sum to one');
  }
  cases.push({name,...s});return s;
 };
 let s=await snapshot('default matched-concentration competition');
 assert(Math.abs(s.rows[0].A-.45)<1e-12&&Math.abs(s.rows[0].mix-19/120)<1e-12,'Competition fixture differs from independent reference');
 await setOlfactoryControl('cB',0);s=await snapshot('A only');
 assert(s.rows.every(r=>r.mix===r.A&&r.B===0),'A-only comparison inconsistent');
 await setOlfactoryControl('cA',0);s=await snapshot('zero input');
 assert(s.rows.every(r=>r.A===0&&r.B===0&&r.mix===0)&&/unavailable|undefined|no response|zero/i.test(s.normalization),'Zero response must be explicit');
 await setOlfactoryControl('cB',20);s=await snapshot('B only at maximum concentration');
 assert(s.rows.every(r=>r.mix===r.B),'B-only comparison inconsistent');
 await setOlfactoryControl('preset','concentration');await snapshot('concentration-dependent saturation preset');
 await setOlfactoryControl('preset','equal-efficacy');await snapshot('equal efficacy preset');
 await setOlfactoryControl('preset','competition');
 await evaluate("document.getElementById('advanced').open=true");
 await setOlfactoryControl('r0_eA',0);await setOlfactoryControl('r0_eB',0);s=await snapshot('valid silent competitive receptor');
 assert(s.rows[0].A===0&&s.rows[0].B===0&&s.rows[0].mix===0,'Zero efficacy should not create activation');
 await setOlfactoryControl('preset','competition');
 const before=await olfactoryState();
 await setOlfactoryControl('cA','','input');s=await snapshot('temporary blank pauses pending edits');
 assert(s.pending&&s.exportDisabled&&s.params.cA===before.params.cA,'Pending edit must preserve last committed inputs and block export');
 await evaluate("document.getElementById('discardEdits').click()");s=await snapshot('discard pending edit');
 assert(!s.pending&&s.params.cA===before.params.cA,'Discard should restore committed setup');
 await setOlfactoryControl('kineticScale',.1);const fast=await snapshot('fast illustrative kinetics');
 await setOlfactoryControl('kineticScale',10);s=await snapshot('slow illustrative kinetics');
 assert(JSON.stringify(s.rows)===JSON.stringify(fast.rows),'Rate scaling must preserve equilibrium');
 await setOlfactoryControl('receptor',2);await evaluate("document.getElementById('reset').click();document.getElementById('step').click()");
 s=await snapshot('select a receptor and advance time');
 assert(s.selectedIndex===2&&s.time>0,'Kinetic selection did not advance');
 const csv=await captureOlfactoryExport('exportData');
 assert(csv.type.startsWith('text/csv')&&csv.bytes>1000,'CSV must contain a nonempty data payload');
 const csvHeader=csv.text.split('\n')[0].split(',');
 assert(csvHeader.length===52&&new Set(csvHeader).size===52,'CSV must preserve its complete unique field schema');
 for(const key of ['active_fraction','matched_A_alone','matched_B_alone','matched_mixture','kinetic_time_scale_s','selected_time_s','selected_phase','A_kon_uM_inverse_s_inverse','rate_units_json','population_normalization','source','method'])assert(csvHeader.includes(key),'CSV missing context field: '+key);
 assert(csv.text.trimEnd().split('\n').length===661,'CSV must include four equilibrium and 656 kinetic records');
 await fs.writeFile('dist/_qa/'+size+'-olfactory-export.csv',csv.text);
 const png=await captureOlfactoryExport('snapshot');
 assert(png.type==='image/png'&&png.bytes>5000&&png.data.startsWith('data:image/png;base64,'),'PNG export invalid');
 await fs.writeFile('dist/_qa/'+size+'-olfactory-export.png',Buffer.from(png.data.split(',')[1],'base64'));
 await setOlfactoryControl('preset','competition');
 await evaluate("document.getElementById('advanced').open=false");
 return cases;
}

try{
  for(let n=0;n<100;n++){try{if((await fetch('http://127.0.0.1:8765/')).ok)break}catch{}await wait(100)}
  const target=await request('Target.createTarget',{url:'about:blank'});
  sessionId=(await request('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
  const checks=[];
  await fs.mkdir('dist/_qa',{recursive:true});
  for(const [size,width,height,mobile] of [['desktop',1440,1000,false],['mobile',390,844,true]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
    for(const path of ['','syllabus/','calendar-spring-2027/','syllabus-spring-2025/','connections/','connections/when-does-an-ai-model-explain-a-brain/','oculomotor-system/','the-empty-brain/','2026/12/05/welcome-to-computational-neuroscience/','posts/','gallery/','gallery/#project-3096','spring-2020-midterm-book-choices/sarah-jo-mcgeady-on-the-deep-history-of-ourselves-the-four-billion-year-story-of-how-we-got-conscious-brains-by-joseph-ledoux/','search/?q=integrator',frogPath,crickPath,plasticityPath,itdPath,rfPath,creditPath,stdpPath,scalingPath,filterPath,mauthnerLessonPath,mauthnerPath,thalamusLessonPath,thalamicPath,placeLessonPath,placeFieldPath,olfactionLessonPath,olfactoryPath,chomskyLessonPath,tomLessonPath,...foundationPaths,...comparativePaths,...nextNeuralPaths,...languagePaths,...lastClassPaths,...resource1Paths,...resource2Paths,...resource3Paths,'marrs-three-levels-of-inquiry/']){
      const isITD=path===itdPath,isRF=path===rfPath,isCredit=path===creditPath,isSTDP=path===stdpPath,isFilter=path===filterPath,isMauthner=path===mauthnerPath,isThalamic=path===thalamicPath,isPlaceField=path===placeFieldPath,isOlfactory=path===olfactoryPath,isApp=isOlfactory||isITD||isRF||isCredit||isSTDP||isFilter||isMauthner||isThalamic||isPlaceField;
      const headingSelector=isApp?'main h1':'.entry-title,.page-title';
      activeAppURL=isApp?'http://127.0.0.1:8765/'+path:null;
      appDiagnostics=isApp?{javascriptErrors:[],resourceFailures:[]}:null;
      await send('Page.navigate',{url:'http://127.0.0.1:8765/'+path});
      const appReady=isOlfactory?'typeof OlfactoryModel!=="undefined" && typeof OlfactoryApp!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("totalMix")?.textContent))':isITD?'typeof ITDModel!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("currentScale")?.textContent))':isRF?'typeof RFModel!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("referenceGenerator")?.textContent))':isSTDP?'typeof STDPModel!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("pairUpdate")?.textContent))':isMauthner?'typeof MauthnerModel!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("meanM")?.textContent))':isThalamic?'typeof ThalamicModel!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("testCountConditioned")?.textContent))':isPlaceField?'typeof PlaceFieldModel!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("accuracy")?.textContent))':isFilter?'typeof SynapticModel!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("firstResponse")?.textContent))':'typeof CreditModel!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("loss")?.textContent))';
      for(let n=0;n<100;n++){await wait(100);if(await evaluate('document.readyState !== "loading" && !!document.querySelector('+JSON.stringify(headingSelector)+')'+(isApp?' && location.pathname==='+JSON.stringify('/'+path)+' && '+appReady:'')))break}
      await evaluate('document.fonts.ready.then(()=>true)');await wait(300);
      const result=await evaluate('({title:document.title,heading:document.querySelector('+JSON.stringify(headingSelector)+')?.innerText,width:document.documentElement.scrollWidth,viewport:innerWidth})');
      assert(result.heading,'Missing heading: '+path);
      assert(result.width<=result.viewport+1,'Horizontal overflow: '+size+' '+path+' '+JSON.stringify(result));
      if(isApp){
        result.simulatorCases=await (isOlfactory?checkOlfactoryControls(size):isITD?checkITDControls(size):isRF?checkRFControls(size):isSTDP?checkSTDPControls(size):isFilter?checkFilterControls(size):isMauthner?checkMauthnerControls(size):isThalamic?checkThalamicControls(size):isPlaceField?checkPlaceFieldControls(size):checkCreditControls(size));
        assert.equal(appDiagnostics.javascriptErrors.length,0,'Simulator JavaScript errors: '+JSON.stringify(appDiagnostics.javascriptErrors));
        assert.equal(appDiagnostics.resourceFailures.length,0,'Simulator resource failures: '+JSON.stringify(appDiagnostics.resourceFailures));
        result.diagnostics=appDiagnostics;
      }

      if(path===tomLessonPath){
        await evaluate("document.querySelector('#additional-resources figure img').scrollIntoView({block:'center'})");
        for(let n=0;n<50;n++){if(await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return i.complete&&i.naturalWidth>0})()"))break;await wait(100)}
        const lesson=await evaluate(`(()=>{
          const s=document.querySelector('#additional-resources'),i=s.querySelector('figure img');
          return {sections:document.querySelectorAll('#additional-resources').length,text:s.textContent,source:i.src,width:i.naturalWidth,height:i.naturalHeight,
            correction:!!s.querySelector('a[href="https://www.nature.com/articles/s41586-023-06263-6"]'),
            originalNoPreparation:document.querySelector('.entry-content').textContent.includes('You do not need to read/watch anything before class.')};
        })()`);
        assert(lesson.sections===1&&lesson.originalNoPreparation&&lesson.text.includes('No reading or viewing is required before class'),'Theory of mind must preserve no required preparation');
        assert(lesson.source.endsWith('/lesson-additions/theory-of-mind/belief-history.svg')&&lesson.width===480&&lesson.height===1000,'Theory-of-mind hypothetical schematic failed to load');
        assert(lesson.correction&&lesson.text.includes('Jamali')&&lesson.text.includes('Royka')&&lesson.text.includes('knowledge/ignorance'),'Theory-of-mind evidence guide must retain correction and competing explanations');
        result.theoryOfMind=lesson;
      }
      if(path===chomskyLessonPath){
        await evaluate("document.querySelector('#additional-resources figure img').scrollIntoView({block:'center'})");
        for(let n=0;n<50;n++){if(await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return i.complete&&i.naturalWidth>0})()"))break;await wait(100)}
        const lesson=await evaluate(`(()=>{
          const s=document.querySelector('#additional-resources'),i=s.querySelector('figure img'),table=s.querySelector('table');
          return {sections:document.querySelectorAll('#additional-resources').length,text:s.textContent,source:i.src,width:i.naturalWidth,height:i.naturalHeight,
            videos:document.querySelectorAll('iframe.youtube-player').length,tableFocusable:table.parentElement.tabIndex===0, oldOrwellLinks:[...document.querySelectorAll('a')].filter(a=>a.href.includes('npr.org/blogs/ombudsman/Politics_and_the_English_Language-1.pdf')).length, repairedOrwellLinks:[...document.querySelectorAll('a')].filter(a=>a.href.startsWith('https://www.orwellfoundation.com/the-orwell-foundation/orwell/essays-and-other-works/politics-and-the-english-language/')).length,
            columnWidths:Array.from(table.querySelectorAll('thead th')).map(c=>c.getBoundingClientRect().width)};
        })()`);
        assert(lesson.sections===1&&lesson.videos===3,'Chomsky must retain the original videos and append one resources section');
        assert(lesson.source.endsWith('/lesson-additions/chomsky/response-hierarchy.svg')&&lesson.width===720&&lesson.height===760,'Chomsky original teaching schematic failed to load');
        assert(lesson.text.includes('Graichen')&&lesson.text.includes('Cai')&&lesson.text.includes('Orwell'),'Missing approved Chomsky reading/access guides');
        assert(lesson.oldOrwellLinks===0&&lesson.repairedOrwellLinks>=2,'Verified Orwell repair must fix the original served link as well as provide the new guide link');
        assert(lesson.tableFocusable&&lesson.columnWidths.length===4&&lesson.columnWidths.every(x=>x>=150),'Chomsky note-taking grid needs legible scrollable columns');
        result.chomsky=lesson;
      }
      if(path===olfactionLessonPath){
        const section=await evaluate(`(()=>{
          const s=document.querySelector('#additional-resources');
          return {count:document.querySelectorAll('#additional-resources').length,
            text:s?.textContent,catania:!!document.querySelector('#catania-olfaction'),
            app:s?.querySelector('a[href*="simulators/olfactory-mixtures/"]')?.href,
            image:s?.querySelector('figure img')?.src};
        })()`);
        assert(section.count===1&&section.catania&&section.text.includes('Wachowiak')&&section.text.includes('Karadas')&&section.app,'Missing approved olfaction resources or preserved Catania section');
        assert(section.image?.endsWith('/lesson-additions/olfactory-coding/response-patterns.svg'),'Olfaction illustration must use its new local SVG route');
        await evaluate("document.querySelector('#additional-resources').scrollIntoView({block:'start'})");
        result.olfactionResources=section;
      }
      if(path===placeLessonPath){
        await evaluate("document.querySelector('#additional-resources figure img').scrollIntoView({block:'center'})");
        for(let n=0;n<50;n++){if(await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return i.complete&&i.naturalWidth>0})()"))break;await wait(100)}
        const illustration=await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return {src:i.src,width:i.naturalWidth,height:i.naturalHeight,origin:location.origin}})()");
        assert(illustration.src===illustration.origin+'/lesson-additions/place-field-sampling/figure.png'&&illustration.width===1200&&illustration.height===2100,'Place-cell illustration route/dimensions failed: '+JSON.stringify(illustration));
        result.illustration=illustration;
      }
      if(path===thalamusLessonPath){
        await evaluate("document.querySelector('#additional-resources figure img').scrollIntoView({block:'center'})");
        for(let n=0;n<50;n++){if(await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return i.complete&&i.naturalWidth>0})()"))break;await wait(100)}
        const illustration=await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return {src:i.src,width:i.naturalWidth,height:i.naturalHeight,origin:location.origin}})()");
        assert(illustration.src===illustration.origin+'/lesson-additions/thalamic-firing/figure.png'&&illustration.width===1200&&illustration.height===2655,'Thalamic illustration route/dimensions failed: '+JSON.stringify(illustration));
        result.illustration=illustration;
      }
      if(path===mauthnerLessonPath){
        await evaluate("document.querySelector('main figure img').scrollIntoView({block:'center'})");
        for(let n=0;n<50;n++){if(await evaluate("(()=>{const i=document.querySelector('main figure img');return i.complete&&i.naturalWidth>0})()"))break;await wait(100)}
        const illustration=await evaluate("(()=>{const i=document.querySelector('main figure img');return {src:i.src,width:i.naturalWidth,height:i.naturalHeight,origin:location.origin}})()");
        assert(illustration.src===illustration.origin+'/lesson-additions/mauthner/figure.png'&&illustration.width===1100&&illustration.height===1400,'Mauthner illustration must load from the local CN assets: '+JSON.stringify(illustration));
        result.illustration=illustration;
      }
      if(path===scalingPath){
        await evaluate("document.querySelector('#additional-resources figure img').scrollIntoView({block:'center'})");
        for(let n=0;n<50;n++){if(await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return i.complete&&i.naturalWidth>0})()"))break;await wait(100)}
        const illustration=await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return {src:i.src,width:i.naturalWidth,height:i.naturalHeight,origin:location.origin}})()");
        assert(illustration.src===illustration.origin+'/lesson-additions/synaptic-filtering/figure.png'&&illustration.width===1200&&illustration.height===1425,'Scaling illustration route/dimensions failed: '+JSON.stringify(illustration));
        const notes=await evaluate("document.querySelector('#reading-and-source-guide').parentElement.textContent");
        assert(notes.includes('cultured networks')&&notes.includes('temporal asymmetry')&&notes.includes('finite nonnegative interval'),'Missing approved transcription/stability guide');
        result.illustration=illustration;
      }
      if(path===plasticityPath){
        await evaluate("document.querySelector('#additional-resources figure img').scrollIntoView({block:'center'})");
        for(let n=0;n<50;n++){if(await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return i.complete&&i.naturalWidth>0})()"))break;await wait(100)}
        const illustration=await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return {src:i.src,width:i.naturalWidth,height:i.naturalHeight,origin:location.origin}})()");
        assert(illustration.src===illustration.origin+'/lesson-additions/stdp/figure.png'&&illustration.width===720&&illustration.height===1000,'STDP illustration route/dimensions failed: '+JSON.stringify(illustration));
        result.illustration=illustration;
      }
      if(path===crickPath){
        await evaluate("document.querySelector('#additional-resources figure img').scrollIntoView({block:'center'})");
        for(let n=0;n<50;n++){if(await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img');return i.complete&&i.naturalWidth>0})()"))break;await wait(100)}
        const illustration=await evaluate("(()=>{const i=document.querySelector('#additional-resources figure img'),a=document.querySelector('#additional-resources figure a');return {src:i.src,width:i.naturalWidth,height:i.naturalHeight,svg:a.href,origin:location.origin}})()");
        assert(illustration.src===illustration.origin+'/lesson-additions/credit-assignment/figure.png'&&illustration.svg===illustration.origin+'/lesson-additions/credit-assignment/figure.svg','Crick illustration must use the CN local asset route: '+JSON.stringify(illustration));
        assert(illustration.width===720&&illustration.height===985,'Crick illustration did not load with its reviewed dimensions');
        result.illustration=illustration;
      }
      if(path===frogPath){
        const table=await evaluate(`(()=>{const t=document.querySelector('#additional-resources table');return {widths:Array.from(t.querySelectorAll('tbody tr:first-child td')).map(c=>c.getBoundingClientRect().width),wraps:Array.from(t.querySelectorAll('tbody tr:first-child td')).map(c=>getComputedStyle(c).whiteSpace),focusable:t.parentElement.tabIndex===0}})()`);
        assert(table.widths.length===3&&table.widths.every(w=>w>=150)&&Math.max(...table.widths)-Math.min(...table.widths)<2,'Frog evidence table columns became unbalanced: '+JSON.stringify(table));
        assert(table.wraps.every(value=>value==='normal')&&table.focusable,'Frog evidence table must wrap text and allow keyboard access to its scroll region');
        result.evidenceTable=table;
      }
      if(path.startsWith('gallery/') || path.startsWith('spring-2020-midterm-book-choices/')){
        for(let n=0;n<100;n++){if(await evaluate('!!document.querySelector("details.gallery-project")'))break;await wait(100)}
        assert.equal(await evaluate('document.querySelectorAll("details.gallery-project").length'),35,'Missing Gallery projects');
        if(path==='gallery/'){
          assert.equal(await evaluate('document.querySelectorAll("details.gallery-project[open]").length'),0,'Gallery should start compact');
          await evaluate('document.querySelector("details.gallery-project summary").click()');
          assert(await evaluate('document.querySelector("details.gallery-project").open'),'Gallery title did not expand');
        }else{
          const id=path.startsWith('gallery/')?'project-3096':'project-2856';
          assert(await evaluate('document.getElementById('+JSON.stringify(id)+')?.open'),'Project bookmark did not open its work');
        }
      }
      if(path.startsWith('search/')){
        for(let n=0;n<50;n++){if(await evaluate('document.querySelectorAll("#search-results section").length>0'))break;await wait(100)}
        assert(await evaluate('document.querySelectorAll("#search-results section").length>0'),'Missing search results');
        await evaluate('document.getElementById("site-search").value="hippocampal";document.getElementById("site-search").closest("form").requestSubmit()');
        await wait(200);
        assert((await evaluate('document.getElementById("search-status").textContent')).includes('hippocampal'),'Search submit did not update');
      }
      if(!path&&mobile){
        assert(await evaluate('(()=>{const b=document.querySelector(".menu-toggle");b.click();const opened=getComputedStyle(document.getElementById("primary-menu")).display!=="none";b.click();return opened&&b.getAttribute("aria-expanded")==="false"})()'),'Mobile menu did not open and close');
      }
      if(!path||path==='oculomotor-system/'||path==='calendar-spring-2027/'||path==='syllabus/'||path===frogPath||path===crickPath||path===plasticityPath||path===scalingPath||path===mauthnerLessonPath||path===thalamusLessonPath||path===placeLessonPath||path===olfactionLessonPath||path===chomskyLessonPath||path===tomLessonPath||foundationPaths.includes(path)||comparativePaths.includes(path)||nextNeuralPaths.includes(path)||languagePaths.includes(path)||lastClassPaths.includes(path)||resource1Paths.includes(path)||resource2Paths.includes(path)||resource3Paths.includes(path)||path==='the-empty-brain/'||isApp){
        const image=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height:Math.min(6500,await evaluate('document.documentElement.scrollHeight')),scale:1}});
        await fs.writeFile('dist/_qa/'+size+'-'+(resource1Paths.includes(path)?'resource1-'+path.replace(/\W+/g,'-'):resource2Paths.includes(path)?'resource2-'+path.replace(/\W+/g,'-'):resource3Paths.includes(path)?'resource3-'+path.replace(/\W+/g,'-'):lastClassPaths.includes(path)?'class-'+path.replace(/\W+/g,'-'):languagePaths.includes(path)?'language-'+path.replace(/\W+/g,'-'):nextNeuralPaths.includes(path)?'neural-'+path.replace(/\W+/g,'-'):comparativePaths.includes(path)?'comparative-'+path.replace(/\W+/g,'-'):foundationPaths.includes(path)||path==='the-empty-brain/'?'foundation-'+path.replace(/\W+/g,'-'):path===tomLessonPath?'theory-of-mind-lesson':path===chomskyLessonPath?'chomsky-lesson':isOlfactory?'olfactory-mixtures':path===olfactionLessonPath?'olfaction-lesson':isITD?'itd-coincidence':isRF?'receptive-field':isCredit?'credit-assignment':isSTDP?'stdp':isFilter?'synaptic-filtering':isMauthner?'mauthner-integration':isThalamic?'thalamic-firing':isPlaceField?'place-field-sampling':path===placeLessonPath?'placecells-lesson':path===thalamusLessonPath?'thalamus-lesson':path===mauthnerLessonPath?'mauthner-lesson':path===scalingPath?'scaling-lesson':path===plasticityPath?'stdp-lesson':path===frogPath?'frog-lesson':path===crickPath?'crick-lesson':path?'integrators':'home')+'.png',Buffer.from(image.data,'base64'));
      }
      checks.push({size,path,...result});
    }
  }
  assert.equal(checks.length,142,'Desktop/mobile target coverage must include all existing and new routes');
  await fs.writeFile('dist/_qa/browser-checks.json',JSON.stringify({checks,passed:true},null,2));
  console.log(JSON.stringify({browserChecks:checks.length,passed:true}));
}finally{chrome.kill('SIGTERM');server.kill('SIGTERM')}
