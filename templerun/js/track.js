import { initValley, addValleySection } from './valley.js';
import { state, SPEED } from './config.js';
import { removeCoinsBehind, checkCoinCollection } from './coins.js';
import { chargeFullMode, spawnPowerupForPiece, removePowerupsBehind, checkPowerupCollection } from './powerups.js';

const B = window.BABYLON;
const length = 24;
let scene, sources, hint;
const prompts = { jump:'↑  跳跃', slide:'↓  下滑', gap:'↑  跳过断桥', left:'←  左转', right:'右转  →' };

export function initTrack(world) {
    scene = world;
    hint = document.getElementById('guide');
    sources = {};
    // Share geometry and materials across all visible bridge sections.
    for (const [name, color] of Object.entries({
        lantern:'#ffb839', timber:'#91532e', cedar:'#bf7b41', rope:'#f3cc83', jade:'#23635a', dark:'#244444',
        trim:'#ffb938', red:'#af3924', leaf:'#277553', moss:'#56954c', rock:'#456e68'
    })) {
        const mesh = B.MeshBuilder.CreateBox(name, {}, scene);
        mesh.isVisible = false;
        mesh.material = new B.StandardMaterial(name, scene);
        mesh.material.diffuseColor = B.Color3.FromHexString(color);
        mesh.material.specularColor.set(0,0,0);
        if (name === 'trim') mesh.material.emissiveColor.set(.6,.25,.02);
        if (name === 'lantern') mesh.material.emissiveColor.set(1,.53,.12);
        sources[name] = mesh;
    }
    initValley(scene);
    initPaving();
    resetTrack();
}

function initPaving() {
    // Pixel bounds on the bundled 1024px Machu atlas, inset from adjacent sprites.
    const regions = {
        sandstone: [4, 19, 130, 101],
        slate: [5, 332, 129, 453],
        rubble: [202, 314, 262, 374],
        mosaic: [5, 722, 193, 797],
        spiral: [5, 523, 129, 645],
        curb: [7, 460, 127, 516],
        straw: [882, 783, 1000, 886],
    };
    const material = new B.StandardMaterial('paving', scene);
    material.diffuseTexture = new B.Texture('assets/textures/machu_master_a.jpg', scene);
    material.diffuseTexture.anisotropicFilteringLevel = 8;
    material.specularColor.set(0,0,0);
    for (const [name, [x,y,right,bottom]] of Object.entries(regions)) {
        const uv = new B.Vector4(x/1024, 1-bottom/1024, right/1024, 1-y/1024);
        const mesh = B.MeshBuilder.CreateBox(name, {faceUV:Array(6).fill(uv)}, scene);
        mesh.material = material;
        mesh.isVisible = false;
        sources[name] = mesh;
    }
}

function box(parent, color, x,y,z, w,h,d) {
    const block = sources[color].createInstance(color);
    block.parent = parent;
    block.position.set(x,y,z);
    block.scaling.set(w,h,d);
    block.isPickable = false;
    return block;
}

function section(parent, z, angle) {
    const node = new B.TransformNode('bridge', scene);
    node.parent = parent;
    node.position.z = z;
    node.rotation.y = angle;
    return node;
}

function timberBridge(root,start,end) {
    const count = Math.ceil((end-start)/.75);
    const depth = (end-start)/count;
    for (let i=0;i<count;i++) {
        box(root,i%3?'cedar':'timber',0,-.095,start+(i+.5)*depth,3.65,.19,depth-.035);
    }
    for (const x of [-1.75,1.75]) {
        box(root,'timber',x,-.28,(start+end)/2,.3,.35,end-start);
        const bays = Math.ceil((end-start)/4);
        const step = (end-start-.24)/bays;
        for (let i=0;i<=bays;i++) {
            const z = start+.12+i*step;
            box(root,'timber',x,.37,z,.22,1.2,.22);
            box(root,'rope',x,.82,z,.25,.14,.25);
            if (i===bays) break;
            for (const sign of [-1,1]) {
                const rail = box(root,'rope',x,.69,z+step*(.5+sign*.25),.075,.075,Math.hypot(step/2,.26));
                rail.rotation.x = -sign*Math.atan(.52/step);
            }
        }
    }
}

