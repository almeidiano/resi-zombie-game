import { loadMap } from '../server/map.ts';
const m = await loadMap('condo.glb'), n = m.nav;
const med=(x:number,z:number,r=2)=>{const a:number[]=[];for(let i=-r;i<=r;i+=.5)for(let j=-r;j<=r;j+=.5){const c=n.index(x+i,z+j);if(c>=0&&isFinite(n.ground[c]))a.push(n.ground[c]);}a.sort((p,q)=>p-q);return a[a.length>>1]};
console.log('chão (mediana 4 m); colunas x');const xs:number[]=[];for(let x=-44;x<=52;x+=4)xs.push(x);
console.log('     '+xs.map(x=>String(x).padStart(5)).join(''));
for(let z=-88;z<=92;z+=6)console.log(String(z).padStart(4)+' '+xs.map(x=>(med(x,z)??NaN).toFixed(1).padStart(5)).join(''));
console.log('cortes finos: teto da célula a cada 0,5 m');
for(const [z,a,b] of [[-52,-27,-17],[-20,-24,-12],[25,-14,-4],[55,-9,0],[-40,20,30],[-10,26,36],[20,33,42],[60,38,48]]){let s='';for(let x=a;x<=b;x+=.5){s+=n.ceiling[n.index(x,z)].toFixed(1)+' ';}console.log('z',z,'x',a,'->',b,s);}
