import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Channel,defaultRules,emptyWorkspace,Fund,Workspace} from '../lib/domain';
import {sendChannel,testMessage} from '../lib/notifications';
import {mergeImportedWorkspace} from '../lib/workspace-import';

function sampleFund(code:string,nav=1.25):Fund{
  return {
    code,
    name:`测试基金${code}`,
    type:'混合型',
    source:'test-stub',
    adjustmentReliable:true,
    fetchedAt:'2026-12-08T12:00:00Z',
    history:[
      {date:'2026-12-07',nav:1.2,acc:1.2,adj:1.2,daily:0,dividend:''},
      {date:'2026-12-08',nav,acc:nav,adj:nav,daily:((nav-1.2)/1.2)*100,dividend:''},
    ],
  };
}

test('testMessage formats Beijing timestamp and non-alert notice across channel kinds',()=>{
  const text=testMessage('bark');
  assert.ok(text.includes('通道连通性测试消息'));
  assert.ok(text.includes('Bark（iOS）'));
  assert.ok(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(text));
});

test('sendChannel dispatches expected payloads for all 6 webhook/push platforms and enforces response codes',async()=>{
  const cases:{kind:Channel['kind'];endpoint:string;check:(url:string,body:Record<string,unknown>)=>void}[]=[
    {
      kind:'bark',
      endpoint:'https://api.day.app/my-bark-key',
      check:(url,body)=>{assert.equal(url,'https://api.day.app/my-bark-key');assert.equal(body.title,'净值哨兵 · 通知通道测试');assert.equal(body.group,'FundSentinel');}
    },
    {
      kind:'wecom',
      endpoint:'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=abc',
      check:(_url,body)=>{assert.equal(body.msgtype,'markdown');assert.ok(String((body.markdown as {content:string}).content).startsWith('净值哨兵 · 通知通道测试\n'));}
    },
    {
      kind:'feishu',
      endpoint:'https://open.feishu.cn/open-apis/bot/v2/hook/xyz',
      check:(_url,body)=>{assert.equal(body.msg_type,'text');assert.ok(String((body.content as {text:string}).text).includes('测试消息'));}
    },
    {
      kind:'dingtalk',
      endpoint:'https://oapi.dingtalk.com/robot/send?access_token=tok',
      check:(_url,body)=>{assert.equal(body.msgtype,'markdown');assert.equal((body.markdown as {title:string}).title,'净值哨兵 · 通知通道测试');}
    },
    {
      kind:'pushplus',
      endpoint:'https://www.pushplus.plus/send?token=pp-token',
      check:(_url,body)=>{assert.equal(body.token,'pp-token');assert.equal(body.title,'净值哨兵 · 通知通道测试');assert.equal(body.template,'txt');}
    },
    {
      kind:'serverchan',
      endpoint:'https://sctapi.ftqq.com/SCT12345.send',
      check:(_url,body)=>{assert.equal(body.title,'净值哨兵 · 通知通道测试');assert.ok(String(body.desp).includes('测试消息'));}
    },
  ];

  const origFetch=globalThis.fetch;
  try{
    for(const tc of cases){
      let capturedUrl='';
      let capturedBody:Record<string,unknown>={};
      globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
        capturedUrl=String(input);
        capturedBody=JSON.parse(String(init?.body??'{}'));
        return new Response(JSON.stringify({errcode:0}),{status:200,headers:{'Content-Type':'application/json'}});
      }) as typeof fetch;

      await sendChannel({id:tc.kind,kind:tc.kind,endpoint:tc.endpoint,enabled:true},'测试消息正文','净值哨兵 · 通知通道测试');
      tc.check(capturedUrl,capturedBody);
    }

    // Platform non-0/200 error code must reject
    globalThis.fetch=(async()=>new Response(JSON.stringify({errcode:40001}),{status:200})) as typeof fetch;
    await assert.rejects(()=>sendChannel({id:'wecom',kind:'wecom',endpoint:'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=bad',enabled:true},'测试'),/平台拒绝通知/);

    // Invalid / non-allowlisted endpoint must reject before network
    await assert.rejects(()=>sendChannel({id:'bark',kind:'bark',endpoint:'http://localhost:8080/hook',enabled:true},'测试'),/官方 HTTPS 地址/);
    await assert.rejects(()=>sendChannel({id:'feishu',kind:'feishu',endpoint:'https://evil.example.com/hook',enabled:true},'测试'),/官方 HTTPS 地址/);
  }finally{
    globalThis.fetch=origFetch;
  }
});