function buildSpan(root, start, end, openStart, openEnd) {
    if (root.style==='wood') return timberBridge(root,start,end);
    const size = end-start;
    if (root.style==='ruins') {
        for (const side of [-1,1]) {
            for (let z=start+2;z<end-1;z+=5) {
                const x = side*2.9;
                const h = 3+Math.random()*3;
                box(root,'sandstone',x,h/2,z,.85,h,.85);
                box(root,'mosaic',x,h-.35,z,1,.45,1);
                box(root,'moss',x,h,z,1.25,.28,1.25);
            }
        }
    }
    const center = (start+end)/2;
    box(root,'dark',0,-.56,center,4.5,.95,size);
    const piece = root.parent || root;
    const warm = root.style==='ruins' || !piece.index;
    const fan = !warm && piece.index % 4 === 2;
    const count = Math.max(1,Math.round(size/(warm ? 2.56 : 2)));
    const depth = size/count;
    for (let i=0; i<count; i++) {
        const z = start+(i+.5)*depth;
        if (fan) {
            box(root,'mosaic',0,-.06,z,depth-.018,.12,4).rotation.y = Math.PI/2;
        } else {
            const joint = warm ? 0 : Math.sin(i*4+piece.index)*.24;
            for (const side of [-1,1]) {
                const carved = openEnd && Math.abs(z-12)<depth/2;
                const type = warm ? 'sandstone' : carved ? 'spiral' :
                    (i+side+piece.index)%5===0 ? 'rubble' : 'slate';
                const slab = box(root,type,side+joint/2,-.06,z,2-side*joint-.012,.12,depth-.018);
                slab.rotation.y = ((i+(side>0?1:0)+piece.index)&1)*Math.PI;
            }
        }
    }
    for (const side of [-1,1]) {
        const a = start+(openStart?2.3:0), b = end-(openEnd?2.3:0);
        const blocks = Math.ceil((b-a)/1.6);
        for (let k=0;k<blocks;k++) {
            const step = (b-a)/blocks;
            const curb = box(root,'curb',side*2.1,.06,a+(k+.5)*step,step-.02,.32,.36);
            curb.rotation.y = Math.PI/2;
        }
        box(root,'straw',side*1.84,.012,(a+b)/2,.21,.024,b-a);
        for (let z=a+1.5; z<b-.4; z+=3.7) {
            const stone = box(root,'slate',side*1.73,.05,z,.22,.17,.27);
            stone.rotation.y = z;
            for (let j=-1;j<=1;j++) {
                const blade = box(root,'moss',side*1.83,.17,z+.24,.055,.46,.065);
                blade.rotation.z = j*.55;
                blade.rotation.x = j*.45;
            }
        }
        for(let z=a+1;z<b;z+=4) {
            box(root,'dark',side*2.1,.35,z,.48,.74,.52);
            box(root,'trim',side*2.1,.74,z,.5,.08,.55);
        }
    }
}

const ledgeStart = 12, ledgeEnd = 20;
const ledgeHint = side => side<0 ? '← 靠左跑' : '靠右跑 →';

export function ledgeLane(dist) {
    const piece = locate(dist);
    const local = dist-piece._pieceZ;
    return local>=ledgeStart-6 && local<ledgeEnd ? piece.ledge : 0;
}

export function chaserOffset(dist) {
    const piece = locate(dist);
    const local = dist-piece._pieceZ;
    if (!piece.ledge) return -.92;
    const t = Math.max(0, Math.min(1, (local-ledgeStart+5)/5, (length-local)/(length-ledgeEnd)));
    return -.92 + (piece.ledge+.92)*t*t*(3-2*t);
}

function buildLedge(deck,side) {
    buildSpan(deck,0,ledgeStart);
    buildSpan(deck,ledgeEnd,length);
    const mid = (ledgeStart+ledgeEnd)/2;
    box(deck,'dark',side,-.56,mid,2,.96,ledgeEnd-ledgeStart);
    for(let z=ledgeStart;z<ledgeEnd;z+=2) {
        box(deck,'slate',side,-.06,z+1,2,.12,1.98);
        box(deck,'curb',side*2,.08,z+1,.32,.32,1.98);
        box(deck,'trim',side*.08,.015,z+1,.12,.03,1.8);
    }
    for(const z of [6,9]) {
        for(const sign of [-1,1]) {
            box(deck,'trim',0,.04,z+sign*.32,1.1,.06,.18).rotation.y=side*sign*.72;
        }
    }
    box(deck,'red',-side,.02,ledgeStart-.14,2,.04,.28);
}

