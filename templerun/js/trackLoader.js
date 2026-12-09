// Temple Run - Track Piece Loader
// Loads base_pack.glb containing all track piece meshes

const B = window.BABYLON;
import { TRACK_PIECE_DATA } from './trackData.js';

let trackPieceTemplates = {};
let trackPieceRoot = null;
let sceneRef = null;

// FIX(T-44): per-type walkable-floor height of the authored GLB geometry, measured at load time.
// Each piece type's authored geometry sits at a different local offset along the axis that becomes
// world Y after the node rotationQuaternion (R_x(±90°)); uncorrected the floor lands ~8-10 units
// below the path anchor and the player floats above the road (the residual road discontinuity).
const floorTopByType = {};
const lateralCenterByType = {};
const zMaxByType = {};

// FIX(T-44): per-type orientation correction quaternion Q. The authored GLB node rotations are
// inconsistent across types (probe-t44-shape.mjs: some node types carry a ±90° X rotation so their
// ribbon lies horizontal along Z, others are identity so the ribbon stands VERTICAL with its length
// axis along world Y). A vertical ribbon can never sit under the path-data centerline, which is the
// geometric root cause of the discontinuous road. Q is calibrated at load time per type (bbox score
// over a candidate set) and folded into the instance rotation as _srcQuat = Q * qSrc, so the walkable
// ribbon always ends up horizontal (length along the path direction) before track.js applies R_y(theta).
const orientFixByType = {};

function buildOrientCandidates() {
    const Q = B.Quaternion;
    const id = Q.Identity();
    const rx90 = Q.RotationAxis(new B.Vector3(1, 0, 0), Math.PI / 2);
    const rxm90 = Q.RotationAxis(new B.Vector3(1, 0, 0), -Math.PI / 2);
    const rz90 = Q.RotationAxis(new B.Vector3(0, 0, 1), Math.PI / 2);
    const rzm90 = Q.RotationAxis(new B.Vector3(0, 0, 1), -Math.PI / 2);
    const ry180 = Q.RotationAxis(new B.Vector3(0, 1, 0), Math.PI);
    const ry90 = Q.RotationAxis(new B.Vector3(0, 1, 0), Math.PI / 2);
    const rym90 = Q.RotationAxis(new B.Vector3(0, 1, 0), -Math.PI / 2);
    const out = [];
    for (const a of [id, rx90, rxm90, rz90, rzm90]) {
        for (const b of [id, ry180]) out.push(a.multiply(b));
    }
    out.push(ry90, rym90);
    return out;
}
const ORIENT_CANDIDATES = buildOrientCandidates();

/**
 * FIX(T-44): rotate a vector by a quaternion (v' = v + 2w(qv×v) + 2(qv×(qv×v))), dependency-free.
 */
function rotByQuat(v, q) {
    if (!q) return v;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const tx = qy * v.z - qz * v.y;
    const ty = qz * v.x - qx * v.z;
    const tz = qx * v.y - qy * v.x;
    v.x += 2 * qw * tx + 2 * (qy * tz - qz * ty);
    v.y += 2 * qw * ty + 2 * (qz * tx - qx * tz);
    v.z += 2 * qw * tz + 2 * (qx * ty - qy * tx);
    return v;
}

/**
 * FIX(T-44): score a candidate orientation correction Q for one piece type: transform sampled
 * authored vertices by the runtime transform (scaling (-1,1,-1), then node rotationQuaternion,
 * then Q) and require the footprint's longest axis to be Z (the path direction) with a walkable
 * lateral width. Returns the first passing Q, or null.
 */
