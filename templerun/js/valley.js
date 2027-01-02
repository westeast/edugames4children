const B = window.BABYLON;
const tau = Math.PI*2;
const random = (min,max)=>min+Math.random()*(max-min);

// Bake the sun-facing and shaded facets into one draw call per section.
class Landscape {
    constructor() {
        this.positions = [];
        this.colors = [];
        this.indices = [];
    }
    strip(a,b,color) {
        for (let i=1;i<a.length;i++) {
            const offset = this.positions.length/3;
            const light = color ? random(.84,1.1) : 1;
            for (const p of [a[i-1],a[i],b[i-1],b[i]]) {
                this.positions.push(p[0],p[1],p[2]);
                const c = p[3] || color;
                this.colors.push(c[0]*light,c[1]*light,c[2]*light,1);
            }
            this.indices.push(offset,offset+1,offset+2,offset+2,offset+1,offset+3);
        }
    }
    finish(name,material,parent=null) {
        const mesh = new B.Mesh(name,material.getScene());
        const data = new B.VertexData();
        data.positions = this.positions;
        data.indices = this.indices;
        if (material.diffuseTexture) {
            data.uvs = [];
            for(let i=0;i<this.positions.length;i+=3) {
                const x=this.positions[i], y=this.positions[i+1], z=this.positions[i+2];
                data.uvs.push((x+z*.74)/6,(y+.29*z)/4);
            }
        }
        data.colors = this.colors;
        data.applyToMesh(mesh);
        mesh.material = material;
        mesh.parent = parent;
        mesh.isPickable = false;
        return mesh;
    }
}

function stoneMaterial(scene,name) {
    const m = new B.StandardMaterial(name,scene);
    m.backFaceCulling = false;
    m.disableLighting = true;
    m.emissiveColor = B.Color3.White();
    return m;
}

// Layer coarse mineral patches and fine grain into one repeating texture.
function rockGrain(scene) {
    const tex = new B.DynamicTexture('mineralGrain',512,scene,true);
    const ctx = tex.getContext();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0,0,512,512);
    const tile = document.createElement('canvas');
    for (const size of [8,32,128,512]) {
        tile.width = tile.height = size;
        const source = tile.getContext('2d');
        const pixels = source.createImageData(size,size);
        for(let i=0;i<pixels.data.length;i+=4) {
            const v = Math.random()*255;
            pixels.data.set([v,v,v,255],i);
        }
        source.putImageData(pixels,0,0);
        ctx.globalAlpha = size===32 ? .26 : .14;
        ctx.drawImage(tile,0,0,512,512);
    }
    tex.wrapU = tex.wrapV = B.Texture.WRAP_ADDRESSMODE;
    tex.update();
    return tex;
}

let terrain;
export function initValley(scene) {
    terrain = stoneMaterial(scene,'valley');
    terrain.diffuseTexture = rockGrain(scene);

    const distant = stoneMaterial(scene,'horizon');
    distant.fogEnabled = false;
    const sky = new Landscape();
    const horizon = [], zenith = [];
    for (let i=0;i<=64;i++) {
        const angle = tau*i/64;
        const x = 210*Math.sin(angle), z = 210*Math.cos(angle);
        horizon.push([x,-10,z,[.89,.93,.81]]);
        zenith.push([x,62,z,[.33,.68,.86]]);
    }
    sky.strip(horizon,zenith);
    // Wrap successive ridgelines all the way around the turns.
    for (let layer=0;layer<3;layer++) {
        const radius = 170-layer*38;
        const base = [], ridge = [], foot = [];
        for (let i=0;i<400;i++) {
            const a = tau*i/400;
            const x = radius*Math.sin(a), z = radius*Math.cos(a);
            const wave = Math.sin(7*a+layer*3)+.5*Math.sin(19*a+layer)+.2*Math.cos(47*a);
            const h = radius*(.119-layer*.078+.07*wave+random(-.009,.009));
            const tint = [.54-layer*.17,.72-layer*.135,.76-layer*.15];
            const shade = .86+.09*Math.cos(19*a+layer)+.06*Math.cos(47*a);
            ridge.push([x,h,z,tint]);
            const drift = .06*Math.sin(12*a)+.04;
            base.push([x*.89+drift*z,h*.65-6,z*.89-drift*x,tint.map(c=>c*shade)]);
            foot.push([x*.68,-32,z*.68,[.56,.75,.72]]);
        }
        for (const row of [base,ridge,foot]) row.push(row[0]);
        sky.strip(ridge,base);
        sky.strip(base,foot);
    }
    const liquid = createLake(scene);
    const panorama = sky.finish('mountainRanges',distant);
    scene.onBeforeRenderObservable.add(()=>{
        panorama.position.x = scene.activeCamera.position.x;
        panorama.position.z = scene.activeCamera.position.z;
        liquid.position.x = panorama.position.x;
        liquid.position.z = panorama.position.z;
        liquid.material.setFloat('time',performance.now()*.001);
    });
}

function ring(x,y,z,r,n,depth=1) {
    const points = [];
    for(let i=0;i<n;i++) {
        const a = i*tau/n;
        const d = r*random(.85,1.12);
        points.push([x+Math.cos(a)*d,y,z+Math.sin(a)*d*depth]);
    }
    points.push(points[0]);
    return points;
}

function pine(mesh,x,y,z,h) {
    mesh.strip(ring(x,y-1,z,.14,5),ring(x,y+h*.55,z,.09,5),[.26,.17,.1]);
    for(let i=0;i<3;i++) {
        const base = y+h*(.15+i*.21);
        mesh.strip(ring(x,base,z,h*(.24-.045*i),8),ring(x,base+h*.45,z,0,8),
            [.055+i*.048,.23+i*.08,.18+i*.03]);
    }
}