function choose(index, heading, turn) {
    if (!index) return '';
    if (turn) {
        // Always return to the forward axis after a lateral stretch.
        const dir = heading ? -Math.sign(heading) : Math.random()<.5 ? -1 : 1;
        return dir<0?'left':'right';
    }
    if (index<6) return ['','jump','slide','','gap','jump'][index];
    return ['jump','slide','gap',''][Math.floor(Math.random()*(index<12?4:3))];
}

function append() {
    const pieces = state.trackPieces;
    const prev = pieces[pieces.length-1];
    const index = prev ? prev.index+1 : 0;
    const angle = prev ? prev.rotation.y+prev.bend : 0;
    const root = new B.TransformNode('causeway',scene);
    root.index = index;
    root._pieceZ = index*length;
    root._pieceLength = length;
    root.rotation.y = root._trackAngle = angle;
    if(prev) root.position.copyFrom(point(prev,length));
    root.treasure = index === 0 || (index >= 6 && index%4 === 2);
    root.nextTurn = prev?.nextTurn ?? 3;
    const turn = index===root.nextTurn;
    if (turn) {
        root.nextTurn += 3+Math.floor(Math.random()*3);
        if (root.nextTurn%4===2) root.nextTurn++;
    }
    root.nextLedge = prev?.nextLedge ?? 5;
    root.ledge = 0;
    if(index>=root.nextLedge && !turn && !root.treasure) {
        root.ledge = Math.random()<.5 ? -1 : 1;
        root.nextLedge = index+4+Math.floor(Math.random()*3);
    }
    const kind = root.kind = root.ledge ? 'ledge' : root.treasure ? '' : choose(index,angle,turn);
    root.bend = kind==='left' ? -Math.PI/2 : kind==='right' ? Math.PI/2 : 0;
    root.slope = 0;
    root.style = 'stone';
    if (index>=2 && !root.bend && !root.treasure) {
        const styles = ['wood','ruins','stone'].filter(style=>style!==prev.style);
        root.style = index===2 ? 'wood' : index===4 ? 'ruins' : styles[Math.floor(Math.random()*styles.length)];
        if (index===2 || Math.random()<.55) {
            root.slope = root.position.y>2 ? -.1 : root.position.y<-2 ? .1 : Math.random()<.5 ? -.1 : .1;
        }
    }
    root.nextCave = prev?.nextCave ?? 1;
    if (root.ledge) root.style = 'stone';
    root.cave = !root.ledge && index>=root.nextCave && !root.bend && !root.treasure && kind!=='gap';
    if (root.cave) {
        root.nextCave = index+5+Math.floor(Math.random()*3);
        root.style = 'stone';
        root.slope = 0;
    }
    pieces.push(root);
    if (root.treasure) {
        for(const side of [-1,1]) {
            const x = side*2.55;
            box(root,'jade',x,1.7,6,1,5.8,1);
            for(const y of [.4,3.8,4.4]) box(root,'trim',x,y,6,1.2,.16,1.2);
            box(root,'dark',x,4.05,6,1.4,.35,1.4);
        }
        box(root,'dark',0,4.8,6,6.8,.65,1.4);
        box(root,'trim',0,5.15,6,7,.12,1.5);
        for(let j=0;j<3;j++) box(root,'jade',0,5.4+j*.4,6,5-j*1.5,.4,1.1);
        box(root,'trim',0,4.87,5.2,.74,.74,.2).rotation.z=Math.PI/4;
    }
    if(root.bend) {
        buildSpan(root,0,14.3,false,true);
        buildSpan(section(root,12,root.bend),2.3,12,false,false);
        box(root,'trim',0,.025,12,1,.05,1).rotation.y = Math.PI/4;
    } else {
        // Pitch the deck, keeping its horizontal projection exactly 24 m.
        const deck = section(root,0,0);
        deck.style = root.style;
        deck.rotation.x = -Math.atan(root.slope);
        deck.scaling.z = Math.hypot(1,root.slope);
        if(root.ledge) buildLedge(deck,root.ledge);
        else if(kind==='gap') {
            buildSpan(deck,0,10.8);
            buildSpan(deck,13.2,length);
            for(const z of [10.7,13.3]) box(deck,'trim',0,.02,z,4,.04,.2);
        } else buildSpan(deck,index?0:-10,length);
        if(kind==='jump'||kind==='slide') {
            const barrier = new B.TransformNode('barrier', scene);
            barrier.parent = deck;
            const y = kind==='jump'?.38:1.93;
            for(const side of [-1,1]) {
                box(barrier,'dark',side*2,1.4,12,.55,2.8,.8);
                box(barrier,'trim',side*2,2.85,12,.68,.18,.95);
            }
            box(barrier,'red',0,y,12,4,.72,.48);
            for(let i=-3;i<=3;i++) box(barrier,'trim',i*.53,y,11.74,.23,.72,.05).rotation.z=-.45;
        }
        addValleySection(root,deck,box);
    }
    state.distanceSinceLastPowerup += length;
    if(index && !root.bend && !root.ledge && state.gamePhase === "playing") spawnPowerupForPiece(root,scene);
}

