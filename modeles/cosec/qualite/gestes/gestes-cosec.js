// Couche facultative d'affichage. Ne décide ni du tir ni de l'impact.
export const PROFILS=Object.freeze(['faible','moyen','haut']);
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const forme={
 jet:{'debut:arme':[-.045,-.07],'arme:lacher':[-.13,-.20],'debut:lacher':[-.16,-.23],'lacher:fin':[.14,.18]},
 suspension:{'debut:appel':[-.055,-.085],'appel:lacher':[-.085,-.13],'lacher:reception':[.075,.105],'reception:fin':[.11,.17]},
 passe:{'debut:lacher':[-.08,-.11],'arme:lacher':[-.08,-.11],'lacher:fin':[.08,.12]},
 parade:{'debut:contact':[-.13,-.19],'appui:contact':[-.078,-.12],'contact:retour':[-.08,-.12],'retour:fin':[.09,.14],'contact:fin':[-.03,-.06]},
};
function profil(p){if(!PROFILS.includes(p))throw new RangeError('Profil COSEC inconnu : '+p);}
// PCHIP monotone : pas d'aller-retour ni de dépassement entre repères, sans changement de pose aux repères.
function construire(pts,linear){
 const n=pts.length,x=pts.map(p=>p[0]),y=pts.map(p=>p[1]),h=x.slice(1).map((v,i)=>v-x[i]),d=h.map((z,i)=>(y[i+1]-y[i])/z),m=new Array(n);
 m[0]=d[0];m[n-1]=d[n-2];
 for(let i=1;i<n-1;i++){const a=d[i-1],b=d[i],w1=2*h[i]+h[i-1],w2=h[i]+2*h[i-1];m[i]=a*b>0?(w1+w2)/(w1/a+w2/b):0;}
 for(let i=0;i<n-1;i++){if(d[i]===0){m[i]=m[i+1]=0;continue;}const mag=Math.hypot(m[i]/d[i],m[i+1]/d[i]);if(mag>3){m[i]*=3/mag;m[i+1]*=3/mag;}}
 return t=>{if(!Number.isFinite(t)||t<=x[0])return y[0];if(t>=x[n-1])return y[n-1];let j=1;while(t>x[j])j++;if(t===x[j])return y[j];const i=j-1,z=(t-x[i])/h[i];if(linear)return y[i]+(y[j]-y[i])*z;const q=z*z,c=q*z;return clamp((2*c-3*q+1)*y[i]+(c-2*q+z)*h[i]*m[i]+(-2*c+3*q)*y[j]+(c-q)*h[i]*m[j],y[i],y[j]);};
}
// Reprendre les paires [t, u] que le moteur donne déjà à suivre(), sans renommer ni déplacer les événements.
// `u` est une phase 0..1, `t` est l'horloge VISUELLE du geste dans la même unité que le moteur.
export function courbeGeste(mode,geste,ancrages){
 profil(mode);if(!Array.isArray(ancrages)||ancrages.length<2)throw new TypeError('Au moins deux repères requis');
 const base=ancrages.map(({nom,t,u})=>({nom,t,u}));
 for(let i=0;i<base.length;i++){const p=base[i],q=base[i-1];if(!Number.isFinite(p.t)||!Number.isFinite(p.u)||p.u<0||p.u>1||(q&&(p.t<=q.t||p.u<q.u)))throw new RangeError('Repères invalides ou hors ordre');}
 const pts=[];let effect=false;
 for(let i=0;i<base.length;i++){const a=base[i],b=base[i+1];pts.push([a.t,a.u]);if(!b||mode==='faible'||b.u===a.u)continue;const f=forme[geste]?.[a.nom+':'+b.nom];if(!f)continue;
  const bend=f[mode==='haut'?1:0];effect=true;
  pts.push([a.t+(b.t-a.t)*.5,a.u+(b.u-a.u)*(.5+bend)]);
 }
 return construire(pts,!effect);
}
// Dribble graphique: la prise quitte et retrouve la paume aux mêmes repères que le jeu,
// et le point bas reste à la fraction fournie par le moteur. Ne jamais écrire la position autoritaire avec ce résultat.
export function hauteurDribble(mode,phase,ySol,yMain,contact=.5){
 profil(mode);const u=clamp(phase),y0=Math.max(ySol,yMain);if(mode==='faible'||!Number.isFinite(u))return null;
 const c=clamp(contact,.05,.95),z=u<=c?1-u/c:(u-c)/(1-c),curve=mode==='haut'?Math.pow(z,1.48):Math.pow(z,1.26);
 return ySol+(y0-ySol)*curve;
}
// Empreinte optique du lancer. Ne touche qu'au quaternion du maillage ballon ; aucun accès à sa position.
// L'axe dépend de la vélocité de départ déjà connue. sample() est déterministe même après un saut d'image.
export function rotationVol(T,mode,quaternionInitial,velocite,{gaucher=false,geste='jet'}={}){
 profil(mode);if(mode==='faible'||velocite.lengthSq()<1e-8)return null;
 const init=quaternionInitial.clone(),axis=new T.Vector3().crossVectors(velocite,new T.Vector3(0,1,0));
 if(axis.lengthSq()<1e-7)axis.set(1,0,0);axis.normalize();axis.y=gaucher?-.31:.31;axis.normalize();
 const rates=mode==='haut'?{jet:5.8,suspension:7.3,passe:4.1}:{jet:3.2,suspension:4.2,passe:2.7};const rate=rates[geste]??rates.jet, q=new T.Quaternion();
 return {sample(ms,out){if(!Number.isFinite(ms))return out.copy(init);return out.copy(init).premultiply(q.setFromAxisAngle(axis,rate*Math.max(0,ms)/1000));}};
}
// Clone les matériaux existants par rôle; conserve leur texture, l'UV, la tenue, le numéro et le squelette.
// Appliquer après la sélection des kits. Appeler dispose() avant un changement de kit/profil ou de scène.
export function finitions(mode,{ballon,joueurs=[]}={}){
 profil(mode);if(mode==='faible')return {dispose(){}};
 const haut=mode==='haut',owned=[],restores=[];const cache=new Map();let dead=false;
 function appliquer(obj,role){if(!obj?.traverse)return;obj.traverse(o=>{if(!o.isMesh||Array.isArray(o.material)||!o.material?.isMeshStandardMaterial)return;
  // Uniquement les surfaces existantes du personnage ; ne pas transformer les panneaux de numéros montés sur le rig.
  if(role==='joueur'&&!o.isSkinnedMesh)return;
  const original=o.material,r=role==='ballon'?'ballon':/^tete$/i.test(original.name)?'tete':'tenue';
  if(!cache.has(original))cache.set(original,{});const lc=cache.get(original);let m=lc[r];
  if(!m){m=lc[r]=original.clone();owned.push(m);
   if(r==='ballon'){const joint=/joint/.test(m.name),sombre=joint||/marine/.test(m.name);m.roughness=joint?.86:haut?.49:.63;m.metalness=0;m.color.multiplyScalar(sombre?.72:1.09);}
   else if(r==='tenue'){m.roughness=haut?.69:.8;if(m.normalMap)m.normalScale.multiplyScalar(haut?1.20:1.03);m.envMapIntensity*=haut?1.13:1.04;}
   else{m.roughness=.86;}
  }
  o.material=m;restores.push([o,original,m]);
 });}
 appliquer(ballon,'ballon');for(const j of joueurs)appliquer(j,'joueur');
 return {dispose(){if(dead)return;dead=true;for(const [o,b,m] of restores)if(o.material===m)o.material=b;owned.forEach(m=>m.dispose());}};
}
