import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.FPV_URL || 'http://127.0.0.1:8915/flight/';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:1280,height:800}});
  const errors = [];
  page.on('pageerror',e=>{ errors.push(e.message); console.error(e.message); });
  page.on('response',r=>{ if (r.status()>=400) errors.push(r.status()+' '+r.url()); });
  await page.addInitScript(()=>{
    window.axes = null;
    navigator.getGamepads = () => [null, window.axes && {index:1,id:'Simulated T20',buttons:[],axes:window.axes,connected:true}];
  });
  const click = selector => page.locator(selector).click({timeout:15000});
  const axes = values => page.evaluate(v=>{window.axes=v;},values);
  const record = async values => { await axes(values); await click('#radioLearn'); };
  const rest = [0,0,1,0];
  await page.goto(base);
  await page.waitForFunction(()=>window.gameState?.isPreflight);
  await click('#fpvEntry');
  await page.waitForSelector('#start:enabled');
  console.log('PASS original preflight and FPV entry');
  await click('#setup');
  assert(await page.isDisabled('#radioLearn'));
  await axes(rest);
  await click('#radioLearn');
  await record(rest);
  await record(rest);
  assert.match(await page.innerText('#radioHint'),/重试/);
  await record([0,0,-1,0]);
  await record([0,-1,1,0]);
  await record([0,0,1,1]);
  await record([-1,0,1,0]);
  await axes([1,1,1,-1]);
  await page.waitForTimeout(350);
  await record(rest);
  await click('#radioUse');
  await axes([0,0,-1,0]);
  await click('#start');
  assert(await page.isVisible('#panel'));
  await axes(rest);
  await click('#start');
  await axes([0,0,-.6,0]);
  await page.waitForFunction(()=>Number(document.querySelector('#height').textContent)>.2);
  await axes([.4,-.5,0,.6]);
  await page.waitForFunction(async()=>{
    const {state:s} = await import('./js/config.js');
    return s.droneYaw<0 && s.droneRoll>0 && s.dronePitch>0;
  });
  await axes(null);
  await page.waitForSelector('#panel:not([hidden])');
  await click('#start');
  assert(await page.isVisible('#panel'));
  console.log('PASS calibration, throttle lock, takeoff, four axes and disconnect');
  await axes(rest);
  await click('#setup');
  await click('#radioUse');
  await click('#start');
  assert(await page.isVisible('#panel'));
  await axes([0,0,0,0]);
  await click('#start');
  await page.waitForSelector('#panel[hidden]',{state:'attached'});
  await page.keyboard.press('Escape');
  await click('#acro');
  await axes(rest);
  await click('#start');
  await axes([0,0,-1,0]);
  await page.waitForFunction(()=>Number(document.querySelector('#height').textContent)>1);
  await axes([0,-1,0,0]);
  await page.waitForFunction(async()=>Math.abs((await import('./js/config.js')).state.droneRoll)>.85);
  await axes(rest);
  await page.waitForFunction(()=>document.querySelector('#title').textContent.includes('碰撞'));
  await page.keyboard.press('r');
  await click('#setup');
  await click('#radioOff');
  await click('#angle');
  await click('#start');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.querySelector('#height').textContent)>.1);
  await page.keyboard.up('w');
  await page.keyboard.press('Escape');
  console.log('PASS saved profile, resume throttle match, Acro roll, crash, reset and keyboard');
  const passed = await page.evaluate(async()=>{
    const {passGate} = await import('./js/fpv-field.js');
    return [passGate(0,{x:0,y:4,z:-18},{x:0,y:4,z:-21}),
      passGate(0,{x:6,y:4,z:-18},{x:6,y:4,z:-21}),
      passGate(0,{x:0,y:4,z:-20},{x:0,y:4,z:-18})];
  });
  assert.deepEqual(passed,[true,false,false]);
  // Start immediately before each plane, then let the normal simulation cross it.
  await page.keyboard.press('r');
  await click('#start');
  for (const [i,[x,y,z]] of [[0,4,-19],[0,5,-43],[4,6,-67],[10,5,-93],[8,7,-119],[0,5,-147]].entries()) {
    await page.evaluate(async([x,y,z])=>{
      const {state:s} = await import('./js/config.js');
      s.isLanded = false;
      s.dronePos.set(x,y,z+.01);
      s.droneVel.set(0,0,-4);
    },[x,y,z]);
    await page.waitForFunction(n=>document.querySelector('#course').textContent.includes(n<6?n+'/6':'全部通过'),i+1);
  }
  assert.equal(await page.innerText('#title'),'穿环完成');
  console.log('PASS six gates in order and finish panel');
  await click('#mountain');
  await page.waitForSelector('#start:enabled');
  await click('#start');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.querySelector('#height').textContent)>.1);
  await page.keyboard.up('w');
  await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
  console.log('PASS gate crossing, miss, reverse crossing and mountain takeoff',base);
} finally {await browser.close();}
