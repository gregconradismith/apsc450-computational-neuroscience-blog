/* CN credit assignment: reveal exact discrete optimization states, not an ODE. */
(function(root){
  'use strict';
  const BASE={x:1,target:5,w1:2,w2:3,eta:.01,steps:100};
  const PRESETS=Object.freeze({default:{...BASE},overshoot:{...BASE,eta:.2},guard:{...BASE,eta:1},zero:{...BASE,w1:0,w2:0},scale:{...BASE,w1:1.5,w2:4}});
  const SPEEDS=[1,2,5,10,20];
  const cell=value=>{const text=value===null?'':String(value);return /[",\n]/.test(text)?`"${text.replace(/"/g,'""')}"`:text;};
  class Controller{
    constructor(model=root.CreditModel,onChange=()=>{}){this.model=model;this.onChange=onChange;this.trainingSpeed=5;this.remainder=0;this.recompute({...model.defaults},null);}
    changed(message){this.onChange(message);return this;}
    recompute(values,message='New training trace. Iteration 0 shown; initial-weight controls are unchanged by training.'){
      const params=this.model.validateParams(values),trace=this.model.run(params);this.params=params;this.trace=trace;this.cursor=0;this.playing=false;this.remainder=0;return message===null?this:this.changed(message);
    }
    setParameters(patch){return this.recompute({...this.params,...patch});}
    preset(name){if(!Object.hasOwn(PRESETS,name))throw new Error('Choose a listed starting comparison.');return this.recompute({...PRESETS[name]});}
    current(){return this.trace.points[this.cursor];}
    gradientCheck(){return this.model.finiteDifference(this.current(),this.params);}
    endMessage(){return this.trace.stopped?`Last accepted state shown. ${this.trace.stoppedReason}`:'Requested training trace complete.';}
    step(){this.playing=false;this.remainder=0;if(this.cursor<this.trace.completedSteps){this.cursor++;return this.changed(`One update revealed: iteration ${this.current().step}.`);}return this.changed(this.endMessage());}
    toggle(){if(this.playing){this.playing=false;return this.changed('Training playback paused.');}if(this.cursor>=this.trace.completedSteps)this.cursor=0;this.remainder=0;this.playing=this.trace.completedSteps>0;return this.changed(this.playing?'Playing accepted updates.':'No update was accepted; the initial state remains visible.');}
    pause(){this.playing=false;return this.changed('Training playback paused.');}
    reset(){this.cursor=0;this.playing=false;this.remainder=0;return this.changed('Reset to iteration 0 of the current setup.');}
    showFull(){this.cursor=this.trace.completedSteps;this.playing=false;this.remainder=0;return this.changed(this.endMessage());}
    seek(index){if(!Number.isInteger(index)||index<0||index>this.trace.completedSteps)throw new Error('Choose an accepted integer iteration.');this.cursor=index;this.playing=false;this.remainder=0;return this.changed(`Iteration ${index} selected.`);}
    setTrainingSpeed(value){if(!SPEEDS.includes(value))throw new Error('Choose a listed training-playback rate.');this.trainingSpeed=value;return this.changed('Playback rate changed; optimization states are unchanged.');}
    frame(elapsedMs){
      if(!Number.isFinite(elapsedMs)||elapsedMs<0)throw new Error('Elapsed playback time must be finite and nonnegative.');if(!this.playing)return false;
      this.remainder+=Math.min(elapsedMs,250)*this.trainingSpeed/1000;const count=Math.floor(this.remainder+1e-12);if(count===0)return false;this.remainder=Math.max(0,this.remainder-count);this.cursor=Math.min(this.trace.completedSteps,this.cursor+count);
      if(this.cursor>=this.trace.completedSteps){this.playing=false;this.remainder=0;this.changed(this.endMessage());}return true;
    }
    visiblePoints(){return this.trace.points.slice(0,this.cursor+1);}
    toCSV(){
      const p=this.params,t=this.trace,headers=['step','w1','w2','h','y','error','loss','gradient_w1','gradient_w2','finite_difference_w1','finite_difference_w2','scaled_gradient_error_w1','scaled_gradient_error_w2','initial_w1','initial_w2','input_x','target','learning_rate','requested_updates','completed_updates','trace_stopped','stop_reason','displayed_iteration'];
      const rows=t.points.map(point=>{const fd=this.model.finiteDifference(point,p);return [point.step,point.w1,point.w2,point.h,point.y,point.error,point.loss,point.grad1,point.grad2,fd.grad1,fd.grad2,fd.relativeError1,fd.relativeError2,p.w1,p.w2,p.x,p.target,p.eta,t.requestedSteps,t.completedSteps,t.stopped?1:0,t.stoppedReason||'',this.current().step];});
      return [headers,...rows].map(row=>row.map(cell).join(',')).join('\n')+'\n';
    }
  }
  const COLOR={ink:'#26313b',muted:'#697174',grid:'#e4ded3',w1:'#28549b',w2:'#b44b2b',current:'#a04573',next:'#26745c'};
  function number(x){if(x===0)return '0';if(Math.abs(x)>=100000||Math.abs(x)<.0001)return x.toExponential(5);return String(Number(x.toPrecision(6)));}
  function formatTick(x){if(x===0)return '0';return Math.abs(x)>=10000||Math.abs(x)<.001?x.toExponential(2):String(Number(x.toPrecision(3)));}
  function weightPlaneSpan(points,next){return (next?[...points,next]:points).reduce((m,p)=>Math.max(m,Math.abs(p.w1)*1.3,Math.abs(p.w2)*1.3),1);}
  function boot(document,env=root){
    const $=id=>document.getElementById(id),control=new Controller(env.CreditModel,message=>{if(message)setStatus(message);sync();draw();}),canvases=['lossPlot','weightsPlot','weightPlane'].map($);let lastFrame=null,landscapeCache=null;
    function setStatus(message,error=false){$('trainingStatus').textContent=message;$('trainingStatus').classList.toggle('error',error);}
    function sync(){
      const p=control.params,t=control.trace;
      for(const key of ['x','target','w1','w2','eta','steps']){$(key).value=String(p[key]);$(key+'Slider').value=String(p[key]);}
      $('preset').value=Object.entries(PRESETS).find(([,preset])=>Object.keys(preset).every(key=>p[key]===preset[key]))?.[0]||'custom';$('trainingSpeed').value=String(control.trainingSpeed);$('play').textContent=control.playing?'Pause':control.cursor>=t.completedSteps?'Replay training':'Play training';$('play').setAttribute('aria-pressed',String(control.playing));$('step').disabled=control.cursor>=t.completedSteps;$('scrub').max=String(t.completedSteps);$('scrub').disabled=t.completedSteps===0;
      $('traceSummary').textContent=`${t.requestedSteps} updates requested; ${t.completedSteps} accepted. Charts reveal only the states through the displayed iteration.`;$('guardNote').hidden=!t.stopped;
      $('guardNote').textContent=t.stopped?`The computed trace stops before proposed update ${t.completedSteps+1}: ${t.stoppedReason} The last accepted update is ${t.completedSteps}; currently displayed: ${control.current().step}.`:'';
      const limits=t.limits;$('limitsNote').textContent=`A proposed update is rejected if it produces a nonfinite result, an absolute weight above ${number(limits.maxAbsWeight)}, an absolute hidden activation or output above ${number(limits.maxAbsActivation)}, or loss above ${number(limits.maxLoss)}. The last accepted state is retained.`;
      updateCurrent();
    }
    function updateCurrent(){
      const p=control.params,c=control.current(),fd=control.gradientCheck();
      for(const [id,value] of [['currentW1',c.w1],['currentW2',c.w2],['gradientNorm',c.gradientNorm],['inputValue',p.x],['hidden',c.h],['prediction',c.y],['loss',c.loss],['error',c.error],['gradient1',c.grad1],['gradient2',c.grad2],['fd1',fd.grad1],['fd2',fd.grad2],['fdError1',fd.relativeError1],['fdError2',fd.relativeError2]])$(id).textContent=number(value);
      $('iteration').textContent=`${c.step} / ${control.trace.completedSteps}`;$('scrub').value=String(control.cursor);$('weight1Note').textContent=`current w₁ = ${number(c.w1)}`;$('weight2Note').textContent=`current w₂ = ${number(c.w2)}`;$('targetNote').textContent=`target = ${number(p.target)}`;$('fdStepNote').textContent=`Centered perturbations: ε₁ = ${number(fd.h1)}, ε₂ = ${number(fd.h2)}. The other weight is held fixed.`;$('fdScaleNote').textContent=`The table divides the absolute derivative difference by ${fd.errorScale}.`;
      $('stateNote').textContent=p.eta===0?'The learning rate is zero: iterations retain the same weights.':p.x===0&&p.target!==0?'With x = 0, the output is always zero; this network cannot fit a nonzero target.':c.gradientNorm===0&&c.loss>0?'Positive loss with zero local gradient: this first-order update cannot move the current state.':c.loss===0?'This example has zero training loss at the current state.':'Both weights use gradients evaluated at the same old pair of weights.';
      if(control.trace.stopped)$('guardNote').textContent=`The computed trace stops before proposed update ${control.trace.completedSteps+1}: ${control.trace.stoppedReason} Last accepted update: ${control.trace.completedSteps}; currently displayed: ${c.step}.`;
      $('play').textContent=control.playing?'Pause':control.cursor>=control.trace.completedSteps?'Replay training':'Play training';$('step').disabled=control.cursor>=control.trace.completedSteps;
    }
    function fit(canvas){const width=Math.max(220,canvas.clientWidth||canvas.width),height=canvas.clientHeight||canvas.height,ratio=env.devicePixelRatio||1;if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);}const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);ctx.fillStyle='#fffefa';ctx.fillRect(0,0,width,height);ctx.font='11px system-ui,sans-serif';return {ctx,width,height};}
    function axes(box,xmin,xmax,ymin,ymax,xlabel,ylabel){
      const {ctx,width,height}=box,m={l:68,r:24,t:18,b:37},w=width-m.l-m.r,h=height-m.t-m.b,X=x=>m.l+(x-xmin)/(xmax-xmin)*w,Y=y=>height-m.b-(y-ymin)/(ymax-ymin)*h;
      ctx.setLineDash([]);ctx.lineWidth=1;ctx.textAlign='right';ctx.textBaseline='middle';for(let i=0;i<=4;i++){const y=ymin+(ymax-ymin)*i/4;ctx.strokeStyle=COLOR.grid;ctx.beginPath();ctx.moveTo(m.l,Y(y));ctx.lineTo(width-m.r,Y(y));ctx.stroke();ctx.fillStyle=COLOR.muted;ctx.fillText(formatTick(y),m.l-7,Y(y));}
      ctx.textAlign='center';ctx.textBaseline='top';for(let i=0;i<=4;i++){const x=xmin+(xmax-xmin)*i/4;ctx.strokeStyle=COLOR.grid;ctx.beginPath();ctx.moveTo(X(x),m.t);ctx.lineTo(X(x),height-m.b);ctx.stroke();ctx.fillStyle=COLOR.muted;ctx.fillText(formatTick(x),X(x),height-m.b+6);}ctx.fillStyle=COLOR.ink;ctx.fillText(xlabel,m.l+w/2,height-13);ctx.save();ctx.translate(12,m.t+h/2);ctx.rotate(-Math.PI/2);ctx.fillText(ylabel,0,0);ctx.restore();return {X,Y,m,w,h,xmin,xmax};
    }
    function clip(box,a,fn){const ctx=box.ctx;ctx.save();ctx.beginPath();ctx.rect(a.m.l,a.m.t,a.w,a.h);ctx.clip();fn();ctx.restore();}
    function line(ctx,points,a,key,color,dash=[]){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash(dash);ctx.beginPath();points.forEach((p,i)=>{if(i===0)ctx.moveTo(a.X(p.step),a.Y(p[key]));else ctx.lineTo(a.X(p.step),a.Y(p[key]));});ctx.stroke();ctx.setLineDash([]);if(points.length){const p=points.at(-1);ctx.fillStyle=color;ctx.beginPath();ctx.arc(a.X(p.step),a.Y(p[key]),3,0,2*Math.PI);ctx.fill();}}
    function drawLoss(points){const box=fit($('lossPlot')),max=points.reduce((m,p)=>Math.max(m,p.loss),0),a=axes(box,0,Math.max(1,control.trace.completedSteps),0,max>0?max*1.15:1,'accepted update','loss');clip(box,a,()=>line(box.ctx,points,a,'loss',COLOR.ink));}
    function drawWeights(points){const box=fit($('weightsPlot')),bound=points.reduce((m,p)=>Math.max(m,Math.abs(p.w1),Math.abs(p.w2)),.1)*1.2,a=axes(box,0,Math.max(1,control.trace.completedSteps),-bound,bound,'accepted update','weight');clip(box,a,()=>{line(box.ctx,points,a,'w1',COLOR.w1);line(box.ctx,points,a,'w2',COLOR.w2,[7,4]);});}
    function landscape(span){
      const key=JSON.stringify([control.params.x,control.params.target,span]);if(landscapeCache?.key===key)return landscapeCache;
      const size=50,values=[];let maximum=0;for(let j=0;j<size;j++)for(let i=0;i<size;i++){const w1=-span+(i+.5)*2*span/size,w2=-span+(j+.5)*2*span/size,value=Math.log1p(env.CreditModel.evaluate({w1,w2},control.params).loss);values.push({i,j,value});maximum=Math.max(maximum,value);}landscapeCache={key,size,values,maximum};return landscapeCache;
    }
    function drawPlane(points){
      const box=fit($('weightPlane')),ctx=box.ctx,current=control.current(),initial=control.trace.points[0],next=control.trace.points[control.cursor+1],span=weightPlaneSpan(points,next),a=axes(box,-span,span,-span,span,'w₁','w₂'),field=landscape(span);
      clip(box,a,()=>{
        for(const point of field.values){const level=field.maximum===0?0:point.value/field.maximum,r=Math.round(249-150*level),g=Math.round(245-130*level),b=Math.round(233-90*level);ctx.fillStyle=`rgb(${r},${g},${b})`;ctx.fillRect(a.m.l+point.i*a.w/field.size,a.m.t+(field.size-1-point.j)*a.h/field.size,a.w/field.size+1,a.h/field.size+1);}
        ctx.strokeStyle='#fffdf880';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(a.X(0),a.Y(-span));ctx.lineTo(a.X(0),a.Y(span));ctx.moveTo(a.X(-span),a.Y(0));ctx.lineTo(a.X(span),a.Y(0));ctx.stroke();ctx.strokeStyle=COLOR.ink;ctx.lineWidth=2;ctx.beginPath();points.forEach((p,i)=>{if(i===0)ctx.moveTo(a.X(p.w1),a.Y(p.w2));else ctx.lineTo(a.X(p.w1),a.Y(p.w2));});ctx.stroke();
        ctx.strokeStyle=COLOR.w1;ctx.lineWidth=2;ctx.beginPath();ctx.arc(a.X(initial.w1),a.Y(initial.w2),6,0,2*Math.PI);ctx.stroke();
        if(next){const x=a.X(current.w1),y=a.Y(current.w2),nx=a.X(next.w1),ny=a.Y(next.w2),angle=Math.atan2(ny-y,nx-x);ctx.strokeStyle=COLOR.next;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(nx,ny);if(Math.hypot(nx-x,ny-y)>1){ctx.lineTo(nx-6*Math.cos(angle-.5),ny-6*Math.sin(angle-.5));ctx.moveTo(nx,ny);ctx.lineTo(nx-6*Math.cos(angle+.5),ny-6*Math.sin(angle+.5));}ctx.stroke();}
        ctx.fillStyle=COLOR.current;ctx.beginPath();ctx.arc(a.X(current.w1),a.Y(current.w2),4.5,0,2*Math.PI);ctx.fill();
      });
    }
    function draw(){updateCurrent();const points=control.visiblePoints();drawLoss(points);drawWeights(points);drawPlane(points);}
    function action(fn){try{fn();}catch(error){setStatus(error.message,true);sync();draw();}}
    function checked(key){const raw=$(key).value;if(raw.trim()==='')throw new Error('Enter a value before changing this setup.');const value=Number(raw),b=env.CreditModel.bounds[key];if(!Number.isFinite(value)||value<b.min||value>b.max)throw new Error(`${key} must lie between ${b.min} and ${b.max}.`);return value;}
    for(const key of ['x','target','w1','w2','eta','steps']){$(key).addEventListener('change',()=>action(()=>control.setParameters({[key]:checked(key)})));$(key+'Slider').addEventListener('input',()=>action(()=>control.setParameters({[key]:Number($(key+'Slider').value)})));}
    $('preset').addEventListener('change',()=>action(()=>control.preset($('preset').value)));$('step').addEventListener('click',()=>action(()=>control.step()));$('play').addEventListener('click',()=>action(()=>{control.toggle();lastFrame=null;}));$('reset').addEventListener('click',()=>action(()=>{control.reset();lastFrame=null;}));$('full').addEventListener('click',()=>action(()=>control.showFull()));$('trainingSpeed').addEventListener('change',()=>action(()=>control.setTrainingSpeed(Number($('trainingSpeed').value))));$('scrub').addEventListener('input',()=>action(()=>control.seek(Number($('scrub').value))));
    function save(blob,name){const url=env.URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();env.setTimeout(()=>env.URL.revokeObjectURL(url),1000);}
    $('export').addEventListener('click',()=>action(()=>{save(new env.Blob([control.toCSV()],{type:'text/csv;charset=utf-8'}),'cn-credit-assignment.csv');setStatus('Full accepted training trace exported.');}));
    $('snapshot').addEventListener('click',()=>action(()=>{
      draw();const image=document.createElement('canvas');image.width=1200;image.height=1500;const ctx=image.getContext('2d');ctx.fillStyle='#f7f4ed';ctx.fillRect(0,0,1200,1500);ctx.fillStyle=COLOR.ink;ctx.font='bold 31px system-ui';ctx.fillText('Computational Neuroscience · Credit assignment',30,46);ctx.font='17px system-ui';const p=control.params,c=control.current(),fd=control.gradientCheck();ctx.fillText(`Setup: x=${number(p.x)}, target=${number(p.target)}, initial weights=${number(p.w1)}, ${number(p.w2)}, η=${number(p.eta)}`,30,80);ctx.fillText(`Current iteration ${c.step}: weights=${number(c.w1)}, ${number(c.w2)}; h=${number(c.h)}, y=${number(c.y)}, loss=${number(c.loss)}`,30,112);ctx.fillText(`Gradients: g₁=${number(c.grad1)}, g₂=${number(c.grad2)}; FD₁=${number(fd.grad1)}, FD₂=${number(fd.grad2)}`,30,144);ctx.fillText(`Requested ${control.trace.requestedSteps}; accepted ${control.trace.completedSteps}; ${control.trace.stopped?'guard stopped before next candidate':'no guard stop'}`,30,176);
      let y=205;for(const [id,title,height] of [['lossPlot','Squared training loss',280],['weightsPlot','Weights: w₁ solid blue / w₂ dashed orange',280],['weightPlane','Weight space: pale=smaller log(1+loss); ○ initial, ● current, → next accepted',420]]){ctx.font='bold 17px system-ui';ctx.fillStyle=COLOR.ink;ctx.fillText(title,30,y+20);ctx.drawImage($(id),30,y+30,1140,height);y+=height+55;}ctx.font='16px system-ui';ctx.fillText('One scalar linear hidden unit, one example; no test-set generalization or fitted biological credit signal.',30,1443);ctx.fillText('Both gradients are evaluated at the same old state; guarded candidates are rejected without clipping.',30,1474);image.toBlob(blob=>{if(blob)save(blob,'cn-credit-assignment.png');else setStatus('PNG snapshot could not be created.',true);},'image/png');setStatus('PNG snapshot exported.');
    }));
    const observer=env.ResizeObserver?new env.ResizeObserver(()=>draw()):null;canvases.forEach(canvas=>observer?.observe(canvas));env.addEventListener('resize',draw);document.addEventListener('visibilitychange',()=>{if(document.hidden&&control.playing){control.pause();setStatus('Training playback paused in the background.');lastFrame=null;}});
    function frame(now){const changed=lastFrame!==null?control.frame(now-lastFrame):false;lastFrame=now;if(changed)draw();env.requestAnimationFrame(frame);}
    sync();draw();env.requestAnimationFrame(frame);return {control,draw};
  }
  const api={Controller,PRESETS,SPEEDS,number,formatTick,weightPlaneSpan,boot};if(typeof module!=='undefined')module.exports=api;root.CreditUI=api;if(typeof document!=='undefined')boot(document,root);
})(typeof window==='undefined'?globalThis:window);
