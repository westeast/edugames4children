// Temple Run - Demon Monkey Chaser

const B = window.BABYLON;

import { state, CHASER } from './config.js';
import { chaserOffset, getWorldPositionAt, getWorldHeadingAt } from './track.js';
import { playChomp } from './audio.js';
import { getPlayerRoot, playAnimation } from './character.js';

let scene = null;
let chaserRoot = null;
let chaserMeshes = [];
let chaserAnimations = {};

// === Load Chaser Model ===
export async function loadChaser(sceneRef) {
    scene = sceneRef;

    try {
        const result = await B.SceneLoader.ImportMeshAsync(
            null, 'assets/characters/demon_monkey/', 'demon_monkey_chaser.glb', scene
        );

        chaserMeshes = result.meshes;
        chaserRoot = new B.TransformNode('chaserRoot', scene);

        for (const mesh of result.meshes) {
            if (mesh.parent === null) {
                mesh.parent = chaserRoot;
            }
            mesh.isPickable = false;
        }

        // Extract animations
        for (const anim of result.animationGroups) {
            chaserAnimations[anim.name] = anim;
            anim.stop();
        }

        // Start run animation
        startChaserAnimation('Run', true);

        console.log('Chaser model loaded:', result.meshes.length, 'meshes',
            result.animationGroups.length, 'animations');

    } catch (e) {
        console.warn('Failed to load chaser GLB, creating fallback:', e.message);
        chaserRoot = createFallbackChaser(scene);
    }

    // Position behind player
    updateChaserPosition();

    return chaserRoot;
}

// === Fallback Chaser ===
function createFallbackChaser(scene) {
    const root = new B.TransformNode('chaserRootFallback', scene);

    // Demon monkey body (dark, menacing)
    const body = B.MeshBuilder.CreateBox('chaserBody', { width: 0.8, height: 1.2, depth: 0.5 }, scene);
    body.position.y = 1.0;
    body.parent = root;
    const bodyMat = new B.StandardMaterial('chaserBodyMat', scene);
    bodyMat.diffuseColor = new B.Color3(0.15, 0.1, 0.1); // Dark red-brown
    bodyMat.emissiveColor = new B.Color3(0.1, 0.02, 0.02); // Slight glow
    body.material = bodyMat;

    // Head
    const head = B.MeshBuilder.CreateSphere('chaserHead', { diameter: 0.5 }, scene);
    head.position.y = 1.9;
    head.parent = root;
    const headMat = new B.StandardMaterial('chaserHeadMat', scene);
    headMat.diffuseColor = new B.Color3(0.2, 0.1, 0.1);
    headMat.emissiveColor = new B.Color3(0.15, 0.03, 0.0);
    head.material = headMat;

    // Eyes (red glowing)
    for (let i = -1; i <= 1; i += 2) {
        const eye = B.MeshBuilder.CreateSphere('chaserEye' + i, { diameter: 0.08 }, scene);
        eye.position.set(i * 0.12, 1.95, 0.2);
        eye.parent = root;
        const eyeMat = new B.StandardMaterial('chaserEyeMat', scene);
        eyeMat.diffuseColor = new B.Color3(1.0, 0.1, 0.0);
        eyeMat.emissiveColor = new B.Color3(1.0, 0.2, 0.0);
        eye.material = eyeMat;
    }

    chaserMeshes = [body, head];
    return root;
}

// === Start Chaser Animation ===
function startChaserAnimation(name, loop) {
    // Try exact match
    if (chaserAnimations[name]) {
        chaserAnimations[name].start(loop);
        return;
    }

    // Fuzzy match
    const nameLower = name.toLowerCase();
    for (const [key, anim] of Object.entries(chaserAnimations)) {
        if (key.toLowerCase().includes(nameLower)) {
            anim.start(loop);
            return;
        }
    }
}

// === Update Chaser ===
export function updateChaser(dt) {
    if (!chaserRoot) return;

    // Chaser behavior:
    // - When player is running well, chaser slowly falls behind
    // - When player stumbles (hits obstacle without dying), chaser catches up
    // - Chaser distance affects visual size and sound

    if (state.isDead) {
        // Chaser reaches the player on death
        state.chaserDistance = Math.max(0, state.chaserDistance - dt * 15);
    } else if (state.chaserCatchingUp) {
        // Chaser lunges forward
        state.chaserDistance -= CHASER.CATCH_UP_SPEED * dt;
        if (state.chaserDistance <= 5) {
            state.chaserCatchingUp = false;
        }
    } else {
        // FIX(D-16): normal-play chase pressure.
        // Before this fix the only non-death branch was a monotonic drift back to
        // CHASER.MAX_DISTANCE (50), so chaserDistance never dropped below the
        // visibility threshold and the demon monkey was never seen while playing.
        // Now the chaser lunges toward the player once per PRESSURE_CYCLE, closing
        // to MIN_DISTANCE, then drifts back — so the threat is periodically visible.
        state.chaserPressureTime += dt;
        const phase = state.chaserPressureTime % CHASER.PRESSURE_CYCLE;
        const closing = phase < CHASER.PRESSURE_CYCLE / 2;
        if (closing) {
            state.chaserDistance -= CHASER.PRESSURE_SPEED * dt;
            if (state.chaserDistance < CHASER.MIN_DISTANCE) {
                state.chaserDistance = CHASER.MIN_DISTANCE;
            }
        } else {
            state.chaserDistance += CHASER.DRIFT_BACK_SPEED * dt;
            if (state.chaserDistance > CHASER.MAX_DISTANCE) {
                state.chaserDistance = CHASER.MAX_DISTANCE;
            }
        }
    }

    updateChaserPosition();
}

