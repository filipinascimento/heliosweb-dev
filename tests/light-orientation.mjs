// ENGINE=chromium|firefox|webkit RENDERER=webgl|webgpu node tests/light-orientation.mjs <origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const [origin,checkout] = process.argv.slice(2);
const engine = process.env.ENGINE || 'chromium', renderer = process.env.RENDERER || 'webgl';
const { [engine]: launcher } = createRequire(resolve(checkout, 'package.json'))('playwright');
const browser = await launcher.launch(engine === 'chromium'
  ? {channel:process.env.CHROME_CHANNEL, headless: !process.env.HEADED, args:['--enable-unsafe-webgpu','--enable-unsafe-swiftshader']}
  : {headless: !process.env.HEADED});
try {
  const page = await browser.newPage({viewport:{width:256,height:256},deviceScaleFactor:1});
  const url = new URL('/light-orientation-test.html',origin).href;
  await page.route(url, route=>route.fulfill({
    contentType:'text/html',body:'<!doctype html><body style="margin:0"><div id="graph" style="width:256px;height:256px"></div>'
  }));
  await page.goto(url);
  const actual = await page.evaluate(async renderer=>{
    const {default:Network} = await import('/docs/assets/vendor/helios/helios-network.js');
    const {Helios} = await import('/docs/assets/vendor/helios/helios-web.es.js');
    const network = await Network.create({initialNodes:1});
    network.addEdges([[0,0]]);
    network.nodeAttribute('_helios_visuals_position',[[0,0,0]],{type:'float',dimension:3});
    const h = new Helios(network,{container:document.querySelector('#graph'),renderer,mode:'2d',
      layout:{type:'static'},ui:false,quickControls:false,session:false});
    await h.ready;
    h.cameraControls({autoFit:false,orbit:false,followTarget:false});
    h.setCameraPose({mode:'2d',target:[0,0,0],zoom:1,pan2D:[0,0]});
    h.labels({mode:'off'}); h.legends({enabled:false});
    h.edgeOpacityBase(0).edgeOpacityScale(0);
    h.background('#000'); h.nodeSizeBase(90).nodeSizeScale(0);
    h.nodeOutlineWidthBase(0).nodeOutlineWidthScale(0);
    h.nodeMapper.channel('color').constant('#eeeeee').done();
    h.shadedEnabled(true).shadedNodes(true).shadedAmbientStrength(.05)
      .shadedDiffuseStrength(1).shadedSpecularStrength(0);
    window.setTestLight = async dir=>{
      h.shadedLightDirection(dir); h.requestRender();
      // Wait for the graph draw and presentation before sampling the canvas.
      for(let i=0;i<3;i++) await new Promise(requestAnimationFrame);
      await h.renderer.device.device?.queue.onSubmittedWorkDone();
    };
    return h.renderer.device.device ? 'webgpu' : h.renderer.device.gl ? 'webgl' : 'unknown';
  }, renderer);
  assert.equal(actual,renderer);
  async function sample(direction) {
    await page.evaluate(dir=>window.setTestLight(dir),direction);
    const image = await page.locator('#graph canvas').first().screenshot();
    if(process.env.CAPTURE_DIR) {
      const {writeFile} = await import('node:fs/promises');
      await writeFile(resolve(process.env.CAPTURE_DIR,engine+'-'+renderer+'-node-'+direction.join('_')+'.png'),image);
    }
    return page.evaluate(async base64=>{
      const img = new Image();
      img.src='data:image/png;base64,'+base64; await img.decode();
      const c=document.createElement('canvas');
      c.width=img.width;c.height=img.height;
      const ctx=c.getContext('2d'); ctx.drawImage(img,0,0);
      const {data}=ctx.getImageData(0,0,c.width,c.height);
      let x=0,y=0,light=0;
      for(let i=0;i<data.length;i+=4) {
        const w=data[i]+data[i+1]+data[i+2];
        x+=w*((i/4)%c.width+.5-c.width/2);
        y+=w*(Math.floor((i/4)/c.width)+.5-c.height/2);
        light+=w;
      }
      return {x:x/light,y:y/light,light};
    }, image.toString('base64'));
  }
  const upperRight=await sample([1,1,1]), lowerLeft=await sample([-1,-1,1]);
  assert.ok(upperRight.x>2 && upperRight.y< -2, JSON.stringify(upperRight));
  assert.ok(lowerLeft.x< -2 && lowerLeft.y>2,JSON.stringify(lowerLeft));
  const front=await sample([0,0,1]), back=await sample([0,0,-1]);
  assert.ok(front.light>back.light*3, JSON.stringify({front,back}));
  console.log(engine+' '+renderer+' rendered-node brightness centroid offsets (screen pixels)',{upperRight,lowerLeft});
} finally {await browser.close();}