test('mergeImportedWorkspace restores holdings/rules, preserves local channels/deliveries and arms cursors',async()=>{
  const existingFund=sampleFund('000001',1.3);
  const current:Workspace={
    ...emptyWorkspace(),
    revision:5,
    funds:{'000001':existingFund},
    channels:[
      {id:'bark',kind:'bark',endpoint:'https://api.day.app/secret-key',enabled:true,cursor:2},
      {id:'feishu',kind:'feishu',endpoint:'https://open.feishu.cn/open-apis/bot/v2/hook/keep',enabled:false,cursor:1},
    ],
    deliveries:[{id:'del-1',channelId:'bark',alertIds:['old-a'],status:'sent',attempts:1}],
    ocrUsage:{date:'2026-12-09',count:3},
    officialNonce:'keep-nonce',
    alertSeq:4,
  };

  const backup={
    positions:[
      {
        id:'pos-1',
        code:'000001',
        holding:true,
        shares:1000,
        cost:1.0,
        hwm:1.3,
        hwmDate:'2026-12-08',
        addedAt:'2026-12-01',
        needsCalibration:false,
        ruleBindings:{TRAILING:'default-0',BOGUS:'non-existent-rule'},
      },
      {
        id:'pos-2',
        code:'110011',
        holding:true,
        shares:500,
        cost:2.0,
        hwm:2.2,
        hwmDate:'2026-12-08',
        addedAt:'2026-12-01',
        needsCalibration:false,
      },
    ],
    rules:defaultRules(),
    states:{
      'default-0:pos-1':{status:'ARMED',evaluated:'2026-12-08'},
      'ghost-rule:pos-1':{status:'TRIGGERED',value:6,date:'2026-12-08',evaluated:'2026-12-08'},
      'default-0:deleted-pos':{status:'ARMED',evaluated:'2026-12-08'},
    },
    alerts:[
      {id:'old-alert-1',code:'000001',ruleId:'default-0',date:'2026-12-05',title:'历史提醒',value:5.2,threshold:5,label:'',escalation:false,read:true,seq:10},
    ],
    portfolioHwm:2500,
    portfolioSignature:'pos-1:1000:1|pos-2:500:2',
    funds:{
      '000001':{...sampleFund('000001',1.1),source:'sampled-backup'},
    },
  };

  const fetchedCodes:string[]=[];
  const merged=await mergeImportedWorkspace(current,backup,async code=>{
    fetchedCodes.push(code);
    return sampleFund(code,2.1);
  });

  // 000001 already has full non-partial history in current workspace, so only 110011 is fetched.
  assert.deepEqual(fetchedCodes,['110011']);
  assert.equal(merged.funds['000001'].source,'test-stub');
  assert.equal(merged.channels.length,2);
  assert.equal(merged.channels[0].endpoint,'https://api.day.app/secret-key');
  assert.equal(merged.deliveries.length,1);
  assert.equal(merged.ocrUsage?.count,3);
  assert.equal(merged.officialNonce,'keep-nonce');
  // Enabled channel cursor is re-armed to alertSeq so historical alerts in backup are not re-sent.
  assert.equal(merged.channels[0].cursor,merged.alertSeq);
  assert.equal(merged.channels[1].cursor,1);
  // Dangling ruleBindings and orphan states are pruned.
  assert.deepEqual(merged.positions[0].ruleBindings,{TRAILING:'default-0'});
  assert.ok(merged.states['default-0:pos-1']);
  assert.equal(merged.states['ghost-rule:pos-1'],undefined);
  assert.equal(merged.states['default-0:deleted-pos'],undefined);
});

test('mergeImportedWorkspace falls back to backup fund snapshot on fetch failure and rejects invalid payloads',async()=>{
  const current=emptyWorkspace();
  const backupWithSnapshot={
    positions:[{id:'p1',code:'000001',holding:true,shares:100,cost:1,hwm:1.2,hwmDate:'2026-12-08',addedAt:'2026-12-01',needsCalibration:false}],
    rules:defaultRules(),
    funds:{'000001':sampleFund('000001',1.2)},
  };
  const imported=await mergeImportedWorkspace(current,backupWithSnapshot,async()=>{throw new Error('network down');});
  assert.equal(imported.funds['000001'].code,'000001');
  assert.ok(imported.syncErrors.some(e=>e.includes('000001')));

  // Missing snapshot and network failure must abort
  const noSnapshot={positions:backupWithSnapshot.positions,rules:defaultRules()};
  await assert.rejects(()=>mergeImportedWorkspace(current,noSnapshot,async()=>{throw new Error('network down');}),/无法获取净值/);

  // Reject duplicate fund codes
  await assert.rejects(()=>mergeImportedWorkspace(current,{
    positions:[
      {id:'p1',code:'000001',holding:true,shares:100,cost:1,hwm:1.1,hwmDate:'2026-12-08',addedAt:'2026-12-01',needsCalibration:false},
      {id:'p2',code:'000001',holding:true,shares:200,cost:1,hwm:1.1,hwmDate:'2026-12-08',addedAt:'2026-12-01',needsCalibration:false},
    ],
    rules:defaultRules(),
  },async c=>sampleFund(c)));

  // Reject non-positive shares/cost for held position
  await assert.rejects(()=>mergeImportedWorkspace(current,{
    positions:[{id:'p1',code:'000001',holding:true,shares:0,cost:1,hwm:1.1,hwmDate:'2026-12-08',addedAt:'2026-12-01',needsCalibration:false}],
    rules:defaultRules(),
  },async c=>sampleFund(c)));

  // Reject invalid rule parameters (buffer >= threshold)
  const badRule={...defaultRules()[0],threshold:5,buffer:5};
  await assert.rejects(()=>mergeImportedWorkspace(current,{positions:[],rules:[badRule]},async c=>sampleFund(c)));
});