function calibrateOrientation(baseName, meshes) {
    // FIX(T-44b): the original game applies NO orientation correction — _attachPiece (old/bundle.js:
    // 65957-65967) only sets rootMesh.position (seam pivot + epsilon) and rotateAround(f, Y, d); the
    // authored node rotation (qSrc) is kept as-is. The bbox-calibrated Q below was an extra transform
    // the original never has; for organic/turn/curve types it selected a 180° flip (rq w=0) that put the
    // walkable floor face-down, so downward continuity rays missed. Match the original: identity.
    const ID = B.Quaternion.Identity();
    if (true) return ID;
    const len = (TRACK_PIECE_DATA[baseName] && TRACK_PIECE_DATA[baseName].len) || 0;
    for (const Q of ORIENT_CANDIDATES) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const src of meshes) {
            const pos = src.getVerticesData(B.VertexBuffer.PositionKind);
            if (!pos || !pos.length) continue;
            const srcQ = src.rotationQuaternion
                ? src.rotationQuaternion
                : (src.rotation ? B.Quaternion.FromEulerAngles(src.rotation.x, src.rotation.y, src.rotation.z) : null);
            const step = Math.max(1, Math.floor(pos.length / 3 / 1500));
            for (let i = 0; i < pos.length; i += 3 * step) {
                // v·S then rotate by qSrc then rotate by Q (matches _srcQuat = Q * qSrc vertex order)
                const v = rotByQuat(new B.Vector3(-pos[i], pos[i + 1], -pos[i + 2]), srcQ);
                rotByQuat(v, Q);
                minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
                minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
                minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z);
            }
        }
        if (minX === Infinity) continue;
        const xspan = maxX - minX, yspan = maxY - minY, zspan = maxZ - minZ;
        const pass = zspan >= xspan && zspan >= yspan && xspan >= 2 && (len <= 0 || zspan >= 0.6 * len);
        if (pass) return Q;
    }
    return null;
}

// Track piece categories
export const TRACK_PIECES = {
    STRAIGHT: ['straight_a', 'straight_b', 'straight_c', 'straight_d', 'straight_e', 'straight_f', 'straight_organic_a', 'straight_organic_b', 'straight_organic_c'],
    CURVE: ['curve_a', 'curve_b', 'curve_c', 'curve_d', 'curve_water_a'],
    TURN: ['turn_left_a', 'turn_right_a'],
    JUMP: ['jump_over_a', 'jump_over_b', 'jump_over_b_saw', 'jump_or_slide_a'],
    SLIDE: ['slide_under_a'],
    BRIDGE: ['bridge_a', 'bridge_gap_a'],
    HILL: ['hill_a', 'hill_b'],
    GAP: ['gap_large_a', 'gap_small_a'],
    STAIRS: ['stairs_twist_a', 'stairs_up_start_a', 'stairs_up_middle_a', 'stairs_up_middle_b', 'stairs_up_end_a'],
    LEDGE_START: ['ledge_start_left_a', 'ledge_start_right_a'],
    LEDGE_MIDDLE: ['ledge_left_a', 'ledge_left_b', 'ledge_right_a', 'ledge_right_b'],
    LEDGE_END: ['ledge_end_left_a', 'ledge_end_right_a'],
    ZIPLINE: ['zipline_a', 'zipline_b', 'zipline_start', 'zipline_end', 'zipline_line'],
    JUNCTION: ['junction_a', 'junction_b'],
    SPECIAL: ['temple_opening_a', 'floating_island_a', 'run_between_a', 'stumble_a', 'stumble_b'],
};

// All available piece names
export const ALL_PIECE_NAMES = Object.values(TRACK_PIECES).flat();

/**
 * Load base_pack.glb and extract all track piece meshes
 */
