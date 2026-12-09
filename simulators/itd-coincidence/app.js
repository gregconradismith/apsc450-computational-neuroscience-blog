/* CN-only ITD teaching interface. Exact responses are supplied by model.js;
   animation reveals a fixed trial and never changes the equations. */
(function(root){
  'use strict';
  const PRESETS=Object.freeze({
    matched:{itd:200,dL:300,dR:100,tauM:200,tauS:50},
    uncompensated:{itd:200,dL:0,dR:0,tauM:200,tauS:50},
    reversed:{itd:-200,dL:300,dR:100,tauM:200,tauS:50},
    narrow:{itd:200,dL:300,dR:100,tauM:50,tauS:50},
    broad:{itd:200,dL:300,dR:100,tauM:1000,tauS:50}
  });
  const SPEEDS=[.00001,.0001,.001,.01,.1,1];
  const csvCell=value=>{const s=value===null?'':String(value);return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;};
  const csv=(header,rows)=>[header,...rows].map(row=>row.map(csvCell).join(',')).join('\n')+'\n';

  class Controller{
    constructor(model=root.ITDModel,onChange=()=>{}){
      this.model=model;this.onChange=onChange;this.speed=.001;this.timeView='full';
      this.recompute({...model.defaults},null);
    }
    changed(message){this.onChange(message);return this;}
    recompute(values,message='New trial computed. Full response shown; previous playback was cleared.'){
      // Compute before assignment so invalid parameters cannot partially change a trial.
      const params=this.model.validateParams(values),trial=this.model.trial(params),tuning=this.model.tuningCurve(params);
      this.params=params;this.trial=trial;this.tuning=tuning;this.cursor=trial.horizon;this.playing=false;
      return message===null?this:this.changed(message);
    }
    setParameters(patch){return this.recompute({...this.params,...patch});}
    preset(name){if(!Object.hasOwn(PRESETS,name))throw new Error('Choose a listed starting comparison.');return this.recompute({...PRESETS[name]});}
    swapDelays(){return this.setParameters({dL:this.params.dR,dR:this.params.dL});}
    toggle(){
      if(this.playing){this.playing=false;return this.changed('Playback paused.');}
      if(this.cursor>=this.trial.horizon)this.cursor=0;
      this.playing=true;return this.changed('Replaying the current trial. Full-trial predictions remain visible.');
    }
    pause(){this.playing=false;return this.changed('Playback paused.');}
    restart(){this.cursor=0;this.playing=false;return this.changed('Paused at t = 0. Choose Play to reveal this trial.');}
    showFull(){this.cursor=this.trial.horizon;this.playing=false;return this.changed('Full trial shown.');}
    seek(time){
      if(!Number.isFinite(time)||time<0||time>this.trial.horizon)throw new Error('Replay time must lie within this trial.');
      this.cursor=time;this.playing=false;return this.changed('Playback position selected.');
    }
    setSpeed(speed){if(!SPEEDS.includes(speed))throw new Error('Choose a listed playback speed.');this.speed=speed;return this.changed('Playback speed changed. The trial and its predictions are unchanged.');}
    setTimeView(view){if(!['full','arrivals'].includes(view))throw new Error('Choose a listed response window.');this.timeView=view;return this.changed('Response time window changed.');}
    frame(elapsedMs){
      if(!Number.isFinite(elapsedMs)||elapsedMs<0)throw new Error('Elapsed playback time must be finite and nonnegative.');
      if(!this.playing)return;
      // Both physical/model times use microseconds; wall input is milliseconds.
      this.cursor=Math.min(this.trial.horizon,this.cursor+Math.min(elapsedMs,250)*1000*this.speed);
      if(this.cursor>=this.trial.horizon){this.playing=false;this.changed('Replay complete. Full trial shown.');}
    }
    timeDomain(){
      if(this.timeView==='full')return [0,this.trial.horizon];
      const a=this.trial.arrivals;
      return [Math.max(0,Math.min(a.aL,a.aR)-100),Math.min(this.trial.horizon,Math.max(a.aL,a.aR)+500)];
    }
    visiblePoints(){
      const points=this.trial.points.filter(p=>p.t<=this.cursor);
      if(!points.length||points[points.length-1].t!==this.cursor)points.push(this.model.responseAt(this.cursor,this.params));
      return points;
    }
    toTrialCSV(){
      const p=this.params,t=this.trial;
      return csv(['time_us','left_current_au','right_current_au','left_response_au','right_response_au','total_response_au','criterion','external_itd_us','left_internal_delay_us','right_internal_delay_us','tau_membrane_us','tau_synapse_us','isolated_input_peak','current_amplitude_au','full_trial_peak','full_trial_peak_time_us','first_criterion_crossing_us','event'],
        t.points.map(x=>[x.t,x.iL,x.iR,x.vL,x.vR,x.v,t.threshold,p.itd,p.dL,p.dR,p.tauM,p.tauS,1,t.normalization.currentAmplitude,t.peak.value,t.peak.t,t.crossing,x.event||'']));
    }
    toTuningCSV(){
      const p=this.params;
      return csv(['external_itd_us','peak_response_au','peak_time_us','criterion_reached','criterion','left_internal_delay_us','right_internal_delay_us','tau_membrane_us','tau_synapse_us','isolated_input_peak','current_amplitude_au'],
        this.tuning.map(x=>[x.itd,x.peak,x.tPeak,x.detected?1:0,this.trial.threshold,p.dL,p.dR,p.tauM,p.tauS,1,this.trial.normalization.currentAmplitude]));
    }
  }

  const COLOR={ink:'#26313b',muted:'#697174',grid:'#e4ded3',left:'#28549b',right:'#b44b2b',criterion:'#76519c',selected:'#a04573',aligned:'#26745c'};
  function number(x){if(Math.abs(x)<1e-10)return '0';if(Math.abs(x)>=100000||(Math.abs(x)<.001&&x!==0))return x.toExponential(3);return String(Number(x.toPrecision(5)));}
  const signed=x=>(x>0?'+':'')+number(x);

  function boot(document,env=root){
    const $=id=>document.getElementById(id);
    const control=new Controller(env.ITDModel,message=>{if(message)setStatus(message);sync();draw();});
    const canvases=['arrivals','currents','membrane','tuning'].map($);
    let lastFrame=null;
    function setStatus(message,error=false){$('trialStatus').textContent=message;$('trialStatus').classList.toggle('error',error);}
    function sync(){
      const p=control.params,t=control.trial,a=t.arrivals;
      for(const key of ['itd','dL','dR','tauM']){$(key).value=String(p[key]);$(key+'Slider').value=String(p[key]);}
      $('preset').value=Object.entries(PRESETS).find(([,preset])=>Object.keys(preset).every(key=>p[key]===preset[key]))?.[0]||'custom';
      $('speed').value=String(control.speed);$('timeView').value=control.timeView;
      $('play').textContent=control.playing?'Pause':control.cursor>=t.horizon?'Replay':'Play';
      $('play').setAttribute('aria-pressed',String(control.playing));
      $('scrub').max=String(t.horizon);$('scrub').step=String(t.horizon/10000);
      $('compensation').textContent=`${signed(a.compensation)} µs`;
      $('mismatch').textContent=`${signed(a.mismatch)} µs`;
      $('peakValue').textContent=`${number(t.peak.value)} a.u.`;
      $('crossing').textContent=t.crossing===null?'Not reached':`${number(t.crossing)} µs`;
      for(const [id,key] of [['earL','tL'],['earR','tR'],['detectorL','aL'],['detectorR','aR']])$(id).textContent=`${number(a[key])} µs`;
      $('currentScale').textContent=number(t.normalization.currentAmplitude);
      $('tuningNote').textContent=Math.abs(a.compensation)>600?`Perfect alignment would require ITD ${signed(a.compensation)} µs, outside the displayed −600 to +600 µs range.`:'Positive ITD means the left ear leads. Internal delays stay fixed while external ITD varies along this curve.';
      updatePlayback();
    }
    function updatePlayback(){
      $('scrub').value=String(control.cursor);
      $('replayTime').textContent=`${number(control.cursor)} µs`;
      $('responseNow').textContent=`${number(env.ITDModel.responseAt(control.cursor,control.params).v)} a.u.`;
    }
    function fit(canvas){
      const width=Math.max(220,canvas.clientWidth||canvas.width),height=canvas.clientHeight||canvas.height,ratio=env.devicePixelRatio||1;
      if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);}
      const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);ctx.fillStyle='#fffefa';ctx.fillRect(0,0,width,height);ctx.font='11px system-ui,sans-serif';
      return {ctx,width,height};
    }
    function axes(box,xmin,xmax,ymin,ymax,xlabel,ylabel,yTicks){
      const {ctx,width,height}=box,m={l:53,r:17,t:18,b:37},w=width-m.l-m.r,h=height-m.t-m.b;
      const X=x=>m.l+(x-xmin)/(xmax-xmin)*w,Y=y=>height-m.b-(y-ymin)/(ymax-ymin)*h;
      ctx.setLineDash([]);ctx.lineWidth=1;ctx.textAlign='right';ctx.textBaseline='middle';
      for(const y of yTicks||[0,1,2,3,4].map(i=>ymin+(ymax-ymin)*i/4)){
        ctx.strokeStyle=COLOR.grid;ctx.beginPath();ctx.moveTo(m.l,Y(y));ctx.lineTo(width-m.r,Y(y));ctx.stroke();ctx.fillStyle=COLOR.muted;ctx.fillText(number(y),m.l-7,Y(y));
      }
      ctx.textAlign='center';ctx.textBaseline='top';
      for(let i=0;i<=4;i++){const x=xmin+(xmax-xmin)*i/4;ctx.strokeStyle=COLOR.grid;ctx.beginPath();ctx.moveTo(X(x),m.t);ctx.lineTo(X(x),height-m.b);ctx.stroke();ctx.fillStyle=COLOR.muted;ctx.fillText(number(x),X(x),height-m.b+6);}
      ctx.fillStyle=COLOR.ink;ctx.fillText(xlabel,m.l+w/2,height-13);
      if(ylabel){ctx.save();ctx.translate(12,m.t+h/2);ctx.rotate(-Math.PI/2);ctx.fillText(ylabel,0,0);ctx.restore();}
      return {X,Y,m,w,h,xmin,xmax};
    }
    function clip(box,a,fn){const ctx=box.ctx;ctx.save();ctx.beginPath();ctx.rect(a.m.l,a.m.t,a.w,a.h);ctx.clip();fn();ctx.restore();}
    function line(ctx,points,X,Y,key,color,dash=[],width=1.8){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();points.forEach((p,i)=>{if(i===0)ctx.moveTo(X(p.t),Y(p[key]));else ctx.lineTo(X(p.t),Y(p[key]));});ctx.stroke();ctx.setLineDash([]);}
    function diamond(ctx,x,y,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.closePath();ctx.fill();}
    function criterion(ctx,a){ctx.strokeStyle=COLOR.criterion;ctx.lineWidth=1.4;ctx.setLineDash([2,4]);ctx.beginPath();ctx.moveTo(a.X(a.xmin),a.Y(1.5));ctx.lineTo(a.X(a.xmax),a.Y(1.5));ctx.stroke();ctx.setLineDash([]);}
    function cursor(ctx,a){if(control.cursor<a.xmin||control.cursor>a.xmax)return;ctx.strokeStyle='#666c7280';ctx.lineWidth=1;ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(a.X(control.cursor),a.m.t);ctx.lineTo(a.X(control.cursor),a.m.t+a.h);ctx.stroke();ctx.setLineDash([]);}
    function drawArrivals(){
      const box=fit($('arrivals')),{ctx,width,height}=box,a=control.trial.arrivals;
      const left=52,right=18,top=32,bottom=35,max=Math.max(a.aL,a.aR)+150;
      const X=t=>left+t/max*(width-left-right),yL=top+35,yR=top+105;
      ctx.lineWidth=1;ctx.strokeStyle=COLOR.grid;ctx.textAlign='center';ctx.textBaseline='top';
      for(let i=0;i<=4;i++){const t=max*i/4;ctx.beginPath();ctx.moveTo(X(t),top);ctx.lineTo(X(t),height-bottom);ctx.stroke();ctx.fillStyle=COLOR.muted;ctx.fillText(number(t),X(t),height-bottom+6);}
      ctx.fillStyle=COLOR.ink;ctx.fillText('time (µs)',left+(width-left-right)/2,height-13);
      for(const row of [{label:'Left',ear:a.tL,det:a.aL,delay:control.params.dL,y:yL,color:COLOR.left},{label:'Right',ear:a.tR,det:a.aR,delay:control.params.dR,y:yR,color:COLOR.right}]){
        ctx.textAlign='right';ctx.textBaseline='middle';ctx.fillStyle=row.color;ctx.fillText(row.label,left-8,row.y);
        ctx.strokeStyle='#c9c5bd';ctx.setLineDash([]);ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(X(row.ear),row.y);ctx.lineTo(X(row.det),row.y);ctx.stroke();
        if(control.cursor>=row.ear){ctx.strokeStyle=row.color;ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(X(row.ear),row.y);ctx.lineTo(X(Math.min(row.det,control.cursor)),row.y);ctx.stroke();}
        ctx.strokeStyle=row.color;ctx.lineWidth=2;ctx.fillStyle=control.cursor>=row.ear?row.color:'#fffefa';ctx.beginPath();ctx.arc(X(row.ear),row.y,5,0,2*Math.PI);ctx.fill();ctx.stroke();
        if(control.cursor>=row.det)diamond(ctx,X(row.det),row.y,6,row.color);else{ctx.strokeStyle=row.color;ctx.beginPath();ctx.moveTo(X(row.det),row.y-6);ctx.lineTo(X(row.det)+6,row.y);ctx.lineTo(X(row.det),row.y+6);ctx.lineTo(X(row.det)-6,row.y);ctx.closePath();ctx.stroke();}
        ctx.textAlign='center';ctx.textBaseline='bottom';ctx.fillStyle=row.color;ctx.fillText(`${number(row.delay)} µs`,(X(row.ear)+X(row.det))/2,row.y-10);
      }
      if(a.mismatch===0){ctx.strokeStyle=COLOR.aligned;ctx.lineWidth=1.5;ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(X(a.aL),yL-23);ctx.lineTo(X(a.aL),yR+18);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=COLOR.aligned;ctx.textAlign='center';ctx.textBaseline='bottom';ctx.fillText('aligned',X(a.aL),top-4);}
    }
    function drawCurrents(points){
      const box=fit($('currents')),[start,end]=control.timeDomain(),scale=control.trial.normalization.currentAmplitude;
      const a=axes(box,start,end,0,Math.ceil(scale*1.1),'time (µs)','current (a.u.)');
      clip(box,a,()=>{line(box.ctx,points,a.X,a.Y,'iL',COLOR.left);line(box.ctx,points,a.X,a.Y,'iR',COLOR.right,[7,4]);cursor(box.ctx,a);});
    }
    function drawMembrane(points){
      const box=fit($('membrane')),[start,end]=control.timeDomain(),a=axes(box,start,end,0,2.2,'time (µs)','response (a.u.)',[0,.5,1,1.5,2]);
      clip(box,a,()=>{criterion(box.ctx,a);line(box.ctx,points,a.X,a.Y,'vL',COLOR.left);line(box.ctx,points,a.X,a.Y,'vR',COLOR.right,[7,4]);line(box.ctx,points,a.X,a.Y,'v',COLOR.ink,[],2.6);cursor(box.ctx,a);if(control.cursor>=control.trial.peak.t)diamond(box.ctx,a.X(control.trial.peak.t),a.Y(control.trial.peak.value),4.5,COLOR.ink);});
    }
    function drawTuning(){
      const box=fit($('tuning')),a=axes(box,-600,600,0,2.2,'external ITD (µs)','peak (a.u.)',[0,.5,1,1.5,2]),ctx=box.ctx;
      clip(box,a,()=>{
        criterion(ctx,a);ctx.strokeStyle=COLOR.aligned;ctx.lineWidth=1.4;ctx.setLineDash([6,4]);ctx.beginPath();ctx.moveTo(a.X(control.trial.arrivals.compensation),a.Y(0));ctx.lineTo(a.X(control.trial.arrivals.compensation),a.Y(2.2));ctx.stroke();ctx.setLineDash([]);
        line(ctx,control.tuning.map(p=>({t:p.itd,value:p.peak})),a.X,a.Y,'value',COLOR.ink,[],2.2);
        ctx.strokeStyle=COLOR.selected;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(a.X(control.params.itd),a.Y(0));ctx.lineTo(a.X(control.params.itd),a.Y(control.trial.peak.value));ctx.stroke();ctx.fillStyle=COLOR.selected;ctx.beginPath();ctx.arc(a.X(control.params.itd),a.Y(control.trial.peak.value),5,0,2*Math.PI);ctx.fill();
      });
    }
    function draw(){updatePlayback();drawArrivals();const points=control.visiblePoints();drawCurrents(points);drawMembrane(points);drawTuning();}
    function action(fn){try{fn();}catch(error){setStatus(error.message,true);sync();draw();}}
    function checked(id){const raw=$(id).value;if(raw.trim()==='')throw new Error('Enter a value before changing this parameter.');const value=Number(raw),bound=env.ITDModel.bounds[id];if(!Number.isFinite(value)||value<bound.min||value>bound.max)throw new Error(`${id} must be between ${bound.min} and ${bound.max} µs.`);return value;}
    for(const key of ['itd','dL','dR','tauM']){
      $(key).addEventListener('change',()=>action(()=>control.setParameters({[key]:checked(key)})));
      $(key+'Slider').addEventListener('input',()=>action(()=>control.setParameters({[key]:Number($(key+'Slider').value)})));
    }
    $('preset').addEventListener('change',()=>action(()=>control.preset($('preset').value)));
    $('swap').addEventListener('click',()=>action(()=>control.swapDelays()));
    $('speed').addEventListener('change',()=>action(()=>control.setSpeed(Number($('speed').value))));
    $('timeView').addEventListener('change',()=>action(()=>control.setTimeView($('timeView').value)));
    $('scrub').addEventListener('input',()=>action(()=>control.seek(Number($('scrub').value))));
    $('play').addEventListener('click',()=>action(()=>{control.toggle();lastFrame=null;}));
    $('restart').addEventListener('click',()=>action(()=>{control.restart();lastFrame=null;}));
    $('full').addEventListener('click',()=>action(()=>control.showFull()));
    function save(blob,name){const url=env.URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();env.setTimeout(()=>env.URL.revokeObjectURL(url),1000);}
    $('exportTrial').addEventListener('click',()=>action(()=>{save(new env.Blob([control.toTrialCSV()],{type:'text/csv;charset=utf-8'}),'cn-itd-trial.csv');setStatus('Full trial CSV exported.');}));
    $('exportTuning').addEventListener('click',()=>action(()=>{save(new env.Blob([control.toTuningCSV()],{type:'text/csv;charset=utf-8'}),'cn-itd-tuning.csv');setStatus('Tuning CSV exported.');}));
    $('snapshot').addEventListener('click',()=>action(()=>{
      draw();const image=document.createElement('canvas');image.width=1440;image.height=1070;const ctx=image.getContext('2d');ctx.fillStyle='#f7f4ed';ctx.fillRect(0,0,image.width,image.height);ctx.fillStyle=COLOR.ink;ctx.font='bold 32px system-ui';ctx.fillText('Computational Neuroscience · Timing & coincidence',30,47);
      ctx.font='18px system-ui';const p=control.params,t=control.trial;
      ctx.fillText(`ITD ${signed(p.itd)} µs  |  internal delays L=${p.dL}, R=${p.dR} µs  |  τM=${p.tauM}, τS=${p.tauS} µs`,30,82);
      ctx.fillText(`Full peak ${number(t.peak.value)} at ${number(t.peak.t)} µs  |  criterion 1.5: ${t.crossing===null?'not reached':number(t.crossing)+' µs'}  |  replay t=${number(control.cursor)} µs`,30,111);
      for(const [id,title,x,y,w,h] of [['arrivals','Ear ○ → detector ◆ arrivals (µs)',30,145,680,300],['currents','Currents: left solid blue / right dashed orange',730,145,680,300],['membrane','Response: total dark; criterion 1.5 dotted',30,515,680,360],['tuning','Tuning: selected ●; compensated ITD dashed',730,515,680,360]]){ctx.font='bold 17px system-ui';ctx.fillStyle=COLOR.ink;ctx.fillText(title,x,y+20);ctx.drawImage($(id),x,y+32,w,h);}
      ctx.font='16px system-ui';ctx.fillText(`Normalization: each isolated-input peak=1; current amplitude=${number(t.normalization.currentAmplitude)} a.u.`,30,972);ctx.fillText('Phenomenological linear comparison; no spiking, reset, noise or fitted MSO parameters.',30,1004);ctx.fillText('CN lesson: iteraural-time-difference-coding-and-sound-localization/',30,1035);
      image.toBlob(blob=>{if(blob)save(blob,'cn-itd-coincidence.png');else setStatus('The PNG snapshot could not be created.',true);},'image/png');setStatus('PNG snapshot exported.');
    }));
    const observer=env.ResizeObserver?new env.ResizeObserver(()=>draw()):null;canvases.forEach(canvas=>observer?.observe(canvas));env.addEventListener('resize',draw);
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&control.playing){control.pause();setStatus('Playback paused while this tab is in the background.');lastFrame=null;}});
    function frame(now){if(lastFrame!==null)control.frame(now-lastFrame);lastFrame=now;if(control.playing){draw();}env.requestAnimationFrame(frame);}
    sync();draw();env.requestAnimationFrame(frame);
    return {control,draw};
  }
  const api={Controller,PRESETS,SPEEDS,boot};
  if(typeof module!=='undefined')module.exports=api;
  root.ITDUI=api;
  if(typeof document!=='undefined')boot(document,root);
})(typeof window==='undefined'?globalThis:window);
