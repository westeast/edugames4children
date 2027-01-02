import { state } from './config.js';
import { getCamera, getScene } from './engine.js';
import { getPlayerRoot, playAnimation } from './character.js';
import { getChaserRoot } from './chaser.js';
import { getWorldPositionAt } from './track.js';
import { isLava, liquidHeight } from './valley.js';
import { playImpact } from './audio.js';

const B = window.BABYLON;
let fall;

export function beginFall(collision) {
    const piece = state.trackPieces.find(p=>state.distance<p._pieceZ+p._pieceLength);
    const yaw = piece.rotation.y;
    const origin = getWorldPositionAt(state.distance);
    origin.y += state.playerY;
    const forward = new B.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const right = new B.Vector3(forward.z,0,-forward.x);
    const lateral = collision.type==='ledge' ? -collision.side*1.35 : state.playerX;
    const advance = piece.bend ? 3.8 : collision.type==='ledge' ? 1.3 : .22;
    const target = origin.add(right.scale(lateral)).add(forward.scale(advance));
    const start = origin.add(right.scale(state.playerX));
    const turnDelay = piece.bend ? .35 : 0;
    fall = { start,target,forward,yaw,turnDelay,elapsed:0,
        cameraStart:getCamera().position.clone(),
        flight:Math.sqrt((start.y-liquidHeight)/10), splash:null };
    getChaserRoot()?.setEnabled(false);
    playAnimation('DeathFalling01');
    getPlayerRoot().scaling.setAll(1);
}

function splash(target,lava) {
    const scene = getScene();
    const root = new B.TransformNode('impact',scene);
    root.position.set(target.x,liquidHeight+.03,target.z);
    const colors = lava ? ['#fc4815','#ffac16','#fff171'] : ['#15accd','#66eaff','#edffff'];
    const materials = colors.map(color=>{
        const mat = new B.StandardMaterial('spray',scene);
        mat.disableLighting = true;
        mat.emissiveColor = B.Color3.FromHexString(color);
        return mat;
    });
    const rings = materials.map((material,i)=>{
        const ring = B.MeshBuilder.CreateTorus('ripple',{diameter:2,thickness:.09,tessellation:48},scene);
        ring.parent = root;
        ring.material = material;
        return ring;
    });
    const drops = Array.from({length:90},(_,i)=>{
        const mesh = B.MeshBuilder.CreateSphere('droplet',{segments:3,diameter:1},scene);
        mesh.parent = root;
        mesh.material = materials[i%3];
        const angle = Math.random()*Math.PI*2;
        const radial = 1.1+Math.random()*3.3;
        return {mesh,dx:Math.cos(angle)*radial,dz:Math.sin(angle)*radial,
            speed:4+Math.random()*7,size:.06+Math.random()*.16};
    });
    return {root,drops,rings,materials};
}

function updateSplash(age) {
    const {drops,rings} = fall.splash;
    rings.forEach((ring,i)=>{
        const t = age-.11*i;
        ring.setEnabled(t>=0);
        ring.scaling.set(.3+3*t,Math.max(.01,1.6-1.65*t),.3+3*t);
    });
    for (const {mesh,dx,dz,speed,size} of drops) {
        const y = age*(speed-11*age);
        mesh.setEnabled(y>=0);
        mesh.position.set(dx*(age+.15),y,dz*(age+.15));
        mesh.scaling.set(size,size*(1+Math.abs(speed-22*age)*.22),size);
    }
}

export function updateFall(dt) {
    const {start,target,flight,turnDelay,forward,yaw,cameraStart} = fall;
    fall.elapsed += dt;
    const t = Math.max(0,fall.elapsed-turnDelay);
    const age = t-flight;
    const player = getPlayerRoot();
    const progress = Math.min(1,fall.elapsed/(turnDelay+.36));
    B.Vector3.LerpToRef(start,target,progress,player.position);
    player.position.y = (age<0 ? start.y-10*t*t : liquidHeight-8*age)-.4;
    player.rotation.set(-.18*Math.sin(3*t), yaw+t*.45, .18*Math.sin(5*t));
    // Cut to a reverse angle below the deck before the lip hides the runner.
    const camera = getCamera();
    const focus = player.position.clone();
    focus.y = Math.max(liquidHeight+.72,focus.y+.9);
    if(t<.25) {
        camera.position.copyFrom(cameraStart);
    } else {
        camera.position.copyFrom(target).addInPlace(forward.scale(5.8));
        camera.position.y = Math.min(start.y-3.2,focus.y+3);
    }
    camera.setTarget(focus);
    if (age<0) return false;
    if (!fall.splash) {
        state.isDead = true;
        const lava = isLava(target.x,target.z);
        fall.splash = splash(target,lava);
        if (state.soundEnabled) playImpact(lava);
    }
    updateSplash(age);
    return age>=1.15;
}

export function resetFall() {
    if (!fall) return;
    if (fall.splash) {
        fall.splash.root.dispose();
        fall.splash.materials.forEach(m=>m.dispose());
    }
    getPlayerRoot().rotation.setAll(0);
    fall = null;
}
