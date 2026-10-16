const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas=document.getElementById('hero-canvas'),ctx=canvas.getContext('2d');
let width=0,height=0,frame=0,pointer={x:0,y:0},visible=true;
function resize(){const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio,2);width=rect.width;height=rect.height;canvas.width=width*dpr;canvas.height=height*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);}
new ResizeObserver(resize).observe(canvas);
const points=Array.from({length:48},(_,i)=>({x:Math.sin(i*23.7)*.5+.5,y:Math.cos(i*17.9)*.5+.5,s:1+(i%3)*.5}));
const vertices=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
function draw(t=0){if(!width)return;ctx.clearRect(0,0,width,height);const light=document.body.classList.contains('light');const ink=light?'24,24,24':'224,222,215';const time=reduced?0:t*.00018;const cx=width*(width>650?.77:.67)+pointer.x*12,cy=height*.48+pointer.y*12;const radius=Math.min(width*.24,height*.34);
 const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,radius*1.7);glow.addColorStop(0,light?'rgba(80,70,60,.03)':'rgba(174,151,120,.065)');glow.addColorStop(1,'transparent');ctx.fillStyle=glow;ctx.fillRect(0,0,width,height);
 for(const p of points){const y=(p.y*height+time*8)%height;ctx.fillStyle=`rgba(${ink},.16)`;ctx.fillRect(p.x*width,y,p.s,p.s);}
 for(let orbit=0;orbit<3;orbit++){ctx.beginPath();ctx.ellipse(cx,cy,radius*(1.25+orbit*.13),radius*(.35+orbit*.12),time*.4+orbit*.7,0,Math.PI*2);ctx.strokeStyle=`rgba(${ink},${.08+orbit*.025})`;ctx.lineWidth=1;ctx.stroke();}
 for(let shell=0;shell<3;shell++){const angle=time+shell*.16,c=Math.cos(angle),s=Math.sin(angle),tilt=.5+Math.sin(time*.7)*.2,scale=radius*(.48+shell*.19);const projected=vertices.map(([x,y,z])=>{const rx=x*c-z*s,rz=x*s+z*c,ry=y*Math.cos(tilt)-rz*Math.sin(tilt),depth=y*Math.sin(tilt)+rz*Math.cos(tilt),perspective=3.5/(3.5+depth);return[cx+rx*scale*perspective,cy+ry*scale*perspective];});ctx.strokeStyle=`rgba(${ink},${.13+shell*.07})`;ctx.lineWidth=shell===2?1.2:.7;for(const [a,b] of edges){ctx.beginPath();ctx.moveTo(...projected[a]);ctx.lineTo(...projected[b]);ctx.stroke();}if(shell===2){for(const [x,y]of projected){ctx.beginPath();ctx.arc(x,y,2,0,Math.PI*2);ctx.fillStyle=light?'#696052':'#c6b398';ctx.fill();}}}
 if(!reduced && visible)frame=requestAnimationFrame(draw);
}
resize();draw();
document.querySelector('.hero').addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect();pointer.x=(e.clientX-r.left)/r.width-.5;pointer.y=(e.clientY-r.top)/r.height-.5;});
document.addEventListener('visibilitychange',()=>{visible=!document.hidden;cancelAnimationFrame(frame);if(visible)draw(performance.now());});
document.getElementById('theme').addEventListener('click',()=>{if(reduced)draw();});
if(!reduced){const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('revealed');observer.unobserve(entry.target);}}),{threshold:.08});document.querySelectorAll('.address-card,.inbox,.workspace-top,.footnote').forEach(el=>{el.classList.add('reveal');observer.observe(el);});if(matchMedia('(pointer:fine)').matches){document.querySelectorAll('button:not(.message),.inbox-link').forEach(button=>{button.addEventListener('pointermove',e=>{const r=button.getBoundingClientRect();button.style.translate=`${(e.clientX-r.left-r.width/2)*.08}px ${(e.clientY-r.top-r.height/2)*.12}px`;});button.addEventListener('pointerleave',()=>button.style.translate='0 0');});}}