// === Update Chaser Position ===
function updateChaserPosition() {
    if (!chaserRoot) return;

    // Follow the runner's path around corners.
    const distance = state.distance - state.chaserDistance;
    const pos = getWorldPositionAt(distance);
    const heading = getWorldHeadingAt(distance);
    const offset = chaserOffset(distance);
    chaserRoot.position.set(pos.x + Math.cos(heading)*offset, pos.y,
                            pos.z - Math.sin(heading)*offset);
    chaserRoot.rotation.y = heading;
    chaserRoot.scaling.setAll(.8);
    chaserRoot.setEnabled(state.distance > 0 && state.chaserDistance < 7);
}

// === Chaser Catches Up (called when player stumbles) ===
export function chaserCatchUp() {
    state.chaserDistance = Math.max(2, state.chaserDistance - CHASER.STUMBLE_CATCH_UP);
    state.chaserCatchingUp = true;
    // FIX A17: guard against stale timers firing after a restart
    if (chaserCatchUpTimer) clearTimeout(chaserCatchUpTimer);
    chaserCatchUpTimer = setTimeout(() => {
        state.chaserCatchingUp = false;
        chaserCatchUpTimer = null;
    }, 2000);
}
let chaserCatchUpTimer = null;

// === Get Chaser Root ===
export function getChaserRoot() { return chaserRoot; }

// The model's jaw joints have only a few weighted vertices. A hinged
// lower muzzle and fangs keep the bite readable during the close-up.
function createMuzzle() {
    const root = new B.TransformNode('muzzle',scene);
    root.parent = chaserRoot;
    const chin = new B.TransformNode('lowerJaw',scene);
    chin.parent = root;
    const material = hex=>{
        const mat = new B.StandardMaterial('muzzle'+hex,scene);
        mat.diffuseColor = B.Color3.FromHexString(hex);
        mat.emissiveColor = mat.diffuseColor.scale(.23);
        mat.specularColor.setAll(.08);
        return mat;
    };
    const fur=material('#2e2a26'), dark=material('#180b16'), tongue=material('#a4354d'), ivory=material('#ffde9a');
    const oval = (parent,mat,y,z,w,h,d)=>{
        const m = B.MeshBuilder.CreateSphere('mouth',{segments:12,diameter:1},scene);
        m.parent=parent;
        m.position.set(0,y,z);
        m.scaling.set(w,h,d);
        m.material=mat;
        return m;
    };
    const throat=oval(root,dark,-.15,.43,.88,.85,.52);
    oval(chin,fur,-.05,.54,1.02,.4,1.12);
    oval(chin,tongue,.11,.71,.68,.12,.63);
    for(const side of [-1,1]) {
        for (let i=0;i<3;i++){
            const tooth=B.MeshBuilder.CreateCylinder('fang',{diameterTop:0,diameterBottom:.12,height:i===0?.24:.16,tessellation:9},scene);
            tooth.parent=chin;
            tooth.material=ivory;
            tooth.position.set(side*(.29+i*.06),.16,.92-i*.17);
        }
    }
    return {root,chin,throat};
}
let muzzle;

// Play out the catch in track-local coordinates, including on ramps and bends.
let capture;
const ease = x => {
    const t = Math.max(0,Math.min(1,x));
    return t*t*(3-2*t);
};

