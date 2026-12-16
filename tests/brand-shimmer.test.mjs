import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('shared header is AASHRAY only and tagline stays',()=>{
 const html=read('public/index.html'),js=read('public/app.js'),preview=read('preview/build.mjs');
 assert.match(html,/<h1><span class="brand-shimmer">AASHRAY<\/span><\/h1>/);
 assert.match(html,/<title>AASHRAY<\/title>/);
 assert.match(html,/Care · Comfort · Compassion · Hope/);
 assert.doesNotMatch(js,/document\.title='PGICH/);
 assert.match(preview,/<title>AASHRAY \| Demonstration<\/title>/);
});
test('wordmark shimmer repeats every ten seconds with accessibility fallback',()=>{
 const css=read('public/aashray.css');
 assert.match(css,/animation:aashray-silver-shimmer 10s linear infinite/);
 assert.match(css,/0%,84%\{background-position:100% 0\}99%,100%\{background-position:0% 0\}/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\),\(forced-colors:active\)\{\.brand-shimmer\{animation:none;background:none/);
});
