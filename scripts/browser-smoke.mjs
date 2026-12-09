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
try{
  for(let n=0;n<100;n++){try{if((await fetch('http://127.0.0.1:8765/')).ok)break}catch{}await wait(100)}
  const target=await request('Target.createTarget',{url:'about:blank'});
  sessionId=(await request('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
  const checks=[];
  await fs.mkdir('dist/_qa',{recursive:true});
  for(const [size,width,height,mobile] of [['desktop',1440,1000,false],['mobile',390,844,true]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
    for(const path of ['','syllabus/','calendar-spring-2027/','syllabus-spring-2025/','connections/','connections/when-does-an-ai-model-explain-a-brain/','oculomotor-system/','the-empty-brain/','2026/12/05/welcome-to-computational-neuroscience/','posts/','gallery/','gallery/#project-3096','spring-2020-midterm-book-choices/sarah-jo-mcgeady-on-the-deep-history-of-ourselves-the-four-billion-year-story-of-how-we-got-conscious-brains-by-joseph-ledoux/','search/?q=integrator',frogPath,itdPath,rfPath]){
      const isITD=path===itdPath,isRF=path===rfPath,isApp=isITD||isRF;
      const headingSelector=isApp?'main h1':'.entry-title,.page-title';
      activeAppURL=isApp?'http://127.0.0.1:8765/'+path:null;
      appDiagnostics=isApp?{javascriptErrors:[],resourceFailures:[]}:null;
      await send('Page.navigate',{url:'http://127.0.0.1:8765/'+path});
      for(let n=0;n<100;n++){await wait(100);if(await evaluate('document.readyState !== "loading" && !!document.querySelector('+JSON.stringify(headingSelector)+')'+(isApp?' && location.pathname==='+JSON.stringify('/'+path)+(isITD?' && typeof ITDModel!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("currentScale")?.textContent))':' && typeof RFModel!=="undefined" && Number.isFinite(Number.parseFloat(document.getElementById("referenceGenerator")?.textContent))'):'')))break}
      await evaluate('document.fonts.ready.then(()=>true)');await wait(300);
      const result=await evaluate('({title:document.title,heading:document.querySelector('+JSON.stringify(headingSelector)+')?.innerText,width:document.documentElement.scrollWidth,viewport:innerWidth})');
      assert(result.heading,'Missing heading: '+path);
      assert(result.width<=result.viewport+1,'Horizontal overflow: '+size+' '+path+' '+JSON.stringify(result));
      if(isApp){
        result.simulatorCases=await (isITD?checkITDControls(size):checkRFControls(size));
        assert.equal(appDiagnostics.javascriptErrors.length,0,'Simulator JavaScript errors: '+JSON.stringify(appDiagnostics.javascriptErrors));
        assert.equal(appDiagnostics.resourceFailures.length,0,'Simulator resource failures: '+JSON.stringify(appDiagnostics.resourceFailures));
        result.diagnostics=appDiagnostics;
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
      if(!path||path==='oculomotor-system/'||path==='calendar-spring-2027/'||path==='syllabus/'||path===frogPath||isApp){
        const image=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height:Math.min(6500,await evaluate('document.documentElement.scrollHeight')),scale:1}});
        await fs.writeFile('dist/_qa/'+size+'-'+(isITD?'itd-coincidence':isRF?'receptive-field':path===frogPath?'frog-lesson':path?'integrators':'home')+'.png',Buffer.from(image.data,'base64'));
      }
      checks.push({size,path,...result});
    }
  }
  await fs.writeFile('dist/_qa/browser-checks.json',JSON.stringify({checks,passed:true},null,2));
  console.log(JSON.stringify({browserChecks:checks.length,passed:true}));
}finally{chrome.kill('SIGTERM');server.kill('SIGTERM')}
