import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('shared header is AASHRAY only and tagline stays',()=>{
 const html=read('public/index.html'),js=read('public/app.js'),preview=read('preview/build.mjs');
 assert.match(html,/<h1><span class="brand-wordmark"><span class="brand-shimmer">AASHRAY<\/span><span class="brand-star" aria-hidden="true">/);
 assert.match(html,/<title>AASHRAY<\/title>/);
 assert.match(html,/Care · Comfort · Compassion · Hope/);
 assert.doesNotMatch(js,/document\.title='PGICH/);
 assert.match(preview,/<title>AASHRAY \| Demonstration<\/title>/);
});
test('wordmark shimmer repeats every ten seconds with accessibility fallback',()=>{
 const css=read('public/aashray.css');
 assert.match(css,/animation:aashray-silver-shimmer 10s linear infinite/);
 assert.match(css,/0%,82%\{background-position:100% 0\}94%,100%\{background-position:0% 0\}/);
 assert.match(css,/animation:aashray-silver-star 10s ease-in-out infinite/);
 assert.match(css,/0%,79%\{opacity:\.9;transform:scale\(\.85\)\}/);
 assert.match(css,/82%,94%\{opacity:0;transform:scale\(\.35\)\}/);
 assert.match(css,/96\.5%\{opacity:1;transform:scale\(1\)\}/);
 assert.match(css,/100%\{opacity:\.9;transform:scale\(\.85\)\}/);
 assert.match(css,/\.brand-star\{animation:none;opacity:\.9;transform:scale\(\.85\)\}/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\),\(forced-colors:active\)\{\.brand-shimmer\{animation:none;background:none/);
});
