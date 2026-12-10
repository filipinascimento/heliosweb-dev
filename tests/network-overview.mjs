// Usage: ENGINE=webkit node tests/network-overview.mjs <site origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engine = process.env.ENGINE ?? 'chromium';
const engines = createRequire(resolve(checkout,'package.json'))('playwright');
const browser = await engines[engine].launch(engine === 'chromium' ? {args:['--enable-unsafe-swiftshader']} : {});
try {
  for (const width of [1440,390,320]) {
    const page = await browser.newPage({viewport:{width,height:width>800?900:844},hasTouch:width<=800});
    await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl',origin).href);
    await page.locator('body[data-ready]').waitFor();
    await page.locator('#nav [data-panel=data]').click();
    const panel = page.locator('.module[data-key=data]');
    const summary = panel.getByRole('group',{name:'Network summary'});
    const node = summary.getByRole('button',{name:'Browse 119 nodes'});
    const edge = summary.getByRole('button',{name:'Browse 340 edges'});
    const commands = panel.locator('.network-files');
    const [type,nodes,edges,open,save] = await Promise.all([
      summary.locator('.network-stat').first(),node,edge,commands.getByRole('button',{name:'Open network…'}),
      commands.getByRole('button',{name:'Save network…'}),
    ].map(l=>l.boundingBox()));
    assert.ok(type.x<nodes.x && nodes.x<edges.x && type.y===nodes.y && nodes.y===edges.y);
    assert.ok(nodes.width<85 && edges.width<85 && nodes.width>=44 && edges.width>=44);
    assert.ok(open.y>=nodes.y+nodes.height && Math.abs(open.x-type.x)<1);
    assert.equal(open.y,save.y);
    assert.ok(open.width<145 && save.width<145);
    assert.equal(await node.evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
    if (width<=800) assert.ok([nodes,edges,open,save].every(b=>b.height>=44));
    assert.ok(await panel.locator('.toolbody').evaluate(body=>body.scrollWidth<=body.clientWidth+1));
    if (process.env.REVIEW_DIR) {
      await mkdir(process.env.REVIEW_DIR,{recursive:true});
      await panel.screenshot({path:resolve(process.env.REVIEW_DIR, 'network-overview-'+width+'.png')});
    }
    for (const [link,target] of [[node,'Nodes'],[edge,'Edges']]) {
      await link.focus();
      await link.press('Enter');
      assert.equal(await panel.getByRole('tab',{name:target,exact:true}).getAttribute('aria-selected'),'true');
      await panel.getByRole('tab',{name:'Network',exact:true}).click();
    }
    await commands.getByRole('button',{name:'Save network…'}).click();
    await page.locator('.module[data-key=output] button:has-text("Download network")').waitFor();
    await page.close();
  }
  console.log(engine+': network overview, counts, alignment, file actions and touch targets passed at 1440, 390 and 320px.');
} finally { await browser.close(); }
