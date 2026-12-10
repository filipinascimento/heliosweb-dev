// ENGINE=chromium|firefox|webkit node tests/light-direction.mjs <origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engine = process.env.ENGINE || 'chromium';
const { [engine]: launcher } = createRequire(resolve(checkout, 'package.json'))('playwright');
const browser = await launcher.launch(engine === 'chromium'
  ? {channel: process.env.CHROME_CHANNEL, args:['--enable-unsafe-swiftshader']} : {});
const errors = [];
const url = new URL('/concepts/workspace/studio/?renderer=webgl&tool=scene', origin).href;
const normalized = (v) => v.map((n)=>n/Math.hypot(...v));
function near(actual, expected, tolerance=0.001) {
  actual.forEach((n,i) => assert.ok(Math.abs(n-expected[i]) <= tolerance, JSON.stringify({actual,expected,tolerance})));
}
async function exercise(viewport, mobile) {
  const context = await browser.newContext({viewport, hasTouch:mobile});
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('body[data-ready]');
  const scene = page.locator('[data-key="scene"].module');
  const shading = scene.getByRole('switch',{name:'Enable shading'});
  await shading.check();
  const globe = scene.getByRole('button',{name:'Set light source direction'});
  const XYZ = [...'XYZ'].map((axis)=>scene.getByRole('spinbutton',{name:'Light '+axis, exact:true}));
  const zTrack = scene.getByRole('slider',{name:'Light Z slider', exact:true});
  const angles = scene.getByRole('slider',{name:'Light azimuth', exact:true});
  const vector = () => Promise.all(XYZ.map(async (field)=>Number(await field.inputValue())));
  const setRange = (field,value) => field.evaluate((el,v)=>{
    el.value = String(v);
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
  },value);
  // At grazing incidence the diffuse term crosses zero at the center.
  // Sample below the arrow and between grid lines on the actual control.
  await setRange(scene.getByRole('slider',{name:'Light X slider',exact:true}),1);
  const globeImage = await globe.screenshot();
  const [shadow, adjacent, lit] = await page.evaluate(async base64 => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image,0,0);
    return [.47,.53,.77].map(x => ctx.getImageData(Math.floor(x*image.width),Math.floor(.70*image.height),1,1).data[0]);
  },globeImage.toString('base64'));
  assert.ok(adjacent-shadow < 18 && lit-shadow > 30, JSON.stringify({shadow, adjacent, lit}));
  const diagonal = normalized([1,1,1]);
  await globe.press('Home');
  near(await vector(), diagonal);
  assert.equal(await angles.isVisible(), false);
  const graphic = scene.locator('.light-direction-field');
  await graphic.scrollIntoViewIfNeeded();
  if (process.env.CAPTURE_DIR) await graphic.screenshot({path:resolve(process.env.CAPTURE_DIR,engine+(mobile?'-mobile':'-desktop')+'.png')});
  await globe.press('ArrowRight');
  const plusX = normalized([diagonal[0]+.05, diagonal[1], diagonal[2]]);
  near(await vector(), plusX);
  await globe.press('Shift+PageDown');
  near(await vector(), normalized([plusX[0],plusX[1],plusX[2]-.01]));
  await globe.press('Home');
  await globe.press('Space');
  assert.equal(await globe.getAttribute('data-back'),'true');
  const b = await globe.boundingBox();
  const cx = b.x+b.width/2, cy = b.y+b.height/2;
  if (mobile) await page.touchscreen.tap(cx+b.width/4,cy+b.height/4);
  else await page.mouse.click(cx+b.width/4,cy+b.height/4);
  near(await vector(), [.5,-.5,Math.SQRT1_2], .045);
  assert.equal(await globe.getAttribute('data-back'),'false');
  if (!mobile) {
    await page.mouse.move(cx,cy);
    await page.mouse.down();
    await page.mouse.move(cx+b.width,cy-b.height,{steps:10});
    await page.mouse.up();
    near(await vector(), [Math.SQRT1_2,Math.SQRT1_2,0], .02);
  }
  await globe.press('Home');
  await setRange(zTrack,-1);
  near(await vector(), [0,0,-1]);
  await XYZ[2].fill('0');
  await XYZ[2].press('Tab');
  near(await vector(), [0,0,-1]); // Degenerate unit vector retains the previous value.
  await setRange(zTrack,0);
  near(await vector(), [Math.SQRT1_2,Math.SQRT1_2,0]);
  await setRange(zTrack,1);
  near(await vector(), [0,0,1]);
  await globe.press('Home');
  await XYZ[1].fill('-0.5');
  await XYZ[1].press('Enter');
  near(await vector(), normalized([diagonal[0],-.5,diagonal[2]]));
  const xyz = scene.getByRole('radio',{name:'XYZ',exact:true});
  const polar = scene.getByRole('radio',{name:'Az·El',exact:true});
  await xyz.press('ArrowRight');
  assert.ok(await polar.isChecked());
  assert.equal(await XYZ[2].isVisible(), false);
  const elField = scene.getByRole('spinbutton',{name:'Light elevation in degrees'});
  const azField = scene.getByRole('spinbutton',{name:'Light azimuth in degrees'});
  const setNumeric = async (field,value) => {await field.fill(value);await field.press('Enter');};
  await setNumeric(elField,'90');
  await setNumeric(azField,'-113.243');
  await polar.press('ArrowLeft');
  near(await vector(),[0,1,0]);
  await xyz.press('End');
  assert.equal(Number(await azField.inputValue()),-113.243);
  await setNumeric(elField,'4.893');
  await polar.press('Home');
  const a = -113.243*Math.PI/180, e = 4.893*Math.PI/180;
  near(await vector(),[Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)]);
  await xyz.press('End');
  await setRange(angles,135);
  await setRange(scene.getByRole('slider',{name:'Light elevation',exact:true}),30);
  const expected = [Math.sin(3*Math.PI/4)*Math.cos(Math.PI/6),.5,Math.cos(3*Math.PI/4)*Math.cos(Math.PI/6)];
  assert.equal(await globe.getAttribute('data-back'),'true');
  if (process.env.CAPTURE_DIR) await graphic.screenshot({path:resolve(process.env.CAPTURE_DIR,engine+(mobile?'-mobile':'-desktop')+'-rear.png')});
  await shading.uncheck();
  await shading.check();
  assert.ok(await polar.isChecked());
  await polar.press('Home');
  near(await vector(),expected);
  const bounds = await graphic.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x+bounds.width <=viewport.width+1, JSON.stringify(bounds));
  if (mobile) assert.ok((await zTrack.boundingBox()).height>=44);
  await page.evaluate(async () => {
    const { registerPanel } = await import('./panel-registry.js');
    registerPanel({id:'light-readout', name:'Light readout', group:'Scene', render({body,helios}) {
      const output = document.createElement('output');
      output.value = Array.from(helios.shadedLightDirection()).join(',');
      body.append(output);
    }});
  });
  await page.getByRole('navigation',{name:'Workspace tools'}).getByRole('button',{name:'Light readout',exact:true}).click();
  const published = await page.locator('[data-key="light-readout"] output').textContent();
  near(published.split(',').map(Number), expected, .00001);
  // Exercise the two orbit poles independently of how the camera panel converts
  // its world axis into view space. The nearest handle is fixed for the drag.
  await page.evaluate(async () => {
    const {registerPanel} = await import('./panel-registry.js');
    const {orbitAxisDirection} = await import('./light-direction.js');
    registerPanel({id:'axis-readout', name:'Axis readout', group:'Scene', render({body,ui}) {
      const log = document.createElement('output');
      log.hidden = true;
      log.dataset.count = 0;
      const control = orbitAxisDirection(ui, [.6,0,.8], value=>{
        log.value = value.join(',');
        log.dataset.count = Number(log.dataset.count)+1;
      });
      body.append(control,log);
    }});
  });
  await page.getByRole('navigation',{name:'Workspace tools'}).getByRole('button',{name:'Axis readout',exact:true}).click();
  const section = page.locator('[data-key="axis-readout"]');
  const axisGlobe = section.getByRole('button',{name:'Set orbit axis'});
  const readout = section.locator('output');
  const axisXYZ = [...'XYZ'].map(axis=>section.getByRole('spinbutton',{name:'Orbit axis '+axis,exact:true}));
  const axisVector = () => Promise.all(axisXYZ.map(async field=>Number(await field.inputValue())));
  await axisGlobe.scrollIntoViewIfNeeded();
  const boundsAxis = await axisGlobe.boundingBox();
  const midX = boundsAxis.x+boundsAxis.width/2, midY=boundsAxis.y+boundsAxis.height/2;
  const xAt = x=>midX+x*boundsAxis.width/2;
  if (mobile) await page.touchscreen.tap(xAt(-.5),midY);
  else await page.mouse.click(xAt(-.5),midY);
  near(await axisVector(),[.5,0,-Math.sqrt(.75)],.04);
  assert.equal(await axisGlobe.locator('[data-sign="1"]').getAttribute('data-back'),'true');
  if (!mobile) {
    await page.mouse.move(xAt(-.5),midY); await page.mouse.down();
    await page.mouse.move(xAt(.5),midY,{steps:4}); await page.mouse.up();
    near(await axisVector(),[-.5,0,-Math.sqrt(.75)],.04);
    await page.mouse.click(xAt(-.5),midY);
    near(await axisVector(),[-.5,0,Math.sqrt(.75)],.04);
  }
  await axisGlobe.press('Home');
  near(await axisVector(),diagonal);
  const writes = await readout.getAttribute('data-count');
  await section.getByRole('radio',{name:'XYZ',exact:true}).press('End');
  await section.locator('[data-mode=axis]').evaluate(control=>control.setDirection([-.456,-.789,-.123]));
  assert.ok(Number(await section.getByRole('spinbutton',{name:'Orbit axis azimuth in degrees'}).inputValue()) < -90);
  if (process.env.CAPTURE_DIR) await section.locator('[data-mode=axis]').screenshot({path:resolve(process.env.CAPTURE_DIR,engine+(mobile?'-mobile':'-desktop')+'-axis.png')});
  await section.getByRole('radio',{name:'Az·El',exact:true}).press('Home');
  near(await axisVector(),normalized([-.456,-.789,-.123]));
  // The translucent globe occludes the far pole. The near pole must stay
  // recognizable as a faceted tip or a socketed cap, including head-on views.
  await section.getByRole('radio',{name:'XYZ',exact:true}).press('End');
  assert.ok(await section.getByText('Az°',{exact:true}).isVisible());
  assert.ok(await section.getByText('El°',{exact:true}).isVisible());
  const svg = axisGlobe.locator('svg');
  const count = await svg.locator('*').count();
  for (const [name,direction,sign] of [
    ['oblique',[.68,.52,.52],1],
    ['rear-oblique',[-.155,.454,-.877],-1],
    ['tip',[0,0,1],1],
    ['cap',[0,0,-1],-1],
    ['vertical',[0,1,0],1],
  ]) {
    await section.locator('[data-mode=axis]').evaluate((control,v)=>control.setDirection(v),direction);
    assert.equal(await svg.locator(':scope > g:last-child').getAttribute('data-sign'),String(sign));
    assert.equal(await svg.locator('*').count(),count);
    if(name==='tip') assert.equal(await svg.locator('.orbit-tip polygon:visible').count(),6);
    if(name==='cap') assert.ok(await svg.locator('.orbit-end-cap').isVisible());
    if(process.env.CAPTURE_DIR) await section.locator('[data-mode=axis]').screenshot({
      path:resolve(process.env.CAPTURE_DIR,engine+(mobile?'-mobile':'-desktop')+'-axis-'+name+'.png'),
    });
  }
  assert.equal(await readout.getAttribute('data-count'),writes);
  await context.close();
}
try {
  await exercise({width:1300,height:900},false);
  await exercise({width:390,height:844},true);
  assert.deepEqual(errors,[]);
  console.log(engine+' light direction passed (desktop & touch)');
} finally {
  await browser.close();
}