function hillside(mesh,side,z) {
    const x = side*random(9,12);
    const h = random(-2,6);
    let last = ring(x,-19,z,5.5,13,1.45);
    for (let i=0;i<6;i++) {
        const next = ring(x,h-12+i*2.4,z,5-i*.36,13,1.45);
        mesh.strip(last,next,i<5 ? [.24,.32,.32] : [.24,.4,.24]);
        last = next;
    }
    mesh.strip(last,ring(x,h+.65,z,0,13),[.36,.53,.24]);
    for(let i=0;i<8;i++) pine(mesh,x+random(-2,2),h+.2,z+random(-3,3),random(2,6));
}

// The inner arch, outer mountain and both portals share their edge vertices.
function tunnel(mesh,deck,box) {
    let previous,back;
    for(let j=0;j<=12;j++) {
        const z = 1+j*22/12;
        const inner=[],outer=[];
        for(let i=0;i<=20;i++) {
            const a = Math.PI*i/20;
            const r = random(.94,1.21);
            const y = i===0 || i===20 ? -5 : Math.sin(a)*8*r;
            const glow = Math.max(0,1-Math.abs(j%4-2)*.6)*Math.max(0,1-Math.abs(y-2)/4);
            const shade = random(.085,.235)+.13*Math.pow(Math.abs(j-6)/6,3);
            inner.push([Math.cos(a)*4.7*r,y,z+random(-.7,.7),[shade+.45*glow,shade+.19*glow,shade+.045*glow]]);
            const high = Math.sin(a)*random(12,17)+Math.sin(j*Math.PI/12)*5;
            outer.push([Math.cos(a)*random(11,14),y<0?-16:high,z,
                high>12 ? [.21,.37,.2] : [.32,.37,.33]]);
        }
        if(previous) {
            mesh.strip(previous,inner);
            mesh.strip(back,outer);
        }
        if(j===0 || j===12) mesh.strip(inner,outer);
        previous=inner;
        back=outer;
    }
    for(const side of [-1,1]) {
        box(deck,'rock',side*3.85,-1.1,12,3.6,2,22);
        for(let i=0;i<24;i++) {
            const x = side*random(3.9,4.65), z = random(1,23);
            const base = ring(x,-.25,z,random(.6,1.4),7);
            const top = ring(x,random(.25,1.8),z,random(.24,.56),7);
            mesh.strip(base,top,[.24,.26,.22]);
            mesh.strip(top,ring(x,top[0][1]+.23,z,0,7),[.31,.32,.26]);
        }
        for(const z of [4.67,12,19.33]) {
            const x = side*3.28;
            box(deck,'dark',x,.82,z,.32,2.3,.32);
            box(deck,'lantern',x,2.24,z,.48,.72,.48);
            for(const y of [1.86,2.62]) box(deck,'timber',x,y,z,.64,.12,.64);
        }
    }
}

export function addValleySection(root,deck,box) {
    const mesh = new Landscape();
    if(root.cave) {
        tunnel(mesh,deck,box);
        mesh.finish('cavern',terrain,deck);
    } else {
        for(const side of [-1,1]) {
            hillside(mesh,side,random(5,19));
        }
        mesh.finish('forestedCliffs',terrain,root);
    }
}

export const liquidHeight = -11;

// Same basin boundaries as the shader, including when a turn changes the axes.
export function isLava(x,z) {
    return Math.sin((Math.abs(x)+z+2*Math.sin(x*.42)+2*Math.sin(z*.53)-96)*Math.PI/24)>0;
}

function createLake(scene) {
    const mesh = B.MeshBuilder.CreateGround('valleyLake',{width:300,height:300},scene);
    mesh.isPickable = false;
    mesh.position.y = liquidHeight;
    const material = new B.ShaderMaterial('rapids',scene,{
        vertexSource:`
            precision highp float;
            attribute vec3 position;
            uniform mat4 worldViewProjection, world;
            varying vec2 point;
            void main() {
                point = (world*vec4(position,1.)).xz;
                gl_Position = worldViewProjection*vec4(position,1.);
            }`,
        fragmentSource:`
            precision highp float;
            varying vec2 point;
            uniform float time;
            uniform sampler2D grain;
            void main() {
                vec2 uv = point*.055;
                float n = texture2D(grain, uv+time*vec2(.016,.009),1.4).x;
                float n2 = texture2D(grain, uv*vec2(.76,1.32)-time*vec2(.008,.018),1.4).x;
                float edge = sin((abs(point.x)+point.y+2.*sin(point.x*.42)+2.*sin(point.y*.53)-96.)*.130899694);
                vec3 color;
                if (edge>0.) {
                    float heat = clamp(1.-9.*abs(n+n2-1.53),0.,1.);
                    color = mix(vec3(.29,.014,.018),vec3(.94,.075,.01),heat);
                    color = mix(color,vec3(1.,.64,.035),smoothstep(.84,1.,heat));
                } else {
                    float wave = sin(point.y*7.+time*2.+point.x+23.*n+9.*n2);
                    color = mix(vec3(.01,.22,.32),vec3(.03,.63,.71),smoothstep(.56,.9,n));
                    color += vec3(.5,.54,.48)*smoothstep(.84,1.,wave)*smoothstep(.7,.8,n2);
                }
                float bank = smoothstep(.02,.15,abs(edge)+.20*(n-.75));
                color = mix(vec3(.16,.15,.15),color,bank);
                gl_FragColor = vec4(mix(color,vec3(.58,.78,.78),smoothstep(21.,92.,1./gl_FragCoord.w)),1.);
            }`
    },{attributes:['position'],uniforms:['worldViewProjection','world','time'],samplers:['grain']});
    material.setTexture('grain',terrain.diffuseTexture);
    mesh.material = material;
    return mesh;
}
