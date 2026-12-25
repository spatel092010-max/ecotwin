import * as T from 'three'
import skeleton from 'straight-skeleton'
const {SkeletonBuilder}=skeleton

export const SURFACE = {
  GROUND: 0,
  GRASS: 1,
  WOOD: 2,
  WATER: 3,
  PARKING: 4,
  ROAD: 5,
  PATH: 6,
  STREAM: 7,
  CURB: 8,
  ROOF_SLOPED: 9,
  ROOF_FLAT: 10,
  WALL: 11,
  FACADE: 12,
  STRIPE: 13,
}

export function random(seed=2841) {
  return () => (seed = Math.imul(1664525,seed)+1013904223 >>> 0)/4294967296
}
const palette = new Map()
function rgb(c) {
  if(!palette.has(c)) palette.set(c,new T.Color(c).toArray())
  return palette.get(c)
}
export function inside(p,x,z){
  if(!p||p.length<3)return false
  let yes=false
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const a=p[i],b=p[j]
    if((a[1]>z)!=(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])yes=!yes
  }
  return yes
}
export function ring(p){
  if(!Array.isArray(p))return []
  const q=p.filter((v,i)=>Array.isArray(v)&&v.length>=2&&Number.isFinite(v[0])&&Number.isFinite(v[1])&&(i===0||v[0]!==p[i-1][0]||v[1]!==p[i-1][1]))
  if(q.length&&q[0][0]===q.at(-1)[0]&&q[0][1]===q.at(-1)[1]) q.pop()
  return q
}
function triangulate(points){
  if(!points||points.length<3)return []
  const q=points.map(p=>new T.Vector2(p[0],p[1]))
  return T.ShapeUtils.triangulateShape(q,[])
}
export class Batch {
  positions=[]; colors=[]; ids=[]; tags=[]
  tri(a,b,c,col,id=-1,tag=0){
    const r=rgb(col)
    this.positions.push(...a,...b,...c)
    this.colors.push(...r,...r,...r)
    this.ids.push(id)
    this.tags.push(tag)
  }
  quad(a,b,c,d,col,id=-1,tag=0){
    this.tri(a,b,c,col,id,tag); this.tri(a,c,d,col,id,tag)
  }
  plane(x,y,z,w,d,c,id=-1,tag=0){
    this.quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],c,id,tag)
  }
  box(cx,cy,cz,w,h,d,col,rotY=0,id=-1,tag=0){
    const hw=w/2,hh=h/2,hd=d/2
    const c=Math.cos(rotY),s=Math.sin(rotY)
    const pt=(lx,ly,lz)=>[cx+lx*c-lz*s,cy+ly,cz+lx*s+lz*c]
    const v=[
      pt(-hw,-hh,-hd),pt(hw,-hh,-hd),pt(hw,-hh,hd),pt(-hw,-hh,hd),
      pt(-hw,hh,-hd),pt(hw,hh,-hd),pt(hw,hh,hd),pt(-hw,hh,hd),
    ]
    this.quad(v[4],v[7],v[6],v[5],col,id,tag) // top
    this.quad(v[0],v[1],v[2],v[3],col,id,tag) // bottom
    this.quad(v[3],v[2],v[6],v[7],col,id,tag) // +z
    this.quad(v[1],v[0],v[4],v[5],col,id,tag) // -z
    this.quad(v[2],v[1],v[5],v[6],col,id,tag) // +x
    this.quad(v[0],v[3],v[7],v[4],col,id,tag) // -x
  }
  poly(p,y,c,id=-1,tag=0) {
    if(!p||p.length<3)return
    const verts=p.map(([x,z])=>[x,y,z])
    for(const [i,j,k] of triangulate(p)) this.tri(verts[i],verts[k],verts[j],c,id,tag)
  }
  disc(x,z,r,y,c,n=10,id=-1,tag=0){
    for(let i=0;i<n;i++){
      const a=2*Math.PI*i/n,b=2*Math.PI*(i+1)/n
      this.tri([x,y,z],[x+r*Math.cos(b),y,z+r*Math.sin(b)],[x+r*Math.cos(a),y,z+r*Math.sin(a)],c,id,tag)
    }
  }
  path(p,w,y,c,round=false,striped=false,tag=0){
    if(!p||p.length<2)return
    for(let i=1;i<p.length;i++){
      const [x,z]=p[i-1],dx=p[i][0]-x,dz=p[i][1]-z,L=Math.hypot(dx,dz)
      if(L<.01)continue
      const at=(s,t)=>[x+(dx*s-dz*t)/L,y,z+(dz*s+dx*t)/L]
      if(striped){
        for(let s=0;s<L;s+=6){
          const end=Math.min(s+2.7,L)
          this.quad(at(s,-w/2),at(s,w/2),at(end,w/2),at(end,-w/2),c,-1,tag)
        }
      }else{
        this.quad(at(-.12,-w/2),at(-.12,w/2),at(L+.12,w/2),at(L+.12,-w/2),c,-1,tag)
        if(round)this.disc(x,z,w/2,y,c,8,-1,tag)
      }
    }
  }
  mesh(cast=false){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.computeVertexNormals()
    const m=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,shadowSide:T.DoubleSide}))
    m.receiveShadow=true; m.castShadow=cast
    m.userData.ids=this.ids
    m.userData.tags=new Uint8Array(this.tags)
    this.positions=[];this.colors=[];this.ids=[];this.tags=[]
    return m
  }
}

