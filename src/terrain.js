import * as T from 'three'
import {Batch,SURFACE,inside,ring,random} from './architecture.js'

function boundsOf(p){
  let x1=Infinity,z1=Infinity,x2=-Infinity,z2=-Infinity
  for(const [x,z] of p){
    if(x<x1)x1=x;if(z<z1)z1=z;if(x>x2)x2=x;if(z>z2)z2=z
  }
  return [x1,z1,x2,z2]
}

export function terrain(data){
  const b=new Batch(), roads=new Batch()
  const bounds=Math.max(400,Number(data?.bounds)||1580)
  const extent=Math.max(1850,bounds*1.18)

  // Subdivided core meadow enables smooth per-vertex thermal cooling plumes.
  const coreSpan=bounds*2
  const segs=44
  const step=coreSpan/segs
  for(let i=0;i<segs;i++){
    const x0=-bounds+i*step,x1=x0+step
    for(let j=0;j<segs;j++){
      const z0=-bounds+j*step,z1=z0+step
      b.quad([x0,-.12,z0],[x0,-.12,z1],[x1,-.12,z1],[x1,-.12,z0],'#b7ce91',-1,SURFACE.GROUND)
    }
  }
  // Outer skirt frame extending to world extent so edges never show void.
  if(extent>bounds){
    b.quad([-extent,-.12,-extent],[-extent,-.12,-bounds],[extent,-.12,-bounds],[extent,-.12,-extent],'#b7ce91',-1,SURFACE.GROUND)
    b.quad([-extent,-.12,bounds],[-extent,-.12,extent],[extent,-.12,extent],[extent,-.12,bounds],'#b7ce91',-1,SURFACE.GROUND)
    b.quad([-extent,-.12,-bounds],[-extent,-.12,bounds],[-bounds,-.12,bounds],[-bounds,-.12,-bounds],'#b7ce91',-1,SURFACE.GROUND)
    b.quad([bounds,-.12,-bounds],[bounds,-.12,bounds],[extent,-.12,bounds],[extent,-.12,-bounds],'#b7ce91',-1,SURFACE.GROUND)
  }

  const rng=random(8), blocked=new Set(), unit=4
  const offset=Math.ceil(extent/unit)+64
  const stride=offset*2+64
  const key=(x,z)=>(Math.floor(x/unit)+offset)*stride+(Math.floor(z/unit)+offset)
  function block(x,z,w){
    for(let i=-w;i<=w;i+=unit)for(let j=-w;j<=w;j+=unit)blocked.add(key(x+i,z+j))
  }

  const paint={grass:'#a9c686',wood:'#8eae77',water:'#77bfbc',parking:'#b8b5a7'}
  const areaTag={grass:SURFACE.GRASS,wood:SURFACE.WOOD,water:SURFACE.WATER,parking:SURFACE.PARKING}
  const areaY={grass:-.096,wood:-.074,water:-.052,parking:-.03}
  const treeData=[]

  for(const area of data?.areas||[]){
    const p=ring(area.points),k=area.kind
    if(p.length<3)continue
    b.poly(p,areaY[k]??-.1,paint[k]||paint.grass,-1,areaTag[k]??SURFACE.GRASS)
  }

  for(const {points:raw,width:w=3,kind:k} of data?.roads||[]){
    const p=Array.isArray(raw)?raw:[]
    if(p.length<2)continue
    const main=k==='road',stream=k==='stream',thick=stream?Math.max(4.5,w):main?Math.max(4,w):Math.max(1.6,w)
    const y=stream?.01:main?.1:.05
    roads.path(p,thick+(main?2:.55),y,stream?'#859e74':main?'#e3ddc9':'#c4bc9d',main||stream,false,stream?SURFACE.GRASS:SURFACE.CURB)
    roads.path(p,thick,y+.02,stream?'#6bbcb8':main?'#96958c':'#ebe1cb',main||stream,false,stream?SURFACE.STREAM:main?SURFACE.ROAD:SURFACE.PATH)
    if(main&&thick>=6)roads.path(p,.18,y+.045,'#fff4cd',false,true,SURFACE.STRIPE)
    for(let i=1;i<p.length;i++){
      const [x,z]=p[i-1],dx=p[i][0]-x,dz=p[i][1]-z,len=Math.hypot(dx,dz)
      if(len<.01)continue
      for(let d=0;d<len;d+=3.5)block(x+dx*d/len,z+dz*d/len,Math.ceil(thick/2)+1)
    }
  }

  const obstacles=[...(data?.buildings||[]),...(data?.areas||[]).filter(a=>['parking','water'].includes(a.kind))]
  for(const obj of obstacles){
    const p=ring(obj.points)
    if(p.length<3)continue
    const [x1,z1,x2,z2]=boundsOf(p)
    for(let x=x1;x<x2;x+=unit)for(let z=z1;z<z2;z+=unit)if(inside(p,x,z))block(x,z,4)
  }

  function add(x,z,r){treeData.push([x,z,r]);block(x,z,5)}
  const maxTreeDist=Math.min(1200,bounds*.95)
  for(const [x,z] of data?.trees||[]){
    if(Number.isFinite(x)&&Number.isFinite(z)&&Math.hypot(x,z)<maxTreeDist)add(x,z,2.8+rng()*3.3)
  }
  const woodMax=Math.min(900,bounds*.85)
  for(const {kind,points:raw} of data?.areas||[]){
    if(kind!=='wood')continue
    const p=ring(raw)
    if(p.length<3)continue
    const [x1,z1,x2,z2]=boundsOf(p)
    for(let x=x1;x<x2;x+=8)for(let z=z1;z<z2;z+=8){
      const a=x+rng()*7,c=z+rng()*7
      if(Math.hypot(a,c)<woodMax&&!blocked.has(key(a,c))&&inside(p,a,c))add(a,c,3+rng()*3.5)
    }
  }
  // Supplemental canopy is a visual estimate in places with sparse survey coverage.
  const coreCheck=Math.min(400,bounds*.4)
  const spread=Math.min(840,bounds*.55)
  const densityTarget=Math.round(1450*(spread/840)**2)
  if(treeData.filter(([x,z])=>Math.hypot(x,z)<coreCheck).length<densityTarget){
    const clusters=Math.round(2100*(spread/840)**2)
    for(let i=0;i<clusters;i++){
      const cx=rng()*spread*2-spread,cz=rng()*spread*2-spread
      for(let j=0;j<5;j++){
        const x=cx+rng()*22,z=cz+rng()*22
        if(Math.abs(x)<bounds*.92&&Math.abs(z)<bounds*.92&&!blocked.has(key(x,z)))add(x,z,2.8+rng()*3.2)
      }
    }
  }

  const ground=b.mesh(), streets=roads.mesh()
  // Fine grass/paper grain remains anchored to the ground while orbiting.
  ground.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 fieldPos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfieldPos=position.xz;')
    shader.fragmentShader='varying vec2 fieldPos;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 q=floor(fieldPos*2.0);
      float grain=fract(sin(dot(q,vec2(12.83,77.22)))*4623.7);
      diffuseColor.rgb *= 0.98+grain*0.042+sin(fieldPos.x*.082+sin(fieldPos.y*.1))*cos(fieldPos.y*.143)*.03;
    `)
  }
  return {ground,streets,treeData,bounds,extent}
}

const SUMMER_TONES=['#7ca649','#7b9f48','#87aa4e','#94ac4a','#548646','#508558','#6e9749','#739d51','#437953','#a4b956','#8eb257','#489167']
const AUTUMN_MAPLE=['#b9412f','#ca5532','#d26a31','#a8392b','#d88035']
const AUTUMN_POPLAR=['#d8ab38','#dfb846','#c9992f','#d3a039']
const AUTUMN_OAK=['#9e653a','#b0753f','#8b5936','#c48b47']
const EVERGREEN=['#437953','#3d6f4e','#4a7f58']

export function applyForestSeason(group,weather='summer'){
  const crown=group?.userData?.crown
  const species=group?.userData?.species
  const summerColors=group?.userData?.summerColors
  if(!crown||!species||!summerColors)return
  if(group.userData.season===weather)return
  group.userData.season=weather
  const c=new T.Color()
  const rng=random(1337)
  for(let i=0;i<species.length;i++){
    const sp=species[i]
    const n=i*3
    const sr=summerColors[n],sg=summerColors[n+1],sb=summerColors[n+2]
    if(weather==='autumn'){
      if(sp===0)c.set(EVERGREEN[i%EVERGREEN.length])
      else if(sp===1)c.set(AUTUMN_MAPLE[Math.floor(rng()*AUTUMN_MAPLE.length)])
      else if(sp===2)c.set(AUTUMN_POPLAR[Math.floor(rng()*AUTUMN_POPLAR.length)])
      else if(sp===3)c.set(AUTUMN_OAK[Math.floor(rng()*AUTUMN_OAK.length)])
      else c.setRGB(sr*1.04+.03,sg*.92,sb*.72)
    }else if(weather==='heatwave'){
      if(sp===0)c.setRGB(sr*.96,sg*.95,sb*.86)
      else c.setRGB(Math.min(1,sr*1.08+.02),sg*.98,sb*.76)
    }else if(weather==='storm'){
      c.setRGB(sr*.8,sg*.86,sb*.92)
    }else{
      c.setRGB(sr,sg,sb)
    }
    crown.setColorAt(i,c)
  }
  if(crown.instanceColor)crown.instanceColor.needsUpdate=true
}

export function forest(trees,added=false){
  const group=new T.Group(),rng=random(849),o=new T.Object3D(),color=new T.Color()
  if(!trees?.length)return group
  const trunk=new T.InstancedMesh(new T.CylinderGeometry(.16,.36,1,6),new T.MeshLambertMaterial({color:'#695340'}),trees.length)
  const crown=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshLambertMaterial({flatShading:true}),trees.length)
  const blob=new T.InstancedMesh(new T.CircleGeometry(1,14),new T.ShaderMaterial({
    transparent:true,depthWrite:false,vertexShader:`
      varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;void main(){gl_FragColor=vec4(0.045,0.099,0.02,.31*pow(max(0.,1.-length(v)),1.4));
    #include <colorspace_fragment>
    }`
  }),trees.length)
  const species=new Uint8Array(trees.length)
  const summerColors=new Float32Array(trees.length*3)

  trees.forEach(([x,z,r],i)=>{
    const roll=rng()
    // 0: evergreen, 1: red maple, 2: tulip poplar, 3: swamp white oak, 4: mixed olive
    const sp=added?1:roll<.18?0:roll<.46?1:roll<.7?2:roll<.88?3:4
    species[i]=sp
    const hMul=sp===2?1.88:sp===3?1.45:sp===0?1.35:1.58
    const h=r*(hMul+rng()*.55)
    const trunkW=sp===3?r*.3:sp===2?r*.21:r*.25
    o.position.set(x,h*.5,z);o.rotation.set(0,0,0);o.scale.set(trunkW,h,trunkW);o.updateMatrix()
    trunk.setMatrixAt(i,o.matrix)
    const sx=sp===3?r*1.22:sp===2?r*.82:sp===0?r*.88:r*1.02
    const sy=sp===2?r*1.36:sp===3?r*.86:sp===0?r*1.26:r*(.94+rng()*.32)
    const sz=sp===3?r*1.18:sp===2?r*.82:sp===0?r*.88:r*.98
    o.position.y=h;o.scale.set(sx,sy,sz);o.rotation.set(rng()*.45,rng()*6.28,0);o.updateMatrix()
    crown.setMatrixAt(i,o.matrix)
    const baseHex=added?'#22b877':sp===0?EVERGREEN[i%EVERGREEN.length]:SUMMER_TONES[Math.floor(rng()*SUMMER_TONES.length)]
    color.set(baseHex)
    summerColors[i*3]=color.r;summerColors[i*3+1]=color.g;summerColors[i*3+2]=color.b
    crown.setColorAt(i,color)
    o.position.y=.165;o.scale.setScalar(r*(sp===3?1.82:1.6));o.rotation.set(-Math.PI/2,0,0);o.updateMatrix();blob.setMatrixAt(i,o.matrix)
  })
  crown.castShadow=true;crown.receiveShadow=true
  group.userData={crown,trunk,blob,species,summerColors,season:'summer'}
  group.add(trunk,crown,blob)
  return group
}