export async function loadTrackPieces(scene) {
    sceneRef = scene;

    try {
        console.log('Loading base_pack.glb...');
        const result = await B.SceneLoader.ImportMeshAsync(
            null,
            'assets/tracks/Machu/Base/',
            'base_pack.glb',
            scene
        );

        console.log('Loaded', result.meshes.length, 'meshes from base_pack.glb');

        // Load textures for materials
        console.log('Loading track textures...');
        const masterTexture = new B.Texture('assets/textures/machu_master_a.jpg', scene);

        // Apply texture to all relevant materials (GLB uses PBRMaterial)
        for (const mat of scene.materials) {
            if (mat.name === 'machu_master_opaque' ||
                mat.name === 'lambert1' ||
                mat.name === 'lambert2') {

                const matType = mat.getClassName ? mat.getClassName() : mat.constructor.name;
                console.log('Applying texture to:', mat.name, 'type:', matType);

                // PBRMaterial (from GLB) needs different properties
                if (mat.albedoTexture !== undefined) {
                    // PBRMaterial
                    mat.albedoTexture = masterTexture;
                    mat.metallic = 0.1;
                    mat.roughness = 0.8;
                    console.log('  Applied as PBR albedoTexture');
                } else if (mat.diffuseTexture !== undefined) {
                    // StandardMaterial
                    mat.diffuseTexture = masterTexture;
                    console.log('  Applied as Standard diffuseTexture');
                } else {
                    console.log('  WARNING: No texture property found on material');
                }
            }
        }

        // Log material info
        const materials = scene.materials;
        console.log('Materials loaded:', materials.length);
        for (const mat of materials) {
            if (mat.name.includes('machu') || mat.name.includes('lambert')) {
                console.log('  Material:', mat.name,
                    'diffuse:', mat.diffuseColor?.toString(),
                    'texture:', mat.diffuseTexture?.name);
            }
        }

        // Create a container for all track pieces
        trackPieceRoot = new B.TransformNode('trackPieceRoot', scene);

        // Group meshes by their base name (remove .001, .002 suffixes)
        const meshGroups = {};

        for (const mesh of result.meshes) {
            // Get base name by removing numeric suffix
            const baseName = mesh.name.replace(/\.\d+$/, '');

            if (!meshGroups[baseName]) {
                meshGroups[baseName] = [];
            }
            meshGroups[baseName].push(mesh);

            // FIX(D-42): Babylon.js renders InstancedMesh through the source mesh's draw call;
            // setEnabled(false) on the source hid ALL instances (track/road invisible). Keep the
            // source mesh enabled so instances render. It sits at the GLB origin, overlapping the
            // first track piece, so it is not a visible artifact.
            mesh.isPickable = false;

            // FIX(T-44): original game mirrors every road mesh with axisScaling=(-1,1,-1)
            // (old/bundle.js:64204/64212/66230/66268/66334) so GLB geometry aligns with the
            // path-data coordinate system (paths run -Z, authored geometry runs +Z). Mirror the
            // source mesh too so the D-42 origin-overlap artifact stays hidden behind the first
            // piece instead of poking out backwards (+Z) from the track start.
            mesh.scaling.set(-1, 1, -1);
        }

        console.log('Found', Object.keys(meshGroups).length, 'unique mesh groups');

        // Create template entries for each track piece type
        for (const [baseName, meshes] of Object.entries(meshGroups)) {
            if (ALL_PIECE_NAMES.includes(baseName)) {
                trackPieceTemplates[baseName] = {
                    meshes: meshes,
                    boundingInfo: calculateCombinedBounding(meshes),
                    hasCollider: meshes.some(m => m.name.includes('Collider')),
                };
                // console.log('  Template created:', baseName, '(', meshes.length, 'meshes)');
            }
        }

        // FIX(T-44): per-type orientation correction (see calibrateOrientation): lay every type's
        // walkable ribbon horizontal (length along the path direction) before the floor/lateral
        // calibration below measures it, so both calibrations see the corrected orientation.
        for (const baseName of Object.keys(meshGroups)) {
            if (!ALL_PIECE_NAMES.includes(baseName)) continue;
            const fix = calibrateOrientation(baseName, meshGroups[baseName]);
            orientFixByType[baseName] = fix;
            if (fix) console.log('T-44 orientation fix calibrated for', baseName);
        }

        // FIX(T-44): per-type vertical calibration. Measure the walkable floor top of each piece type
        // once, with a temporary instance carrying the same transform the game places instances with
        // (scaling (-1,1,-1) + the node rotationQuaternion), then cancel the authored local Y offset at
        // placement time (track.js) so every piece's floor sits exactly at the path anchor height.
        for (const baseName of Object.keys(meshGroups)) {
            if (!ALL_PIECE_NAMES.includes(baseName)) continue;
            const allHits = [];
            const allXs = [];
            const allZ = [];
            const measure = (src, mi, collect) => {
                const tmp = src.createInstance('calib_' + baseName + '_' + mi);
                tmp.scaling.set(-1, 1, -1);
                const srcQ = src.rotationQuaternion
                    ? src.rotationQuaternion.clone()
                    : (src.rotation ? B.Quaternion.FromEulerAngles(src.rotation.x, src.rotation.y, src.rotation.z) : null);
                const fix = orientFixByType[baseName];
                tmp.rotationQuaternion = fix && srcQ ? fix.multiply(srcQ) : srcQ;
                tmp.position.set(0, 0, 0);
                tmp.computeWorldMatrix(true);
                collect(tmp);
                tmp.dispose();
            };
            // Pass 1: floor top Y (median of downward rays over the piece footprint) + authored Z span.
            meshGroups[baseName].forEach((src, mi) => measure(src, mi, (tmp) => {
                for (const x of [-1.2, 0, 1.2]) {
                    for (const z of [-2, 0, 2]) {
                        const ray = new B.Ray(new B.Vector3(x, 50, z), new B.Vector3(0, -1, 0));
                        const hit = scene.pickWithRay(ray, m => m.name === 'calib_' + baseName + '_' + mi);
                        if (hit && hit.hit) allHits.push(hit.pickedPoint.y);
                    }
                }
                const bi = tmp.getBoundingInfo().boundingBox;
                allZ.push([bi.minimumWorld.z, bi.maximumWorld.z]);
            }));
            allHits.sort((a, b) => a - b);
            floorTopByType[baseName] = allHits.length ? allHits[Math.floor(allHits.length / 2)] : 0;
            allZ.sort((a, b) => a[0] - b[0]);
            zMaxByType[baseName] = allZ.length ? allZ[allZ.length - 1][1] : 0;
            // Pass 2: lateral center of the walkable floor at the path-start end (z = zMax): the authored
            // geometry's floor is not centered on local X=0 for every type, so the ribbon sits beside the
            // path-data centerline the player runs on. Measure the floor's X extent there and cancel it.
            meshGroups[baseName].forEach((src, mi) => measure(src, mi, (tmp) => {
                for (let x = -8; x <= 8; x += 0.5) {
                    const ray = new B.Ray(new B.Vector3(x, 50, zMaxByType[baseName] - 0.5), new B.Vector3(0, -1, 0));
                    const hit = scene.pickWithRay(ray, m => m.name === 'calib_' + baseName + '_' + mi);
                    if (hit && hit.hit && Math.abs(hit.pickedPoint.y - floorTopByType[baseName]) < 0.6) allXs.push(x);
                }
            }));
            allXs.sort((a, b) => a - b);
            lateralCenterByType[baseName] = allXs.length ? (allXs[0] + allXs[allXs.length - 1]) / 2 : 0;
        }

        console.log('Track pieces loaded:', Object.keys(trackPieceTemplates).length);
        return trackPieceTemplates;

    } catch (e) {
        console.error('Failed to load base_pack.glb:', e.message);
        return null;
    }
}

