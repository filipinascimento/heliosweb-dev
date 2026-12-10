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
  await scene.getByText('Angles',{exact:true}).click();
  await setRange(angles,135);
  await setRange(scene.getByRole('slider',{name:'Light elevation',exact:true}),30);
  const expected = [Math.sin(3*Math.PI/4)*Math.cos(Math.PI/6),.5,Math.cos(3*Math.PI/4)*Math.cos(Math.PI/6)];
  near(await vector(),expected);
  assert.equal(await globe.getAttribute('data-back'),'true');
  if (process.env.CAPTURE_DIR) await graphic.screenshot({path:resolve(process.env.CAPTURE_DIR,engine+(mobile?'-mobile':'-desktop')+'-rear.png')});
  await shading.uncheck();
  await shading.check();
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