export async function initRoof(){
  try{await SkeletonBuilder.init();return true}catch{return false}
}
export function buildArchitecture(data,ready){
  const limestone=['#e7d3b3','#e5caac','#edd9bf','#e7cfac','#dec4a1','#e7cfb5']
  const tiles=['#b96040','#cb7051','#c56642','#b85a40','#ac644e','#98614b']
  const rng=random(), sample=a=>a[Math.floor(rng()*a.length)]
  const shell=new Batch(),detail=new Batch(),tops=[],roofFaces=[]
  const bounds=Math.max(600,Number(data?.bounds)||1580)
  const detailRadius=Math.min(1150,Math.max(800,bounds*.55))
  ;(data?.buildings||[]).forEach(({points,height,name=''},index)=>{
    const p=ring(points),h=Math.max(3,height||12)
    tops.push(h);roofFaces.push([])
    if(p.length<3)return
    if(T.ShapeUtils.isClockWise(p.map(v=>new T.Vector2(...v))))p.reverse()
    const near=Math.hypot(...p[0])<detailRadius
    const stone=sample(limestone),roof=sample(tiles)
    let sk
    if(ready&&near&&h<38&&p.length===4&&!/garage|stadium|parking|library|arena|gymnasium|power plant|swimming/i.test(name)){
      try{sk=SkeletonBuilder.buildFromPolygon([[...p,p[0]]])}catch{}
    }
    const pitch=sk?Math.min(.63,9/Math.max(.5,...sk.vertices.map(v=>v[2]))):0
    if(sk){
      const verts=sk.vertices.map(([x,z,d])=>[x,h+d*pitch,z])
      for(const face of sk.polygons){
        if(face.length<3)continue
        const flat=face.map(i=>sk.vertices[i])
        for(const t of triangulate(flat)){
          const [a,b,c]=t.map(i=>verts[face[i]])
          shell.tri(a,c,b,roof,index,SURFACE.ROOF_SLOPED)
          roofFaces[index].push([a,b,c])
          tops[index]=Math.max(tops[index],a[1],b[1],c[1])
        }
      }
    }
    shell.poly(p,h-.01,sk?roof:'#c5bdae',index,sk?SURFACE.ROOF_SLOPED:SURFACE.ROOF_FLAT)
    for(let i=0;i<p.length;i++){
      const [x,z]=p[i], next=p[(i+1)%p.length], dx=next[0]-x,dz=next[1]-z,L=Math.hypot(dx,dz)
      if(!L)continue
      function at(s,y,o=0){return [x+(dx*s+dz*o)/L,y,z+(dz*s-dx*o)/L]}
      function panel(batch,left,right,base,top,off,color,tag){
        batch.quad(at(left,base,off),at(left,top,off),at(right,top,off),at(right,base,off),color,index,tag)
      }
      panel(shell,0,L,0,h,0,stone,SURFACE.WALL)
      if(!near)continue
      panel(detail,0,L,0,1.2,.04,'#b4a48f',SURFACE.FACADE)
      panel(detail,0,L,h-.6,h+.06,.09,'#fcf2db',SURFACE.FACADE)
      panel(detail,0,L,h-.85,h-.6,.06,'#8c7967',SURFACE.FACADE)
      const n=Math.floor(L/3.25),levels=Math.max(1,Math.round(h/4))
      if(L>3&&L<165)for(let j=0;j<n;j++){
        const mid=L*(j+.5)/n
        const gl=sample(['#617479','#536568','#72868b','#415557'])
        for(let f=0;f<levels;f++){
          const y=1.24+f*h/levels
          panel(detail,mid-.65,mid+.65,y,Math.min(h-.9,y+1.88),.07,gl,SURFACE.FACADE)
          if(f===0&&n>5&&j===Math.floor(n/2)) panel(detail,mid-1,mid+1,.01,2.9,.12,'#544942',SURFACE.FACADE)
        }
      }
    }
  })
  const buildings=shell.mesh(true), facade=detail.mesh()
  function roofAt(i,x,z){
    if(i==null||i<0)return 0
    for(const [a,b,c] of roofFaces[i]||[]){
      const dx=x-a[0],dz=z-a[2],ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2]
      const det=ux*vz-uz*vx
      if(Math.abs(det)<1e-8)continue
      const u=(dx*vz-dz*vx)/det,v=(ux*dz-uz*dx)/det
      if(u>=0&&v>=0&&u+v<=1)return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1])
    }
    return data?.buildings?.[i]?.height||0
  }
  return {buildings,facade,tops,roofAt}
}