/**
 * Calculate combined bounding box for a group of meshes
 */
function calculateCombinedBounding(meshes) {
    let min = new B.Vector3(Infinity, Infinity, Infinity);
    let max = new B.Vector3(-Infinity, -Infinity, -Infinity);

    for (const mesh of meshes) {
        if (mesh.getBoundingInfo) {
            const bi = mesh.getBoundingInfo();
            const minWorld = bi.boundingBox.minimumWorld;
            const maxWorld = bi.boundingBox.maximumWorld;

            min = B.Vector3.Minimize(min, minWorld);
            max = B.Vector3.Maximize(max, maxWorld);
        }
    }

    return { minimum: min, maximum: max };
}

/**
 * Create an instance of a track piece.
 * Babylon.js instances don't support parenting — they're always top-level meshes with independent transforms.
 * Returns { root: TransformNode, instances: Mesh[] } so caller can position each instance directly.
 */
export function createTrackPieceInstance(pieceName, scene) {
    const template = trackPieceTemplates[pieceName];
    if (!template) {
        console.warn('Track piece not found:', pieceName);
        return null;
    }

    const root = new B.TransformNode('piece_' + pieceName, scene);
    root._trackPieceType = pieceName;

    // Create instances of all meshes in this piece.
    // Babylon.js instances don't support parenting — they're always top-level meshes with independent transforms.
    // So we DON'T use a TransformNode container; instead, each instance is positioned directly at world origin (0,0,0)
    // and will be moved to the correct world position in generateNextPiece().
    const instances = [];
    for (const mesh of template.meshes) {
        const instance = mesh.createInstance(mesh.name + '_inst');
        instance.isPickable = false;

        // FIX(T-44): apply the original axisScaling=(-1,1,-1) X/Z mirror (old/bundle.js:64204/
        // 64212/66230/66268/66334). Babylon InstancedMesh carries its OWN transform and does not
        // inherit the source mesh's, so the mirror must be set per instance. Without it the road
        // geometry extends backwards (+Z) from the path anchor while the path data runs -Z, which
        // is the geometric root cause of the discontinuous road (docs/temple-run-defects.md §8).
        instance.scaling.set(-1, 1, -1);

        // FIX(T-44): Babylon InstancedMesh does NOT inherit the source mesh node transform.
        // Every base_pack.glb road node carries its own authored rotation (some ±90° about X, some
        // identity — inconsistent across types); the original game keeps that node rotation (it only
        // overrides position/scaling, old/bundle.js:65957-65967). Capture it per instance and fold in
        // the load-time orientation correction Q (orientFixByType) so track.js composes
        // R_world = R_y(theta) * (Q * qSrc) and every ribbon lies horizontal under the path.
        // NOTE: the raw qSrc (not conjugated) is the empirically correct order — conjugating by
        // S=R_y(180°) was tested and made per-type miss rates worse (straight_d 30%->93%).
        const srcQ = mesh.rotationQuaternion
            ? mesh.rotationQuaternion.clone()
            : (mesh.rotation
                ? B.Quaternion.FromEulerAngles(mesh.rotation.x, mesh.rotation.y, mesh.rotation.z)
                : null);
        const fix = orientFixByType[pieceName];
        instance._srcQuat = fix && srcQ ? fix.multiply(srcQ) : srcQ;

        // Instances don't inherit parent transforms — set their world position directly
        // to match the piece node's origin (0, 0, 0 relative to scene).
        instances.push(instance);
    }

    root._instances = instances;
    root._boundingInfo = template.boundingInfo;

    return { root: root, instances: instances };
}

