/* CN receptive-field UI. Spatial computation and temporal integration live in
   model.js; playback only reveals an already-computed trial. */
(function(root){
  'use strict';
  const BASE={mode:'held',position:0,width:1,contrast:.5,tau:50,speed:3,direction:1};
  const PRESETS=Object.freeze({heldbright:{...BASE},helddark:{...BASE,contrast:-.5},broadbar:{...BASE,width:6},sweepright:{...BASE,mode:'sweep'},sweepleft:{...BASE,mode:'sweep',direction:-1}});
  const SPEEDS=[.01,.1,1,5,10];
  const cell=value=>{const text=value===null?'':String(value);return /[",\n]/.test(text)?`"${text.replace(/"/g,'""')}"`:text;};
  const csv=(headers,rows)=>[headers,...rows].map(row=>row.map(cell).join(',')).join('\n')+'\n';

  class Controller{
    constructor(model=root.RFModel,onChange=()=>{}){this.model=model;this.onChange=onChange;this.playbackSpeed=1;this.timeView='full';this.showTarget=true;this.recompute({...model.defaults},null);}
    changed(message){this.onChange(message);return this;}
    recompute(values,message='New trial computed from zero initial state. Full response shown.'){
      const params=this.model.validateParams(values),trial=this.model.trial(params),scan=this.model.scan(params),reference=this.model.equilibriumAt(params.position,params);
      const spaceSpan=Math.max(3.5,Math.abs(params.position)+params.width/2+(params.mode==='sweep'?3:0)+.5),kernel=[];
      for(let i=0;i<=600;i++){const x=-spaceSpan+2*spaceSpan*i/600;kernel.push({x,...this.model.kernel(x)});}
      this.params=params;this.trial=trial;this.scan=scan;this.reference=reference;this.spaceSpan=spaceSpan;this.kernel=kernel;this.cursor=trial.horizon;this.playing=false;
      return message===null?this:this.changed(message);
    }
    setParameters(patch){return this.recompute({...this.params,...patch});}
    preset(name){if(!Object.hasOwn(PRESETS,name))throw new Error('Choose a listed starting comparison.');return this.recompute({...PRESETS[name]});}
    mirror(){return this.setParameters({position:-this.params.position,direction:-this.params.direction});}
    toggle(){if(this.playing){this.playing=false;return this.changed('Playback paused.');}if(this.cursor>=this.trial.horizon)this.cursor=0;this.playing=true;return this.changed('Replaying this trial. Spatial scans remain steady predictions.');}
    pause(){this.playing=false;return this.changed('Playback paused.');}
    restart(){this.cursor=0;this.playing=false;return this.changed('Paused at t = 0. Choose Play to reveal this trial.');}
    showFull(){this.cursor=this.trial.horizon;this.playing=false;return this.changed('Full trial shown. The spatial panel shows reference geometry.');}
    seek(time){if(!Number.isFinite(time)||time<0||time>this.trial.horizon)throw new Error('Replay time must lie within this trial.');this.cursor=time;this.playing=false;return this.changed('Replay position selected.');}
    setPlaybackSpeed(value){if(!SPEEDS.includes(value))throw new Error('Choose a listed playback speed.');this.playbackSpeed=value;return this.changed('Playback speed changed; the trial is unchanged.');}
    setTimeView(value){if(!['full','focus'].includes(value))throw new Error('Choose a listed time window.');this.timeView=value;return this.changed('Time window changed.');}
    setShowTarget(value){this.showTarget=Boolean(value);return this.changed('Input-generator layer changed.');}
    frame(elapsedMs){if(!Number.isFinite(elapsedMs)||elapsedMs<0)throw new Error('Elapsed time must be finite and nonnegative.');if(!this.playing)return;this.cursor=Math.min(this.trial.horizon,this.cursor+Math.min(elapsedMs,250)*this.playbackSpeed);if(this.cursor>=this.trial.horizon){this.playing=false;this.changed('Replay complete. Full trial shown.');}}
    get fullView(){return !this.playing&&this.cursor>=this.trial.horizon;}
    current(){return this.model.sampleAt(this.cursor,this.trial);}
    visiblePoints(){const points=this.trial.points.filter(p=>p.t<=this.cursor);if(!points.length||points.at(-1).t!==this.cursor)points.push(this.current());return points;}
    timeDomain(){
      const p=this.params,protocol=this.trial.protocol;
      if(this.timeView==='full')return [0,this.trial.horizon];
      if(p.mode==='held')return [Math.max(0,protocol.onset-50),Math.min(this.trial.horizon,protocol.onset+Math.max(250,6*p.tau))];
      const fraction=Math.max(0,Math.min(1,-protocol.startPosition/(protocol.endPosition-protocol.startPosition))),cross=protocol.onset+fraction*protocol.duration,radius=Math.max(100,1000*(p.width+1)/p.speed+3*p.tau);
      return [Math.max(0,cross-radius),Math.min(this.trial.horizon,cross+radius)];
    }
    toTrialCSV(){const p=this.params,t=this.trial,c=this.model.constants;return csv(['time_ms','bar_position_units','stimulus_active','center_generator','surround_generator','total_generator','filtered_center','filtered_surround','filtered_generator','rate_Hz','mode','midpoint_position_units','width_units','contrast','tau_ms','sweep_speed_units_per_s','direction','baseline_Hz','gain_Hz_per_unit','stimulus_step_ms','event'],t.points.map(x=>[x.t,x.position,x.active?1:0,x.center,x.surround,x.total,x.uCenter,x.uSurround,x.u,x.rate,p.mode,p.position,p.width,p.contrast,p.tau,p.speed,p.direction,c.baseline,c.gain,t.dt,x.event||'']));}
    toScanCSV(){const p=this.params,c=this.model.constants;return csv(['bar_position_units','center_generator','surround_generator','total_generator','steady_rate_Hz','width_units','contrast','tau_ms_context_only','baseline_Hz','gain_Hz_per_unit'],this.scan.map(x=>[x.position,x.center,x.surround,x.total,x.rate,p.width,p.contrast,p.tau,c.baseline,c.gain]));}
  }

  const COLOR={ink:'#26313b',muted:'#697174',grid:'#e4ded3',center:'#28549b',surround:'#b44b2b',baseline:'#26745c',target:'#807d78',bar:'#a17a36',marker:'#a04573'};
  function number(x){if(Math.abs(x)<1e-10)return '0';if(Math.abs(x)>=100000||(Math.abs(x)<.0001&&x!==0))return x.toExponential(3);return String(Number(x.toPrecision(6)));}
  function formatTick(x){return Math.abs(x)<1e-10?'0':String(Number(x.toPrecision(3)));}
  const signed=x=>(x>0?'+':'')+number(x);
  function boot(document,env=root){
    const $=id=>document.getElementById(id);
    const control=new Controller(env.RFModel,message=>{if(message)setStatus(message);sync();draw();});
    const canvases=['spaceCanvas','generatorScan','rateScan','generatorTime','rateTime'].map($);let lastFrame=null;
    function setStatus(message,error=false){$('trialStatus').textContent=message;$('trialStatus').classList.toggle('error',error);}
    function sync(){
      const p=control.params,t=control.trial;
      for(const key of ['position','width','contrast','tau','speed']){$(key).value=String(p[key]);$(key+'Slider').value=String(p[key]);}
      $('mode').value=p.mode;$('direction').value=String(p.direction);
      $('preset').value=Object.entries(PRESETS).find(([,preset])=>Object.keys(preset).every(key=>p[key]===preset[key]))?.[0]||'custom';
      $('playbackSpeed').value=String(control.playbackSpeed);$('timeView').value=control.timeView;$('showTarget').checked=control.showTarget;
      $('play').textContent=control.playing?'Pause':control.cursor>=t.horizon?'Replay':'Play';$('play').setAttribute('aria-pressed',String(control.playing));$('scrub').max=String(t.horizon);$('scrub').step=String(t.horizon/10000);
      $('referenceGenerator').textContent=number(control.reference.total);$('steadyRate').textContent=`${number(control.reference.rate)} Hz`;$('peakRate').textContent=`${number(t.peak.value)} Hz`;$('troughRate').textContent=`${number(t.trough.value)} Hz`;
      const protocol=t.protocol;
      $('protocolSummary').textContent=`${p.mode==='held'?'Held bar':'Sweep'}: input on at ${number(protocol.onset)} ms, off at ${number(protocol.offset)} ms. Trial ends at ${number(t.horizon)} ms. Playback 1× means model ms per viewing ms.`;
      $('methodNote').textContent=`${(typeof t.method==='string'?t.method:JSON.stringify(t.method)).replace(/\.$/,'')}. Stimulus step: ${number(t.dt)} ms; blank-tail sampling can use a different step. Peaks and minima are sampled trial values.`;
      updatePlayback();
    }
    function updatePlayback(){const point=control.current();$('scrub').value=String(control.cursor);$('replayTime').textContent=`${number(control.cursor)} ms`;$('rateNow').textContent=`${number(point.rate)} Hz`;$('dynamicState').textContent=`At replay time: input ${point.active?'on':'off'}; bar position ${number(point.position)} model units; filtered generator u = ${number(point.u)}.`;$('spatialTimeLabel').textContent=control.fullView?'Reference geometry':`At ${number(control.cursor)} ms`;$('scanMarkerLabel').textContent=control.fullView?'reference position':'steady prediction at current position';$('spatialNote').textContent=control.fullView?(control.params.mode==='sweep'?'Full-trial view: the bar is shown at its midpoint; the arrow shows the full sweep path. Replay follows the stimulus in time.':'Full-trial view: the bar is shown at its fixed reference position. Replay shows its on/off timing.'):point.active?'Replay view: the filled bar shows the active stimulus at the selected time.':'Replay view: input is off; the outline shows the bar geometry at the selected position.';}
    function fit(canvas){const width=Math.max(220,canvas.clientWidth||canvas.width),height=canvas.clientHeight||canvas.height,ratio=env.devicePixelRatio||1;if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);}const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);ctx.fillStyle='#fffefa';ctx.fillRect(0,0,width,height);ctx.font='11px system-ui,sans-serif';return {ctx,width,height};}
    function axes(box,xmin,xmax,ymin,ymax,xlabel,ylabel,options={}){
      const {ctx,width,height}=box,m={l:58,r:17,t:options.top??18,b:options.bottom??37},w=width-m.l-m.r,h=height-m.t-m.b,X=x=>m.l+(x-xmin)/(xmax-xmin)*w,Y=y=>height-m.b-(y-ymin)/(ymax-ymin)*h;
      ctx.setLineDash([]);ctx.lineWidth=1;ctx.textAlign='right';ctx.textBaseline='middle';
      for(const y of options.yTicks||[0,1,2,3,4].map(i=>ymin+(ymax-ymin)*i/4)){ctx.strokeStyle=COLOR.grid;ctx.beginPath();ctx.moveTo(m.l,Y(y));ctx.lineTo(width-m.r,Y(y));ctx.stroke();ctx.fillStyle=COLOR.muted;ctx.fillText(formatTick(y),m.l-7,Y(y));}
      ctx.textAlign='center';ctx.textBaseline='top';for(let i=0;i<=4;i++){const x=xmin+(xmax-xmin)*i/4;ctx.strokeStyle=COLOR.grid;ctx.beginPath();ctx.moveTo(X(x),m.t);ctx.lineTo(X(x),height-m.b);ctx.stroke();if(options.xLabels!==false){ctx.fillStyle=COLOR.muted;ctx.fillText(formatTick(x),X(x),height-m.b+6);}}
      ctx.fillStyle=COLOR.ink;if(xlabel)ctx.fillText(xlabel,m.l+w/2,height-13);if(ylabel){ctx.save();ctx.translate(12,m.t+h/2);ctx.rotate(-Math.PI/2);ctx.fillText(ylabel,0,0);ctx.restore();}if(ymin<0&&ymax>0){ctx.strokeStyle='#b8b5ad';ctx.beginPath();ctx.moveTo(m.l,Y(0));ctx.lineTo(width-m.r,Y(0));ctx.stroke();}
      return {X,Y,m,w,h,xmin,xmax,ymin,ymax};
    }
    function clip(box,a,fn){const ctx=box.ctx;ctx.save();ctx.beginPath();ctx.rect(a.m.l,a.m.t,a.w,a.h);ctx.clip();fn();ctx.restore();}
    function envelope(records,key,X,xKey){if(records.length<1000)return records;const buckets=new Map(),selected=[];records.forEach((p,i)=>{const pixel=Math.floor(X(p[xKey]));let b=buckets.get(pixel);if(!b){b={first:i,last:i,min:i,max:i};buckets.set(pixel,b);}b.last=i;if(p[key]<records[b.min][key])b.min=i;if(p[key]>records[b.max][key])b.max=i;});for(const b of buckets.values())for(const i of [...new Set([b.first,b.min,b.max,b.last])].sort((a,b)=>a-b))selected.push(records[i]);return selected;}
    function line(ctx,records,a,key,color,dash=[],weight=1.8,xKey='t'){const points=envelope(records,key,a.X,xKey);ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.setLineDash(dash);ctx.beginPath();points.forEach((p,i)=>{if(i===0)ctx.moveTo(a.X(p[xKey]),a.Y(p[key]));else ctx.lineTo(a.X(p[xKey]),a.Y(p[key]));});ctx.stroke();ctx.setLineDash([]);}
    function vertical(ctx,a,x,color=COLOR.marker,dash=[4,4]){ctx.strokeStyle=color;ctx.lineWidth=1;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(a.X(x),a.m.t);ctx.lineTo(a.X(x),a.m.t+a.h);ctx.stroke();ctx.setLineDash([]);}
    function baseline(ctx,a){ctx.strokeStyle=COLOR.baseline;ctx.lineWidth=1.4;ctx.setLineDash([3,5]);ctx.beginPath();ctx.moveTo(a.X(a.xmin),a.Y(20));ctx.lineTo(a.X(a.xmax),a.Y(20));ctx.stroke();ctx.setLineDash([]);}
    function stimulusBand(ctx,a){const p=control.trial.protocol;ctx.fillStyle='#b9ab7824';ctx.fillRect(a.X(p.onset),a.m.t,a.X(p.offset)-a.X(p.onset),a.h);vertical(ctx,a,p.onset,'#8b887a',[2,5]);vertical(ctx,a,p.offset,'#8b887a',[2,5]);}
    function drawSpace(){
      const box=fit($('spaceCanvas')),ctx=box.ctx,span=control.spaceSpan,point=control.current(),position=control.fullView?control.params.position:point.position,active=control.fullView||point.active,p=control.params;
      const top=axes(box,-span,span,-1,1,'','contrast',{top:20,bottom:box.height-125,xLabels:false,yTicks:[-1,0,1]});
      clip(box,top,()=>{const left=top.X(position-p.width/2),right=top.X(position+p.width/2),zero=top.Y(0),y=top.Y(p.contrast);ctx.fillStyle=p.contrast>=0?'#b58a3d65':'#3f566b65';ctx.strokeStyle=COLOR.bar;ctx.lineWidth=1.5;if(active)ctx.fillRect(left,Math.min(zero,y),right-left,Math.abs(y-zero));ctx.strokeRect(left,Math.min(zero,y),right-left,Math.max(1,Math.abs(y-zero)));vertical(ctx,top,position,COLOR.marker,[3,4]);
        if(control.fullView&&p.mode==='sweep'){const a=control.trial.protocol.startPosition,b=control.trial.protocol.endPosition,yPath=top.Y(.83),end=top.X(b),start=top.X(a),sign=Math.sign(end-start);ctx.strokeStyle=COLOR.bar;ctx.beginPath();ctx.moveTo(start,yPath);ctx.lineTo(end,yPath);ctx.lineTo(end-sign*6,yPath-4);ctx.moveTo(end,yPath);ctx.lineTo(end-sign*6,yPath+4);ctx.stroke();}
      });
      const kernel=axes(box,-span,span,-.5,1.5,'position (model units)','K (1/unit)',{top:165,bottom:37,yTicks:[-.5,0,.5,1,1.5]});
      clip(box,kernel,()=>{line(ctx,control.kernel,kernel,'center',COLOR.center,[],1.8,'x');line(ctx,control.kernel,kernel,'surround',COLOR.surround,[7,4],1.8,'x');line(ctx,control.kernel,kernel,'total',COLOR.ink,[],2.5,'x');vertical(ctx,kernel,position,COLOR.marker,[3,4]);});
    }
    function generatorBound(){return Math.max(.1,control.scan.reduce((m,p)=>Math.max(m,Math.abs(p.center),Math.abs(p.surround),Math.abs(p.total)),0)*1.13);}
    function rateBound(){return Math.max(30,Math.ceil(control.scan.reduce((m,p)=>Math.max(m,p.rate),20)*1.15/10)*10);}
    function drawScan(){
      const point=control.current(),position=control.fullView?control.params.position:point.position,box=fit($('generatorScan')),bound=generatorBound(),a=axes(box,-6,6,-bound,bound,'bar position (model units)','generator');
      clip(box,a,()=>{line(box.ctx,control.scan,a,'center',COLOR.center,[],1.8,'position');line(box.ctx,control.scan,a,'surround',COLOR.surround,[7,4],1.8,'position');line(box.ctx,control.scan,a,'total',COLOR.ink,[],2.4,'position');vertical(box.ctx,a,position);});
      const rateBox=fit($('rateScan')),r=axes(rateBox,-6,6,0,rateBound(),'bar position (model units)','rate (Hz)');clip(rateBox,r,()=>{baseline(rateBox.ctx,r);line(rateBox.ctx,control.scan,r,'rate',COLOR.ink,[],2.4,'position');vertical(rateBox.ctx,r,position);});
    }
    function drawTime(){
      const points=control.visiblePoints(),[start,end]=control.timeDomain(),box=fit($('generatorTime')),bound=generatorBound(),a=axes(box,start,end,-bound,bound,'time (ms)','generator');
      clip(box,a,()=>{stimulusBand(box.ctx,a);if(control.showTarget)line(box.ctx,points,a,'total',COLOR.target,[2,4],1.5);line(box.ctx,points,a,'uCenter',COLOR.center);line(box.ctx,points,a,'uSurround',COLOR.surround,[7,4]);line(box.ctx,points,a,'u',COLOR.ink,[],2.6);vertical(box.ctx,a,control.cursor,'#69717480');});
      const rateBox=fit($('rateTime')),r=axes(rateBox,start,end,0,rateBound(),'time (ms)','rate (Hz)');clip(rateBox,r,()=>{stimulusBand(rateBox.ctx,r);baseline(rateBox.ctx,r);line(rateBox.ctx,points,r,'rate',COLOR.ink,[],2.5);vertical(rateBox.ctx,r,control.cursor,'#69717480');});
    }
    function draw(){updatePlayback();drawSpace();drawScan();drawTime();}
    function action(fn){try{fn();}catch(error){setStatus(error.message,true);sync();draw();}}
    function checked(key){const raw=$(key).value;if(raw.trim()==='')throw new Error('Enter a value before changing this parameter.');const value=Number(raw),b=env.RFModel.bounds[key];if(!Number.isFinite(value)||value<b.min||value>b.max)throw new Error(`${key} must be between ${b.min} and ${b.max}.`);return value;}
    for(const key of ['position','width','contrast','tau','speed']){$(key).addEventListener('change',()=>action(()=>control.setParameters({[key]:checked(key)})));$(key+'Slider').addEventListener('input',()=>action(()=>control.setParameters({[key]:Number($(key+'Slider').value)})));}
    $('mode').addEventListener('change',()=>action(()=>control.setParameters({mode:$('mode').value})));$('direction').addEventListener('change',()=>action(()=>control.setParameters({direction:Number($('direction').value)})));$('preset').addEventListener('change',()=>action(()=>control.preset($('preset').value)));$('mirror').addEventListener('click',()=>action(()=>control.mirror()));
    $('playbackSpeed').addEventListener('change',()=>action(()=>control.setPlaybackSpeed(Number($('playbackSpeed').value))));$('timeView').addEventListener('change',()=>action(()=>control.setTimeView($('timeView').value)));$('showTarget').addEventListener('change',()=>action(()=>control.setShowTarget($('showTarget').checked)));$('scrub').addEventListener('input',()=>action(()=>control.seek(Number($('scrub').value))));
    $('play').addEventListener('click',()=>action(()=>{control.toggle();lastFrame=null;}));$('restart').addEventListener('click',()=>action(()=>{control.restart();lastFrame=null;}));$('full').addEventListener('click',()=>action(()=>control.showFull()));
    function save(blob,name){const url=env.URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();env.setTimeout(()=>env.URL.revokeObjectURL(url),1000);}
    $('exportTrial').addEventListener('click',()=>action(()=>{save(new env.Blob([control.toTrialCSV()],{type:'text/csv;charset=utf-8'}),'cn-receptive-field-trial.csv');setStatus('Full trial CSV exported.');}));$('exportScan').addEventListener('click',()=>action(()=>{save(new env.Blob([control.toScanCSV()],{type:'text/csv;charset=utf-8'}),'cn-receptive-field-scan.csv');setStatus('Steady scan CSV exported.');}));
    $('snapshot').addEventListener('click',()=>action(()=>{
      draw();const image=document.createElement('canvas');image.width=1200;image.height=1970;const ctx=image.getContext('2d');ctx.fillStyle='#f7f4ed';ctx.fillRect(0,0,1200,1970);ctx.fillStyle=COLOR.ink;ctx.font='bold 32px system-ui';ctx.fillText('Computational Neuroscience · Receptive field',30,48);ctx.font='17px system-ui';const p=control.params;ctx.fillText(`${p.mode}: position ${p.position}, width ${p.width}, contrast ${signed(p.contrast)} | τ ${p.tau} ms | speed ${p.speed} units/s | direction ${p.direction}`,30,82);ctx.fillText(`Replay t=${number(control.cursor)} ms | baseline20 Hz, gain100 Hz/unit | ${control.fullView?'reference spatial geometry':'stimulus at replay time'}`,30,110);
      let y=140;for(const [id,title,height] of [['spaceCanvas','Contrast band and signed spatial kernel · separate vertical units',400],['generatorScan','Steady generator · center solid blue / surround dashed orange / total dark',250],['rateScan','Steady rate in Hz · green dashed baseline20',230],['generatorTime','Filtered generators · total dark; unfiltered input grey dotted',300],['rateTime','Rectified mean rate in Hz',280]]){ctx.font='bold 17px system-ui';ctx.fillStyle=COLOR.ink;ctx.fillText(title,30,y+20);ctx.drawImage($(id),30,y+30,1140,height);y+=height+55;}
      ctx.font='16px system-ui';ctx.fillText('Illustrative 1D symmetric ON-center model. Space:model units; time:ms; generator:dimensionless; rate:Hz.',30,1903);ctx.fillText('No direction-selective mechanism, adaptation, convexity analysis, bug detector or omitted-stimulus response.',30,1935);image.toBlob(blob=>{if(blob)save(blob,'cn-receptive-field.png');else setStatus('PNG snapshot could not be created.',true);},'image/png');setStatus('PNG snapshot exported.');
    }));
    const observer=env.ResizeObserver?new env.ResizeObserver(()=>draw()):null;canvases.forEach(canvas=>observer?.observe(canvas));env.addEventListener('resize',draw);document.addEventListener('visibilitychange',()=>{if(document.hidden&&control.playing){control.pause();setStatus('Playback paused while this tab is in the background.');lastFrame=null;}});
    function frame(now){if(lastFrame!==null)control.frame(now-lastFrame);lastFrame=now;if(control.playing)draw();env.requestAnimationFrame(frame);}
    sync();draw();env.requestAnimationFrame(frame);return {control,draw};
  }
  const api={Controller,PRESETS,SPEEDS,formatTick,boot};if(typeof module!=='undefined')module.exports=api;root.RFUI=api;if(typeof document!=='undefined')boot(document,root);
})(typeof window==='undefined'?globalThis:window);
