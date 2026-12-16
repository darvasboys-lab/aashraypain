import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const s=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const block=s.slice(s.indexOf("const onboardingKey="),s.indexOf("function showLogin(message="));
test('onboarding role persists and invalid values are ignored',()=>{
 const mem=new Map(),ctx={roleNames:{Doctor:'Doctor',OT:'Occupational Therapist',Counsellor:'Counsellor',HOD:'HOD'},entryRole:null,signedAccount:null,signupMode:false,localStorage:{getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)},showLogin:()=>{}};
 runInNewContext(block+";chooseOnboardingRole('OT');",ctx);
 assert.equal(mem.get('aashray.staff.role.v1'),'OT');
 assert.equal(runInNewContext("rememberedRole()",ctx),'OT');
 runInNewContext("chooseOnboardingRole('unknown')",ctx);
 assert.equal(mem.get('aashray.staff.role.v1'),'OT');
 runInNewContext("changeOnboardingRole()",ctx);
 assert.equal(runInNewContext("rememberedRole()",ctx),null);
});
test('staff authorization uses the approved account and no role redirect',()=>{
 const enter=s.slice(s.indexOf('async function enterAccount('),s.indexOf('async function logoutStaff('));
 assert.match(enter,/role=a\.role/);
 assert.match(enter,/rememberRole\(a\.role\)/);
 assert.doesNotMatch(enter,/location\.replace\(roleRoutes/);
});
