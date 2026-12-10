// Usage: ENGINE=webkit node tests/camera-orbit.mjs <site origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';

const [origin, checkout] = process.argv.slice(2);
const engine = process.env.ENGINE ?? 'chromium';
const renderer = process.env.RENDERER ?? 'webgl';
const engines = createRequire(resolve(checkout, 'package.json'))('playwright');
const browser = await engines[engine].launch(engine === 'chromium' ? {args:['--enable-unsafe-swiftshader','--enable-unsafe-webgpu']} : {});
try {
  for (const width of [1280,390,320]) {
    const page = await browser.newPage({viewport:{width,height:900},hasTouch:width<800});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto(new URL(`/concepts/workspace/studio/?renderer=${renderer}&tool=motion&tab=camera#orbit-axis`,origin).href);
    await page.locator('body[data-ready]').waitFor();
    assert.equal(await page.locator('#orbit-axis').evaluate(el=>el.open),true);
    const nav = page.locator('#nav');
    async function graph() {
      await page.locator('body[data-ready]').waitFor();
      // Get the renderer through the same context an embedding app receives.
      await page.evaluate(async()=>{
        const {registerPanel}=await import('./panel-registry.js');
        registerPanel({id:'test-orbit',name:'Camera probe',group:'Test',render:({helios})=>{window.orbitHelios=helios;}});
      });
      await nav.locator('[data-panel=test-orbit]').click();
      await nav.locator('[data-panel=motion]').click();
      await page.locator('.module[data-key=motion]').getByRole('tab',{name:'Camera',exact:true}).click();
    }
    await graph();
    assert.equal(await page.evaluate(()=>orbitHelios.renderer.device.device ? 'webgpu' : orbitHelios.renderer.device.gl ? 'webgl' : 'unknown'),renderer);
    const camera = page.locator('studio-camera-options');
    const fold = camera.locator('details').filter({has:page.getByText('3D orbit',{exact:true})});
    const open = async () => { if (!await fold.evaluate(el=>el.open)) await fold.locator('summary').first().click(); };
    await open();
    await fold.getByRole('button',{name:'Switch to 3D'}).click();
    await camera.getByRole('spinbutton',{name:'Distance',exact:true}).waitFor();
    const globe = camera.getByRole('button',{name:'Set orbit axis'});
    await globe.waitFor();
    await page.evaluate(()=>{
      orbitHelios.cameraControls({autoFit:false,orbit:false,animation:false});
      // The camera's front faces world X. An accidental view/world identity will fail below.
      orbitHelios.setCameraPose({rotation:[0,Math.SQRT1_2,0,Math.SQRT1_2]},{source:'ui'});
    });
    await camera.getByRole('slider',{name:'Orbit axis Z slider'}).fill('1');
    const expected = await page.evaluate(()=>{
      orbitHelios.renderer.camera.updateBasis();
      return Array.from(orbitHelios.renderer.camera.forward,v=>-v);
    });
    assert.ok(Math.abs(expected[0])>0.99);
    const world = () => page.evaluate(()=>orbitHelios.cameraControls().orbitAxis);
    const near=(v,w)=>v.every((x,i)=>Math.abs(x-w[i])<0.002);
    assert.ok(near(await world(),expected));
    await globe.press('Space');
    assert.equal(await globe.getAttribute('data-back'),'true');
    assert.ok(near(await world(),expected.map(v=>-v)));
    await globe.press('Home');
    // Clicking the end opposite the positive XYZ marker retains the negative hemisphere.
    await globe.scrollIntoViewIfNeeded();
    const rect=await globe.boundingBox();
    if (width<800) await globe.tap({position:{x:Math.round(rect.width*.25),y:Math.round(rect.height*.75)}});
    else await globe.click({position:{x:Math.round(rect.width*.25),y:Math.round(rect.height*.75)}});
    assert.equal(await globe.getAttribute('data-back'),'true');
    if (process.env.REVIEW_DIR) {
      const panel = page.locator('.module[data-key=motion]');
      if (width<800) {
        while (await page.locator('body').getAttribute('data-sheet')!=='tall') await panel.locator('.sheet-size').click();
      }
      await globe.scrollIntoViewIfNeeded();
      await page.mouse.move(0,0);
      await mkdir(process.env.REVIEW_DIR,{recursive:true});
      await panel.screenshot({path:resolve(process.env.REVIEW_DIR,'orbit-axis-'+width+'.png')});
    }
    await camera.getByRole('radio',{name:'Az·El'}).click();
    const azimuth=camera.getByRole('spinbutton',{name:'Orbit axis azimuth in degrees'});
    const elevation=camera.getByRole('spinbutton',{name:'Orbit axis elevation in degrees'});
    await azimuth.fill('63');await azimuth.press('Enter');
    await elevation.fill('-18');await elevation.press('Enter');
    const written=await world();
    const orbit=camera.getByRole('switch',{name:'Orbit',exact:true});
    const rotation=await page.evaluate(()=>Array.from(orbitHelios.cameraPose().rotation));
    await orbit.check();
    await page.waitForFunction(r=>Array.from(orbitHelios.cameraPose().rotation).some((v,i)=>Math.abs(v-r[i])>.003),rotation);
    assert.ok(near(await world(),written));
    await orbit.uncheck();
    // A camera turn reprojects the same world axis without editing it.
    await page.evaluate(()=>{orbitHelios.setCameraPose({rotation:[0,0,0,1]},{source:'ui'});});
    await camera.getByRole('radio',{name:'XYZ',exact:true}).click();
    await page.waitForFunction(target=>[...'XYZ'].every((label,i)=>
      Math.abs(Number(document.querySelector('input[aria-label="Orbit axis '+label+'"]').value)-target[i])<.002),written);
    assert.ok(near(await world(),written));
    assert.ok(await camera.locator('.light-direction-field').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await camera.getByRole('radio',{name:'Az·El'}).click();
    await page.locator('#save').click();
    await page.waitForSelector('#save[data-state=saved]');
    await page.reload();
    await graph();
    await open();
    assert.equal(await page.evaluate(()=>orbitHelios.mode()),'3d');
    assert.ok(near(await world(),written));
    assert.equal(await camera.getByRole('radio',{name:'Az·El'}).getAttribute('aria-checked'),'true');
    // Detached cameras keep subscriptions, then tear them down when the module closes.
    if (width>800) {
      await page.getByRole('button',{name:'Open Camera as a separate panel'}).click();
      const detached=page.locator('.module[data-key=camera]');
      await detached.locator('studio-camera-options').waitFor();
      await page.evaluate(()=>{orbitHelios.cameraControls({orbitAxis:[0,1,0]});});
      const center=detached.getByRole('radio',{name:'XYZ',exact:true});
      await center.click();
      const y=detached.getByRole('spinbutton',{name:'Orbit axis Y'});
      await y.waitFor();assert.ok(Math.abs(Number(await y.inputValue())-1)<.002);
      await detached.getByRole('button',{name:'Close Camera'}).click();
    }
    await page.evaluate(async()=>{await orbitHelios.setMode('2d');});
    await open();
    await camera.getByRole('button',{name:'Switch to 3D'}).waitFor();
    assert.ok(!await globe.isVisible());
    assert.deepEqual(errors,[]);
    console.log(engine + ' ' + renderer + ' ' + width + 'px: world/view axis, signed pad, real orbit, current state and saved workspace passed.');
    await page.close();
  }
} finally {await browser.close();}
