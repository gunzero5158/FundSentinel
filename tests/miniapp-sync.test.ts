import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {RULE_TYPES} from '../lib/domain';
import {CHANNEL_LABELS,descriptions,RULE_META,ruleUnit} from '../lib/rule-meta';

const root=path.resolve(__dirname,'..');

test('shared rule metadata covers all rule types and unit conventions',()=>{
  for(const type of RULE_TYPES){
    assert.ok(RULE_META[type],`missing RULE_META for ${type}`);
    assert.ok(RULE_META[type].defaultRuleName.length>0);
    assert.ok(RULE_META[type].formula.length>0);
    assert.ok(descriptions[type].includes(RULE_META[type].summary));
  }
  assert.equal(ruleUnit('FUND_DOWN_DAYS','pct'),'个交易日');
  assert.equal(ruleUnit('TRAILING_STOP_RET','pct'),'个百分点');
  assert.equal(ruleUnit('FIXED_TAKE_PROFIT','amount'),'元');
  assert.equal(ruleUnit('FIXED_TAKE_PROFIT','pct'),'%');
  assert.equal(CHANNEL_LABELS.bark,'Bark（iOS）');
  assert.equal(CHANNEL_LABELS.serverchan,'Server酱');
});

test('web package, miniapp package and miniapp manifest versions stay aligned',()=>{
  const webPkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
  const miniPkg=JSON.parse(fs.readFileSync(path.join(root,'miniapp','package.json'),'utf8'));
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'miniapp','manifest.json'),'utf8'));
  assert.equal(miniPkg.version,webPkg.version);
  assert.equal(manifest.versionName,webPkg.version);
});

test('miniapp index.vue integrates full web-parity endpoints and shared rule metadata',()=>{
  const vue=fs.readFileSync(path.join(root,'miniapp','pages','index','index.vue'),'utf8');
  for(const needle of [
    "api('config')",
    "api('sync'",
    "api('apply-rule'",
    "api('read-alerts'",
    "api('channels'",
    "api('test-channel'",
    "api('remove-channel'",
    "api('import-workspace'",
    "api('wechat-official/start'",
    'RULE_META'
  ]){
    assert.ok(vue.includes(needle),`miniapp index.vue missing expected integration: ${needle}`);
  }
});