/**
 * Get list of available piece names
 */
export function getAvailablePieces() {
    return Object.keys(trackPieceTemplates);
}

/**
 * Get pieces by category
 */
export function getPiecesByCategory(category) {
    return TRACK_PIECES[category] || [];
}

/**
 * Get random piece from category
 */
export function getRandomPiece(category) {
    const pieces = TRACK_PIECES[category];
    if (!pieces || pieces.length === 0) return null;
    return pieces[Math.floor(Math.random() * pieces.length)];
}

/**
 * Check if piece is available
 */
export function hasPiece(pieceName) {
    return pieceName in trackPieceTemplates;
}

/**
 * Get piece bounding info
 */
export function getPieceBounds(pieceName) {
    const template = trackPieceTemplates[pieceName];
    return template ? template.boundingInfo : null;
}

/**
 * FIX(T-44): per-type orientation correction quaternion Q (see calibrateOrientation), or null.
 */
export function getOrientationFix(type) {
    return orientFixByType[type] || null;
}

/**
 * FIX(T-44): world-Y of the walkable floor top for a piece type, measured at load time with the
 * placement transform (scaling (-1,1,-1) + node rotationQuaternion) at position.y=0. track.js adds
 * -getFloorTopOffset(type) to instance position.y so every piece's floor lands at the path anchor.
 */
export function getFloorTopOffset(type) {
    return floorTopByType[type] || 0;
}

/**
 * FIX(T-44): lateral (local X) center of the authored walkable floor for a piece type, measured at
 * load time with the placement transform at origin. track.js shifts each instance by -center along the
 * instance's lateral axis so the ribbon sits on the path-data centerline the player runs on.
 */
export function getLateralCenter(type) {
    return lateralCenterByType[type] || 0;
}

/**
 * FIX(T-44): per-type local-frame placement offset that maps the authored GLB geometry onto the
 * path-data frame: y cancels the authored floor height, x cancels the authored lateral center at the
 * path-start end, z cancels the authored Z span (every type's authored geometry sits at +Z of the
 * node origin while the path runs -Z). track.js applies it as world = pivot + R_y(theta)*offset.
 */
export function getPlacementOffset(type) {
    return {
        y: -floorTopByType[type] || 0,
        x: -(lateralCenterByType[type] || 0),
        z: -(zMaxByType[type] || 0),
    };
}
