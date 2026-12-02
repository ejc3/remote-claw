import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

const root = '/tmp/remote-claw-native-activity-Cfhxgx';
const artifacts = '/home/ubuntu/remote-claw-ui-artifacts/native-activity-2026-09-07';
await mkdir(artifacts, { recursive: true, mode: 0o700 });
const pass = execFileSync('/home/ubuntu/remote-claw-native-parity/dist/remote-claw.js',
  ['--rc-pass', '--rc-quiet', '--rc-file', `${root}/identity`], { encoding: 'utf8' }).trim();
const browser = await chromium.launch();
const results = [];
try {
  for (const [label, viewport] of [['desktop', {width:1440,height:1000}], ['phone', {width:390,height:844}]]) {
    const context = await browser.newContext({viewport, baseURL:'http://127.0.0.1:3105'});
    const page = await context.newPage();
    await page.goto('/?backend=sqlite');
    await expect(page.getByLabel('Machine pass', {exact:true})).toBeVisible();
    await page.getByLabel('Machine pass', {exact:true}).fill(pass);
    await page.getByRole('button',{name:'Connect',exact:true}).click();
    await expect(page.locator('button.row')).toHaveCount(1,{timeout:30000});
    await page.locator('button.row').click();
    await expect(page.locator('.prose.assistant',{hasText:'CLAUDE_NATIVE_ACTIVITY_DONE_20260907'})).toHaveCount(1,{timeout:180000});
    const rollup=page.getByRole('button',{name:/^Activity:/});
    await expect(rollup).toHaveCount(1);
    await expect(rollup).toHaveAccessibleName('Activity: 2 tool calls · 1 tool result');
    const errors=page.locator('details.tool-result[data-error="true"]');
    await expect(errors).toHaveCount(1);
    await errors.click();
    await expect(errors.locator('pre')).toContainText(/does not exist|not found|No such file/i);
    await rollup.click();
    const dialog=page.getByRole('dialog',{name:'Activity details'});
    await expect(dialog.locator('.activity-item')).toHaveCount(3);
    await dialog.locator('details.tool-result').click();
    await expect(dialog.locator('pre.tool-output')).toContainText('CLAUDE_NATIVE_ACTIVITY_20260907');
    await page.screenshot({path:`${artifacts}/${label}-activity-light.png`});
    await page.keyboard.press('Escape');
    await page.screenshot({path:`${artifacts}/${label}-transcript-light.png`});
    await page.getByRole('button',{name:/Theme/}).click();
    await page.getByRole('button',{name:/Theme/}).click();
    await page.screenshot({path:`${artifacts}/${label}-transcript-dark.png`});
    await page.reload();
    await page.locator('button.row').click();
    await expect(page.locator('.prose.assistant',{hasText:'CLAUDE_NATIVE_ACTIVITY_DONE_20260907'})).toHaveCount(1);
    await expect(page.locator('details.tool-result[data-error="true"]')).toHaveCount(1);
    await expect(page.getByRole('button',{name:/^Activity:/})).toHaveCount(1);
    results.push({label,toolCalls:2,results:1,errors:1,reloadDuplicates:0});
  }
  await writeFile(`${artifacts}/browser-results.json`,JSON.stringify({nativeVersion:'2.1.237',nativeSession:'cse_017MXi52rqK5R9aoWP56uNf6',results},null,2),{mode:0o600});
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
