// Usage: ENGINE=webkit node tests/network-overview.mjs <site origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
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
    const rail = page.getByRole('navigation', {name:'Workspace tools'});
    const openFile = rail.getByRole('button',{name:'Open network',exact:true});
    const saveFile = rail.getByRole('button',{name:'Save network',exact:true});
    assert.equal(await panel.getByRole('button',{name:/^(open|save) network/i}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Save workspace',exact:true}).count(),1);
    const [type,nodes,edges,open,save] = await Promise.all([
      summary.locator('.network-stat').first(),node,edge,openFile,saveFile,
    ].map(l=>l.boundingBox()));
    assert.ok(type.x<nodes.x && nodes.x<edges.x && type.y===nodes.y && nodes.y===edges.y);
    assert.ok(nodes.width<85 && edges.width<85 && nodes.width>=44 && edges.width>=44);
    if (width>800) assert.ok(open.y<save.y && open.x===save.x);
    else assert.ok(open.x<save.x && open.y===save.y);
    const chooser = page.waitForEvent('filechooser');
    await openFile.click();
    await (await chooser).setFiles([]);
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
    const editable = panel.getByRole('switch',{name:'Editable network'});
    const addNode = page.getByRole('button',{name:'Add node',exact:true});
    assert.equal(await editable.isChecked(),false);
    await editable.check();
    await addNode.waitFor();
    if (width === 1440) {
      await node.click();
      await panel.locator('.sheet-grid tbody tr').first().dblclick();
      const inspector = page.locator('.module[data-key=explore]');
      const topic = inspector.getByRole('textbox',{name:'Topic',exact:true});
      await topic.waitFor();
      assert.equal(await inspector.getByRole('switch',{name:/edit.*network/i}).count(),0);
      await inspector.getByRole('button',{name:'Keep Inspect & select open'}).click();
      await page.locator('#nav [data-panel=data]').click();
      await panel.getByRole('tab',{name:'Network',exact:true}).click();
      await editable.uncheck();
      assert.equal(await topic.count(),0);
      await editable.check();
      await topic.waitFor();
      await page.locator('#save').click();
      await page.locator('#save[data-state=saved]').waitFor();
      await page.reload();
      await page.locator('body[data-ready]').waitFor();
      assert.equal(await editable.isChecked(),true);
      await addNode.waitFor();
    }
    await editable.uncheck();
    assert.equal(await addNode.isVisible(),false);
    await saveFile.click();
    const exportButton = page.locator('.module[data-key=output]').getByRole('button',{name:'Download network'});
    await exportButton.waitFor();
    if (width===1440) {
      const [file] = await Promise.all([page.waitForEvent('download'),exportButton.click()]);
      assert.match(file.suggestedFilename(),/\.bxnet$/i);
      const buffer = await readFile(await file.path());
      const upload = page.waitForEvent('filechooser');
      await openFile.click();
      await (await upload).setFiles({name:file.suggestedFilename(),mimeType:'application/octet-stream',buffer});
      await page.waitForFunction(() => document.querySelector('#notice').textContent.startsWith('Opened '));
      await panel.getByRole('tab',{name:'Network',exact:true}).click();
      await node.waitFor();
      await edge.waitFor();
    }
    if (width === 390) {
      await page.getByRole('navigation', {name:'Workspace tools'}).getByRole('button',{name:'Network data',exact:true}).click();
      for (const landscape of [{width:750,height:342}, {width:932,height:430}]) {
        await page.setViewportSize(landscape);
        const [side,graph,rail,tool] = await Promise.all([panel.boundingBox(),page.locator('#canvas-area').boundingBox(),page.locator('#library').boundingBox(),page.locator('.canvas-tool-corner').boundingBox()]);
        assert.ok(graph.height>landscape.height*.8 && Math.abs(graph.x+graph.width-side.x)<1);
        assert.ok(Math.abs(side.y+side.height-rail.y)<1);
        assert.ok(rail.height<=46 && tool.width<=44 && tool.height<=44);
        assert.equal(await panel.locator('.sheet-size').isVisible(), false);
        if (process.env.REVIEW_DIR) await page.screenshot({path:resolve(process.env.REVIEW_DIR,'landscape-'+landscape.width+'.png')});
      }
      await page.setViewportSize({width:390,height:844});
      assert.ok(await panel.locator('.sheet-size').isVisible());
    }
    await page.close();
  }
  console.log(engine+': network overview, counts, alignment, file actions and touch targets passed at 1440, 390 and 320px.');
} finally { await browser.close(); }
