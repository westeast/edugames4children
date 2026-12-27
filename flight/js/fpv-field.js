import * as THREE from 'three';
import { scene } from './engine.js';

export const field = {getTerrainHeight: () => 0, updateChunks() {}};
const gates = [];
const course = [[0,4,-19],[0,5,-43],[4,6,-67],[10,5,-93],[8,7,-119],[0,5,-147]];
const radius = 3.2;

export function buildField() {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 512;
  const ctx = surface.getContext('2d');
  ctx.fillStyle = '#70964d';
  ctx.fillRect(0,0,512,512);
  ctx.fillStyle = '#789f54';
  ctx.fillRect(0,0,256,512);
  for (let i=0;i<15000;i++) {
    ctx.fillStyle = i%2 ? '#28422429' : '#eeffbd22';
    ctx.fillRect(Math.random()*512,Math.random()*512,2,3);
  }
  const grass = new THREE.CanvasTexture(surface);
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping;
  grass.repeat.set(400,400);
  grass.colorSpace = THREE.SRGBColorSpace;
  grass.anisotropy = 4;
  const land = new THREE.Mesh(new THREE.PlaneGeometry(4000,4000),new THREE.MeshLambertMaterial({map:grass}));
  land.rotation.x = -Math.PI/2;
  land.receiveShadow = true;
  scene.add(land);
  const stripe = new THREE.MeshBasicMaterial({color:0xf9f4d9});
  for (let i=0;i<course.length;i++) {
    const [x,y,z] = course[i];
    const gate = new THREE.Group();
    gate.position.set(x,y,z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius,0.19,10,64),new THREE.MeshBasicMaterial());
    rim.castShadow = true;
    gate.add(rim);
    for (let j=0;j<12;j++) {
      const tick = new THREE.Mesh(new THREE.TorusGeometry(radius,0.2,8,5,0.14),stripe);
      tick.rotation.z = j*Math.PI/6;
      gate.add(tick);
    }
    for (const side of [-1,1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.13,y,.13),rim.material);
      post.position.set(side*radius,-y/2,0);
      gate.add(post);
    }
    scene.add(gate);
    gates.push({rim,x,y,z});
    const [px,,pz] = course[i-1] || [0,0,0];
    for (let j=0;j<6;j++) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(.25,1.8),stripe);
      dash.rotation.x = -Math.PI/2;
      dash.position.set(px+(x-px)*j/6,.018,pz+(z-pz)*j/6);
      scene.add(dash);
    }
  }
  // Low-poly conifers and ridges provide scale beyond the marked training lane.
  for (let i=0;i<46;i++) {
    const a=i*2.4, r=340+110*Math.sin(i*7);
    const peak = new THREE.Mesh(new THREE.ConeGeometry(115,65+50*Math.sin(i*4),7),
      new THREE.MeshPhongMaterial({color:0x527683,flatShading:true}));
    peak.position.set(r*Math.cos(a),0,r*Math.sin(a)-60);
    scene.add(peak);
  }
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,8),
    new THREE.MeshLambertMaterial({color:0x245e49}),500);
  const obj = new THREE.Object3D();
  for (let i=0;i<trees.count;i++) {
    const h=4+Math.random()*12;
    obj.position.set((i%2?1:-1)*(30+Math.random()*180),h/2,90-Math.random()*380);
    obj.scale.set(h*.22,h,h*.22);
    obj.updateMatrix();
    trees.setMatrixAt(i,obj.matrix);
  }
  scene.add(trees);
}

export function highlight(next) {
  gates.forEach(({rim},i) => rim.material.color.setHex(i===next ? 0xff5500 : i<next ? 0x35ed99 : 0x1678c1));
}

export function passGate(index, from, to) {
  const g = gates[index];
  if (!g || from.z <= g.z || to.z > g.z) return false;
  const t = (g.z-from.z)/(to.z-from.z);
  return Math.hypot(from.x+(to.x-from.x)*t-g.x,from.y+(to.y-from.y)*t-g.y) < radius-.2;
}

export function gateHint(index, position) {
  const g = gates[index];
  if (!g) return '全部通过';
  const distance = Math.round(Math.hypot(position.x-g.x,position.y-g.y,position.z-g.z));
  return '穿环 ' + index + '/' + gates.length + '　·　' +
    (position.z <= g.z ? '已错过，请退回橙环前方' : '橙环 ' + distance + ' m　·　中心高度 ' + g.y + ' m');
}

export const gateCount = course.length;