function point(piece,local) {
    const a = piece.rotation.y;
    const b = a+piece.bend;
    const first = Math.min(local,12), last = local-first;
    return new B.Vector3(piece.position.x+Math.sin(a)*first+Math.sin(b)*last,piece.position.y+local*piece.slope,
        piece.position.z+Math.cos(a)*first+Math.cos(b)*last);
}

function locate(dist) {
    return state.trackPieces.find(p=>dist<p._pieceZ+length) || state.trackPieces.at(-1);
}

export function getWorldPositionAt(dist) {
    const p = locate(dist);
    return point(p,dist-p._pieceZ);
}

export function getWorldHeadingAt(dist) {
    const p = locate(dist);
    const t = Math.max(0,Math.min(1,(dist-p._pieceZ-10)/4));
    return p.rotation.y+p.bend*t*t*(3-2*t);
}

export function resetTrack() {
    for(const p of state.trackPieces) p.dispose();
    state.trackPieces = [];
    state.pendingTurn = null;
    state.distanceSinceLastPowerup = 0;
    removeCoinsBehind(Infinity);
    removePowerupsBehind(Infinity);
    hint.textContent = '';
    for(let i=0;i<6;i++) append();
}

export function updateTrack(dt) {
    const d = state.distance;
    if(d-state.trackPieces[0]._pieceZ>length+18) {
        state.trackPieces.shift().dispose();
        removeCoinsBehind(d);
        removePowerupsBehind(d);
        append();
    }
    const bounds = {x:state.playerX,y:state.playerY,z:d,radius:.4,height:state.isSliding?.6:1.8};
    const before = state.coins;
    checkCoinCollection(bounds,state,dt);
    chargeFullMode(state.coins-before);
    checkPowerupCollection(bounds,state);
    // Full mode doubles speed but protects against just one mistake.
    const autoPass = state.boostActive && !state.fullTimer;
    const p = state.trackPieces.find(piece=>piece.kind&&!piece.done);
    let message = d<3 ? '← → 换道　↑ 跳跃　↓ 下滑' : '';
    if(p) {
        const remaining = p._pieceZ+12-d;
        const seconds = remaining/(state.runSpeed*(state.fullTimer ? SPEED.STRONG_MULTIPLIER : 1));
        if (p.ledge && seconds<=1.65) {
            const advice = ledgeHint(p.ledge);
            message = advice;
            if (d>=p._pieceZ+ledgeEnd) {
                p.done = true;
                message = '';
            } else if (remaining<=0 && !state.isJumping && state.playerX*p.ledge<.5) {
                // A shield or boost must carry the runner onto solid ground.
                if (autoPass || state.shieldActive || state.invincibleTimer>0) {
                    state.playerX = state.currentLane = state.targetLane = p.ledge;
                }
                if (!autoPass && state.invincibleTimer<=0) {
                    hint.textContent = '';
                    return {type:'ledge',advice,side:p.ledge};
                }
            }
        } else if(seconds<=1.55) {
            if(p.bend && !p.armed) {
                p.armed = true;
                state.pendingTurn = {dir:Math.sign(p.bend)};
            }
            const passed = p.bend ? !state.pendingTurn : false;
            const now = p.bend || seconds <= (p.kind==='slide' ? SPEED.SLIDE_DURATION*.72 : .54);
            message = passed ? '' : (now?'':'前方  ')+prompts[p.kind];
            if(remaining<=0 || passed || autoPass) {
                p.done = true;
                state.pendingTurn = null;
                message = '';
                const safe = p.bend ? passed : p.kind==='slide' ? state.isSliding : state.isJumping;
                if(!safe&&!autoPass) {
                    hint.textContent = '';
                    return { type:p.kind, advice:prompts[p.kind] };
                }
            }
        }
    }
    if(hint.textContent!==message) hint.textContent=message;
    return null;
}
