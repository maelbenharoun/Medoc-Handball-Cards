// Cage locale : +Y haut, +Z vers le terrain. Longueurs en m, temps en s.
export const opening = Object.freeze({halfWidth:1.5,height:2,post:0.08,depthTop:0.66,depthBottom:1.15});
export const ballRadius = .55 / (2 * Math.PI);
export const presets = Object.freeze({centre:[0,1.18,17], coin:[1.10,1.68,21], poteau:[1.54,1.26,18], dehors:[1.86,1.30,18], haut:[0,2.45,18]});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const g=9.81, h=1/480;
export const backDepth=(x,y)=> -(1.15-.49*y/2)-.058*(1-(clamp(x,-1.5,1.5)/1.5)**2)*Math.sin(Math.PI*y/2);
export function makeShot(aimX,aimY,speed=17,radius=ballRadius){
 const p=[0,1.32,6.5],t=p[2]/speed;
 return {p,v:[aimX/t,(aimY-p[1]) / t + .5*g*t,-speed],radius,elapsed:0,lag:0,goal:false,frameHit:false,settled:false,impact:null,deflection:0,netSpeed:0,skipped:0};
}
const within=(v,lo,hi)=>v>=lo&&v<=hi;
function spring(s, amount, dt){
 s.netSpeed+=(amount-146*s.deflection-14*s.netSpeed)*dt;
 s.deflection=clamp(s.deflection+s.netSpeed*dt,-.022,.49);
}
function substep(s,dt){
 const {p,v,radius:r}=s; const z0=p[2];s.elapsed+=dt;
 v[1]-=g*dt;p[0]+=v[0]*dt;p[1]+=v[1]*dt;p[2]+=v[2]*dt;
 if(p[1]<r){ p[1]=r;if(v[1]<0)v[1]*=s.impact?-.19:-.42;if(Math.abs(v[1])<.22)v[1]=0;v[0]*=s.impact?.72:.91;v[2]*=s.impact?.75:.94; }
 if(!s.goal&&!s.frameHit&&v[2]<0&&z0>=.04+r&&p[2]<=.04+r){
  const posts=Math.abs(Math.abs(p[0])-1.54)<=.04+r&&within(p[1],-r,2.08+r),bar=within(p[1],2-r,2.08+r)&&Math.abs(p[0])<=1.58+r;
  if(posts||bar){s.frameHit=true;p[2]=.04+r;v[2]*=-.59;v[0]+=(p[0]>=0?1:-1)*.66;if(bar)v[1]-=1.55;}
 }
 if(!s.goal&&!s.frameHit&&z0>=-r&&p[2]<=-r&&Math.abs(p[0])<=1.5-r&&within(p[1],r,2-r))s.goal=true;
 if(s.goal&&!s.impact){
  const lx=clamp(p[0],-1.45,1.45), ly=clamp(p[1],.065,1.95), hit=backDepth(lx,ly)+r;
  const side=Math.abs(p[0])>1.52-r&&p[2]<-.17, top=p[1]>2.02-r&&p[2]<-.17;
  if((p[2]<hit&&v[2]<0)||side||top){
   const kind=side?'côté':top?'haut':'fond';
   s.impact={x:lx,y:ly,z:p[2],at:s.elapsed,speed:Math.hypot(...v),kind,base:hit};
   s.netSpeed=Math.min(5.65,Math.max(1.25,-v[2]*.26));
   if(kind==='fond')p[2]=hit;
   else if(side){p[0]=Math.sign(p[0])*(1.52-r);v[0]*=-.15;}
   else{p[1]=2.02-r;v[1]=Math.min(0,v[1]);}
   v[2]=Math.max(-2.3,v[2]*.13);v[0]*=.28;v[1]*=.51;
  }
 }
 spring(s,0,dt);
 if(s.impact){
  const back = backDepth(p[0],Math.min(1.99,p[1])) + r - Math.max(0,s.deflection)*.95;
  if(p[2]<back){p[2]=back;if(v[2]<0)v[2]=Math.min(.56,-v[2]*.13);}
  if(Math.abs(p[0])>1.52-r){p[0]=Math.sign(p[0])*(1.52-r);v[0]*=-.15;}
  v[0]*=Math.exp(-(p[1]<=r+.01?7:2)*dt);v[2]*=Math.exp(-(p[1]<=r+.01?8:2.8)*dt);
  if(p[1]<=r+.002 && Math.abs(v[2])+Math.abs(v[0])+Math.abs(v[1])<.045)s.settled=true;
 }
}
export function tick(s,dt){
 s.lag+=clamp(dt,0,.10);
 while (s.lag+1e-12>=h){substep(s,h);s.lag-=h;}
 return s;
}
// Position déformée du maillage existant, sans déplacer les points d'attache.
export function deform(s,x,y,z,out){
 out[0]=x;out[1]=y;out[2]=z;if(!s?.impact)return out;
 const {impact:i,elapsed,deflection:q}=s;const t=elapsed-i.at;
 const d=Math.hypot(x-i.x,(y-i.y)*.96,(z-i.z)*.40);
 const bump=Math.exp(-d*d/.43), wave=Math.exp(-2.85*t)*.043*Math.sin(16*d-29*t)*Math.exp(-((d-3.6*t)**2)/.23);
 const rear=clamp((-z-.07)/.81,0,1);const xEdge=clamp((1.525-Math.abs(x))/.31,0,1);const yEdge=clamp(Math.min(y-.04,2.03-y)/.29,0,1);const flex=rear*rear;
 out[2]-=(q*bump+wave)*flex*xEdge*yEdge;
 if(i.kind==='côté')out[0]+=Math.sign(i.x)*(q*bump+wave)*flex*yEdge*clamp((Math.abs(x)-1.15)/.37,0,1)*.72;
 if(i.kind==='haut')out[1]+=(q*bump+wave)*flex*xEdge*clamp((y-1.60)/.41,0,1)*.62;
 return out;
}