export function beginCatch() {
    const piece = state.trackPieces.find(p=>state.distance>=p._pieceZ && state.distance<p._pieceZ+p._pieceLength);
    piece?.getChildTransformNodes().find(n=>n.name==='barrier')?.setEnabled(false);
    muzzle ??= createMuzzle();
    muzzle.root.setEnabled(true);
    const runner = getPlayerRoot();
    const camera = scene.activeCamera;
    const nodes = chaserRoot.getChildTransformNodes();
    const head = nodes.find(n=>n.name==='Bone_Head');
    const jaw = nodes.find(n=>n.name==='skin_Jaw01');
    const heading = getWorldHeadingAt(state.distance);
    const origin = getWorldPositionAt(state.distance-2.3);
    const forward = new B.Vector3(Math.sin(heading),0,Math.cos(heading));
    const right = new B.Vector3(forward.z,0,-forward.x);
    const at = (x,y,z)=>origin.add(right.scale(x)).add(forward.scale(z)).addInPlaceFromFloats(0,y,0);
    capture = {
        t:0, bites:0, runner, head, jaw, at, heading, forward,
        start:chaserRoot.position.clone(), playerStart:runner.position.clone(),
        fov:camera.fov, cameraStart:camera.position.clone(), cameraTarget:camera.getTarget().clone(),
        headScale:head?.scaling.clone(), jawRest:jaw?.rotationQuaternion.clone()
    };
    chaserRoot.setEnabled(true);
    playAnimation('RunStumble01');
}

export function updateCatch(dt) {
    const shot = capture;
    shot.t += dt;
    const {t,runner,head,jaw,at,heading} = shot;
    const camera = scene.activeCamera;
    const approach = ease(t/.92);
    const open = ease((t-.42)/.48);
    const swallow = ease((t-.94)/.54);
    const chewTime = Math.max(0,t-1.55);
    const chew = Math.sin(Math.min(4,chewTime/.42)*Math.PI)**2;
    const gape = open*(1-ease((t-1.39)/.16)) + chew*.68;
    if (!shot.pose && t>=.42) {
        for(const anim of Object.values(chaserAnimations)) anim.stop();
        const taunt = chaserAnimations.Taunt01;
        if (taunt) {
            taunt.start(false);
            taunt.goToFrame(96);
            taunt.stop();
        }
        shot.pose = true;
    }
    state.chaserDistance = B.Vector3.Distance(shot.start,shot.playerStart)*(1-approach);
    chaserRoot.position.copyFrom(B.Vector3.Lerp(shot.start,at(0,.15*chew,-2.75),approach));
    chaserRoot.rotation.y = heading + .11*chew;
    chaserRoot.scaling.setAll(.8+.38*approach);
    if (head) head.scaling.setAll(1+open*1.45+gape*.62);
    if (jaw) jaw.rotationQuaternion.copyFrom(shot.jawRest.multiply(B.Quaternion.RotationAxis(B.Axis.Z,-gape)));
    muzzle.root.position.set(-.06,1.51-.11*gape,.59);
    muzzle.root.scaling.setAll(Math.max(.001,open*.93));
    muzzle.chin.rotation.x = -.04+gape*.95;
    muzzle.throat.scaling.y = .28+.79*gape;
    muzzle.throat.position.y = -.12-.22*gape;
    runner.position.copyFrom(B.Vector3.Lerp(shot.playerStart,at(0,0,-.25),ease(t/.77)));
    runner.position.addInPlaceFromFloats(0,1.18*swallow,0);
    runner.position.subtractInPlace(shot.forward.scale(swallow*1.39));
    runner.rotation.set(-.6*swallow,heading,0);
    runner.scaling.setAll(1-.94*swallow);
    runner.setEnabled(t<1.47);
    if (shot.bites<5 && t>=1.49+shot.bites*.42) {
        shot.bites++;
        if (state.soundEnabled) playChomp();
    }
    // Swing past the runner and frame the closing jaws from the front.
    const focus = ease(t/.84);
    const pull = ease((t-1.45)/1.65);
    camera.fov = .8 + .26*focus*Math.max(0,Math.min(1,(1-camera.getEngine().getAspectRatio(camera))*2));
    const angle = 2.95-focus*2.42-pull*.19;
    const distance = 4.6-.85*pull;
    const eye = at(Math.min(2.72,distance*Math.sin(angle)),2.64,-1.35+distance*Math.cos(angle));
    camera.position.copyFrom(B.Vector3.Lerp(shot.cameraStart,eye,ease(t/.36)));
    camera.setTarget(B.Vector3.Lerp(shot.cameraTarget,at(0,1.56,-1.4),ease(t/.37)));
    return t>=3.48;
}

export function resetCatch() {
    if (!capture) return;
    const {runner,head,headScale,jaw,jawRest} = capture;
    muzzle.root.setEnabled(false);
    runner.setEnabled(true);
    runner.scaling.setAll(1);
    runner.rotation.setAll(0);
    if(head) head.scaling.copyFrom(headScale);
    if(jaw) jaw.rotationQuaternion.copyFrom(jawRest);
    startChaserAnimation('Run',true);
    updateChaserPosition();
    scene.activeCamera.fov = capture.fov;
    scene.activeCamera.position.copyFrom(capture.cameraStart);
    scene.activeCamera.setTarget(capture.cameraTarget);
    capture = null;
}
