import { chromium } from 'playwright';

const app = await chromium.launch();
const page = await app.newPage();

// Inject probe script before page loads
await page.addInitScript(`
  window._meshData = {};
  window._colliderData = {};

  async function probeMeshes() {
    const { SceneLoader, Mesh } = await import('/cdn/5.44/@babylonjs/core');
    const engine = new BABYLON.Engine(canvas);
    const scene = new BABYLON.Scene(engine);
    const result = await SceneLoader.ImportMeshAsync('', 'assets/tracks/Machu/Base/base_pack.glb', scene);

    const keys = ['straight_a','turn_left_a','turn_right_a','curve_a','jump_over_a','slide_under_a'];
    const colliderKeys = keys.map(k => 'Collider_' + k);

    for (const mesh of result.meshes) {
      const baseName = mesh.name.replace(/\\.\\d+$/, '');
      if (!keys.includes(baseName)) continue;
      const bi = mesh.getBoundingInfo(true);
      window._meshData[baseName] = {
        position: [mesh.position.x.toFixed(3), mesh.position.y.toFixed(3), mesh.position.z.toFixed(3)],
        rotation: [mesh.rotation.x.toFixed(4), mesh.rotation.y.toFixed(4), mesh.rotation.z.toFixed(4)],
        scaling: [mesh.scaling.x.toFixed(3), mesh.scaling.y.toFixed(3), mesh.scaling.z.toFixed(3)],
        bboxMin: bi.boundingVectorMin.map(v => +v.toFixed(3)),
        bboxMax: bi.boundingVectorMax.map(v => +v.toFixed(3)),
      };
    }

    for (const mesh of result.meshes) {
      if (!colliderKeys.includes(mesh.name)) continue;
      const baseName = mesh.name.replace('Collider_', '');
      window._colliderData[baseName] = {
        position: [mesh.position.x.toFixed(3), mesh.position.y.toFixed(3), mesh.position.z.toFixed(3)],
        rotation: [mesh.rotation.x.toFixed(4), mesh.rotation.y.toFixed(4), mesh.rotation.z.toFixed(4)],
      };
    }

    return true;
  }
`;

await page.goto('http://localhost:8765/templerun/probe3.html');
await page.waitForLoadState('networkidle', { timeout: 10000 });

const data = await page.evaluate(() => window._meshData);
const collider = await page.evaluate(() => window._colliderData);

console.log(JSON.stringify({ mesh: data, collider }, null, 2));

await app.close();
