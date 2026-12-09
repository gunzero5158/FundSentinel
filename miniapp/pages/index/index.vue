<template>
  <view class="page">
    <view class="mast"><text class="wordmark">净值哨兵</text><text class="version">FUND SENTINEL · {{VERSION}}</text></view>
    <view v-if="!token" class="card login"><text class="title">让规则，守住你的投资纪律。</text><text class="muted">通过微信登录你的独立监控工作区。</text><button class="primary" :loading="busy" @tap="login">微信登录</button></view>
    <template v-else>
      <view class="tabs"><text v-for="(label,id) in tabs" :key="id" :class="{active:page===id}" @tap="page=id">{{label}}</text></view>
      <view v-if="state.demo" class="warning">当前为合成演示数据，非真实行情。</view>

      <template v-if="page==='dashboard'">
        <view class="hero"><text>总持仓市值</text><text class="total">¥ {{money(total)}}</text><text>{{held.length}} 只持仓基金 · 盘后确认净值</text></view>
        <view class="actions"><button @tap="openNewPosition">手动添加</button><button @tap="scan" :loading="busy">截图导入</button><button @tap="subscribe">续订提醒</button></view>
        <view class="card" v-for="p in held" :key="p.id" @tap="showDetail(p)">
          <view class="row"><text class="fund">{{state.funds[p.code]?.name}}</text><text>{{p.code}}</text></view>
          <view class="row"><text>持仓收益率</text><text :class="metric(p).ret>=0?'up':'down'">{{metric(p).ret.toFixed(2)}}%</text></view>
          <view class="row"><text>持仓高点回撤</text><text>{{metric(p).ddNav.toFixed(2)}}%</text></view>
          <view class="bar"><view :style="{width:Math.min(100,metric(p).ddNav/trailingThreshold(p)*100)+'%'}"/></view>
          <view class="row"><text>基金历史回撤占比</text><text>{{fundMetric(p).reliable?fundMetric(p).ratio.toFixed(1)+'%':'复权待校验'}}</text></view>
          <view class="bar purple"><view :style="{width:Math.min(100,fundMetric(p).ratio)+'%'}"/></view>
          <text class="muted">净值 {{metric(p).date}} · {{p.needsCalibration?'待分红校准':'独立双轨监控'}}</text>
        </view>
        <view v-if="!held.length" class="card"><text>尚无持仓基金，点击手动添加开始监控。</text></view>
      </template>

      <template v-if="page==='strategies'">
        <button class="primary" @tap="openRule(null,null)">创建新规则</button>
        <view class="card" v-for="r in state.rules" :key="r.id">
          <view class="row">
            <text class="title">{{ruleName(r)}}</text>
            <text class="tag">{{r.paused?'已暂停':'监控中'}}</text>
          </view>
          <text class="muted">{{RULE_NAMES[r.type]}} · {{ruleScopeText(r)}} · 阈值 {{r.threshold}}{{ruleUnitText(r)}}</text>
          <text v-if="ruleDescription(r)" class="desc">{{ruleDescription(r)}}</text>
          <text class="muted">
            <template v-if="r.type.startsWith('TRAILING_')">浮盈曾 ≥ {{r.activation}}% 开启 · </template>
            <template v-if="r.type==='FUND_DAILY_VOL'">每个净值日独立判断</template>
            <template v-else>每增加 {{r.step}}{{ruleUnitText(r)}} 追报 · 低于 {{(r.threshold-r.buffer).toFixed(2).replace(/\.00$/,'')}}{{ruleUnitText(r)}} 复位</template>
            <template v-if="stopLossOf(r)>0"> · 亏损 ≥ {{stopLossOf(r)}}% 止损</template>
          </text>
          <text v-if="r.label" class="muted">个人标签：{{r.label}}</text>
          <view class="row-actions">
            <button @tap="openRule(r,r.code)">编辑</button>
            <button @tap="toggleRule(r)">{{r.paused?'恢复监控':'暂停规则'}}</button>
            <button class="danger-btn" @tap="deleteRule(r)">删除</button>
          </view>
        </view>
      </template>

      <template v-if="page==='alerts'">
        <view class="card" v-for="a in [...state.alerts].reverse()" :key="a.id">
          <text class="title">{{a.title}}</text>
          <text>{{state.funds[a.code]?.name||'账户组合'}} · {{a.date}}</text>
          <text>指标 {{a.value.toFixed(2)}} / 阈值 {{a.threshold.toFixed(2)}}</text>
          <text v-if="a.label">个人标签：{{a.label}}</text>
        </view>
        <view v-if="!state.alerts.length" class="card">暂无指标触发记录。</view>
      </template>

      <template v-if="page==='settings'">
        <view class="card">
          <text class="title">盘后定时监控</text>
          <text>北京时间 21:17 / 22:47 / 08:47</text>
          <text class="muted">自动任务在 GitHub Actions 中运行，须完成云端配置。</text>
          <button @tap="subscribe">授权一次订阅提醒</button>
          <button @tap="refresh">刷新工作区</button>
          <button @tap="logout">退出微信账户</button>
        </view>
      </template>

      <template v-if="page==='detail'&&selected">
        <view class="card">
          <text class="title">{{state.funds[selected.code].name}}</text>
          <text>单位净值 {{metric(selected).nav.toFixed(4)}} · 持仓收益率 {{metric(selected).ret.toFixed(2)}}%</text>
          <text>持仓成本 {{selected.cost}} · 最高水位 {{selected.hwm}}</text>
          <text v-if="selected.needsCalibration" class="warning">分红/拆分后个人成本待校准，请先修改持仓确认份额与成本。</text>
          <text class="muted">上图单位净值；下图复权净值。不同口径独立展示。</text>
          <canvas canvas-id="unitChart" class="chart"/>
          <canvas canvas-id="adjChart" class="chart"/>
          <button @tap="editPosition">修改持仓信息</button>
          <button @tap="openRule(null,selected.code)">新增专属规则</button>
          <button @tap="resetHwm">重置最高水位线</button>
          <button class="danger-btn" @tap="deletePosition">删除此基金</button>
          <button @tap="page='dashboard'">返回看板</button>
        </view>
        <view class="card">
          <text class="title">当前生效策略</text>
          <view class="strategy-item" v-for="r in effectiveRules(state,selected.code)" :key="r.id">
            <view class="row">
              <text class="fund">{{ruleName(r)}}</text>
              <text class="tag">{{r.code===selected.code?'专属':isBoundRule(selected,r.id)?'已选':'全局'}}</text>
            </view>
            <text class="muted">{{RULE_NAMES[r.type]}} · 阈值 {{r.threshold}}{{ruleUnitText(r)}}{{stopLossOf(r)>0?` · 本金止损 ${stopLossOf(r)}%`:''}}</text>
          </view>
        </view>
      </template>
    </template>

    <!-- 持仓录入 / 编辑弹窗 -->
    <view v-if="formOpen" class="overlay">
      <view class="sheet">
        <text class="title">{{form.id?'修改基金持仓':'添加基金持仓'}}</text>
        <text v-if="editingCalibration" class="warning">该基金发生过分红/拆分，保存时须重新指定水位线基准。</text>
        <input v-model="form.code" maxlength="6" placeholder="基金 6 位代码（名称请核对）" @input="onFormCodeInput"/>
        <input v-model="form.shares" type="digit" placeholder="持有份额（必填）"/>
        <input v-model="form.cost" type="digit" placeholder="持仓成本单价（必填）"/>
        <picker :range="peakOptions.map(o=>o.label)" @change="form.peakMode=peakOptions[$event.detail.value].value">
          <view class="picker">水位线：{{peakModeLabel}}（点击更改）</view>
        </picker>
        <template v-if="form.peakMode==='manual'">
          <picker :range="['按历史最高净值','按最高浮盈率 %']" @change="form.manualBasis=$event.detail.value===1?'return':'nav'">
            <view class="picker">高点输入方式：{{form.manualBasis==='return'?'最高浮盈率 %':'历史最高净值'}}（点击切换）</view>
          </picker>
          <input v-if="form.manualBasis==='nav'" v-model="form.manual" type="digit" placeholder="历史最高净值（不低于最新净值）"/>
          <input v-else v-model="form.peakReturn" type="digit" placeholder="持仓最高浮盈率 %（如 25，不低于当前浮盈）"/>
        </template>
        <picker v-if="form.peakMode==='date'" mode="date" @change="form.start=$event.detail.value">
          <view class="picker">建仓日期：{{form.start||'请选择日期'}}</view>
        </picker>
        <picker :range="positionRuleOptions.map(o=>o.label)" @change="form.ruleId=positionRuleOptions[$event.detail.value].id">
          <view class="picker">监控规则：{{selectedRuleLabel}}（点击选择）</view>
        </picker>
        <button class="primary" :loading="busy" @tap="savePosition">确认保存</button>
        <button @tap="formOpen=false">取消</button>
      </view>
    </view>

    <!-- 截图字段校验预览 -->
    <view v-if="ocrRecords.length" class="overlay">
      <view class="sheet">
        <text class="title">截图字段校验预览</text>
        <view v-for="(r,i) in ocrRecords" :key="i" class="preview">
          <text>{{r.fund_name||r.fund_code||'未知标的'}}</text>
          <text>成本 {{r.cost_unit??'缺失'}} / 份额 {{r.holding_shares??'缺失'}}</text>
          <text>盈亏 {{r.holding_profit??r.holding_return_pct??'缺失'}}</text>
          <text v-if="!r.is_valid" class="warning">{{r.error_message}}</text>
          <button @tap="confirmOcr(r)">核对与手动补全</button>
        </view>
        <button @tap="ocrRecords=[]">关闭</button>
      </view>
    </view>

    <!-- 策略新建 / 编辑弹窗 -->
    <view v-if="ruleOpen" class="overlay">
      <view class="sheet">
        <text class="title">{{ruleForm.id?'编辑监控规则':'创建监控规则'}}</text>
        <input v-model="ruleForm.name" maxlength="40" placeholder="规则名称（如：移动止盈防守线）"/>
        <textarea v-model="ruleForm.description" maxlength="300" placeholder="规则简介与适用情况（选填）" class="textarea"/>
        <picker :range="ruleTypeChoices.map(t=>RULE_NAMES[t])" @change="onRuleTypeChange(ruleTypeChoices[$event.detail.value])">
          <view class="picker">规则类型：{{RULE_NAMES[ruleForm.type]}}（点击选择）</view>
        </picker>
        <view v-if="ruleForm.scopeLocked" class="picker">应用范围：{{state.funds[ruleForm.code]?.name||ruleForm.code}}（仅单基金专属）</view>
        <picker v-else-if="ruleForm.type!=='PORTFOLIO_DD'" :range="ruleScopeOptions.map(o=>o.label)" @change="ruleForm.code=ruleScopeOptions[$event.detail.value].code">
          <view class="picker">应用范围：{{ruleScopeLabel}}（点击切换）</view>
        </picker>
        <view v-else class="picker">应用范围：整个持仓组合（组合级）</view>

        <picker v-if="ruleForm.type.startsWith('FIXED_')" :range="['按百分比（%）','按金额（元）']" @change="onBasisChange($event.detail.value===1?'amount':'pct')">
          <view class="picker">阈值口径：{{ruleForm.basis==='amount'?'金额（元）':'百分比（%）'}}（点击切换）</view>
        </picker>

        <input v-model="ruleForm.threshold" type="digit" :placeholder="`触发阈值（${ruleFormUnit}）`"/>
        <template v-if="ruleForm.type.startsWith('TRAILING_')">
          <input v-model="ruleForm.activation" type="digit" placeholder="最高浮盈开启门槛 %（不赚不扰）"/>
          <input v-model="ruleForm.stopLoss" type="digit" placeholder="本金止损线 %（默认 8，填 0 关闭）"/>
        </template>
        <template v-if="ruleForm.type!=='FUND_DAILY_VOL'">
          <input v-model="ruleForm.step" type="digit" :placeholder="`加深追报步长（${ruleFormUnit}）`"/>
          <input v-model="ruleForm.buffer" type="digit" :placeholder="`自动复位缓冲（${ruleFormUnit}，须小于阈值）`"/>
        </template>
        <input v-if="ruleForm.type==='FUND_STAGE_DD'" v-model="ruleForm.window" type="number" placeholder="观察窗口交易日（0=加入日起）"/>
        <picker v-if="ruleForm.type==='FUND_HIST_MDD'" :range="['全部可用历史','近 3 年','近 5 年']" @change="ruleForm.historyYears=[0,3,5][$event.detail.value]">
          <view class="picker">历史统计范围：{{ruleForm.historyYears===0?'全部可用历史':`近 ${ruleForm.historyYears} 年`}}</view>
        </picker>
        <input v-model="ruleForm.label" maxlength="15" placeholder="个人策略便签（15字以内）"/>
        <button class="primary" :loading="busy" @tap="saveRule">保存规则</button>
        <button @tap="ruleOpen=false">取消</button>
      </view>
    </view>

    <text class="disclaimer">{{DISCLAIMER}}</text>
  </view>
</template>

<script setup>
import {ref,computed,nextTick} from 'vue';
import {onPullDownRefresh} from '@dcloudio/uni-app';
import {API_ORIGIN} from '../../config';
import {emptyWorkspace,positionMetrics,fundMetrics,effectiveRules,ruleName,ruleDescription,stopLossOf,DEFAULT_STOP_LOSS,VERSION,RULE_NAMES,RULE_TYPES,DISCLAIMER} from '../../../lib/domain';
import {RULE_DEFAULTS} from '../../../lib/rule-defaults';

const token=ref(uni.getStorageSync('fundsentinel-token')||''),state=ref(emptyWorkspace()),busy=ref(false),page=ref('dashboard'),selected=ref(null);
const tabs={dashboard:'全景监控',strategies:'策略规则',alerts:'提醒中心',settings:'设置'};
const formOpen=ref(false),editingCalibration=ref(false);
const form=ref({id:'',code:'',shares:'',cost:'',peakMode:'today',manualBasis:'nav',manual:'',peakReturn:'',start:'',ruleId:''});
const ocrRecords=ref([]);
const ruleOpen=ref(false);
const ruleForm=ref({id:'',name:'',description:'',type:'TRAILING_STOP_NAV',code:'',scopeLocked:false,threshold:'5',activation:'5',stopLoss:String(DEFAULT_STOP_LOSS),step:'2',buffer:'1',window:'252',historyYears:0,basis:'pct',label:'',paused:false});

const held=computed(()=>state.value.positions.filter(p=>p.holding));
const total=computed(()=>held.value.reduce((sum,p)=>sum+metric(p).market,0));
const money=n=>n.toFixed(2),metric=p=>positionMetrics(p,state.value.funds[p.code]),fundMetric=p=>fundMetrics(state.value.funds[p.code]);
const trailingThreshold=p=>effectiveRules(state.value,p.code).find(r=>r.type.startsWith('TRAILING_'))?.threshold??5;
const isBoundRule=(p,ruleId)=>Object.values(p.ruleBindings||{}).includes(ruleId);
const notice=message=>uni.showToast({title:String(message).slice(0,80),icon:'none',duration:4000});

const ruleUnitText=r=>r.type==='FUND_DOWN_DAYS'?'天':r.type==='TRAILING_STOP_RET'?'个百分点':r.type.startsWith('FIXED_')&&r.basis==='amount'?'元':'%';
const ruleScopeText=r=>r.type==='PORTFOLIO_DD'?'组合全局':r.code?(state.value.funds[r.code]?.name||r.code)+' 专属':'全局默认';

const peakOptions=computed(()=>{
  const base=[{value:'today',label:'以最新确认净值为基准'},{value:'cost',label:'以买入成本初始化'},{value:'60',label:'回溯近 60 个净值交易日高点'},{value:'date',label:'自指定建仓日期回溯'},{value:'manual',label:'手动设置历史高点'}];
  if(form.value.id&&!editingCalibration.value)return [{value:'keep',label:'保持当前最高水位线（推荐）'},...base];
  return base;
});
const peakModeLabel=computed(()=>peakOptions.value.find(o=>o.value===form.value.peakMode)?.label||'请选择');

const positionRuleOptions=computed(()=>{
  const list=state.value.rules.filter(r=>r.type!=='PORTFOLIO_DD').map(r=>({id:r.id,label:`${ruleName(r)} · ${RULE_NAMES[r.type]}${r.paused?'（已暂停）':''}`}));
  return [{id:'',label:form.value.id?'保持当前规则':'继承全局默认'},...list];
});
const selectedRuleLabel=computed(()=>positionRuleOptions.value.find(o=>o.id===form.value.ruleId)?.label||'继承全局默认');

const ruleTypeChoices=computed(()=>ruleForm.value.scopeLocked?RULE_TYPES.filter(t=>t!=='PORTFOLIO_DD'):RULE_TYPES);
const ruleScopeOptions=computed(()=>[{code:'',label:'全局默认 · 所有适用基金'},...held.value.map(p=>({code:p.code,label:`仅专属：${state.value.funds[p.code]?.name||p.code} (${p.code})`}))]);
const ruleScopeLabel=computed(()=>ruleScopeOptions.value.find(o=>o.code===ruleForm.value.code)?.label||'全局默认');
const ruleFormUnit=computed(()=>ruleForm.value.type==='FUND_DOWN_DAYS'?'个交易日':ruleForm.value.type==='TRAILING_STOP_RET'?'个百分点':ruleForm.value.type.startsWith('FIXED_')&&ruleForm.value.basis==='amount'?'元':'%');

function api(path,data){return new Promise((resolve,reject)=>uni.request({url:API_ORIGIN+'/api/'+path,method:data===undefined?'GET':'POST',header:{Authorization:'Bearer '+token.value,'Content-Type':'application/json'},data,success:r=>{if(r.statusCode===401){token.value='';uni.removeStorageSync('fundsentinel-token');}r.statusCode<300?resolve(r.data):reject(new Error(r.data.error||'操作失败'));},fail:()=>reject(new Error('连接失败，请检查域名配置'))}));}
async function act(fn){busy.value=true;try{await fn();}catch(e){notice(e.message);}finally{busy.value=false;}}
async function login(){await act(async()=>{const wxSession=await uni.login({provider:'weixin'}),session=await api('wechat-login',{code:wxSession.code});token.value=session.access_token;uni.setStorageSync('fundsentinel-token',token.value);uni.setStorageSync('fundsentinel-template',session.templateId);await refresh();});}
async function refresh(){try{state.value=await api('workspace');if(selected.value)selected.value=state.value.positions.find(p=>p.id===selected.value.id)||null;}catch(e){notice(e.message);}finally{uni.stopPullDownRefresh();}}
function logout(){token.value='';uni.removeStorageSync('fundsentinel-token');state.value=emptyWorkspace();}

function openNewPosition(){
  editingCalibration.value=false;
  form.value={id:'',code:'',shares:'',cost:'',peakMode:'today',manualBasis:'nav',manual:'',peakReturn:'',start:'',ruleId:''};
  formOpen.value=true;
}
function onFormCodeInput(){if(form.value.peakMode==='keep')form.value.peakMode='today';}
async function savePosition(){
  await act(async()=>{
    const f=form.value;
    const payload={
      id:f.id||undefined,code:f.code,holding:true,
      shares:Number(f.shares),cost:Number(f.cost),peakMode:f.peakMode,
      ruleId:f.ruleId||undefined,
      manualBasis:f.peakMode==='manual'?f.manualBasis:undefined,
      manual:f.peakMode==='manual'&&f.manualBasis==='nav'?Number(f.manual):undefined,
      peakReturn:f.peakMode==='manual'&&f.manualBasis==='return'?Number(f.peakReturn):undefined,
      start:f.peakMode==='date'&&f.start?f.start:undefined
    };
    state.value=await api('positions',payload);
    if(selected.value)selected.value=state.value.positions.find(p=>p.id===selected.value.id)||null;
    formOpen.value=false;notice('持仓已保存');
  });
}

function openRule(r,scopeCode){
  const locked=Boolean(scopeCode&&!r);
  const type=r?.type||'TRAILING_STOP_NAV';
  const preset=RULE_DEFAULTS[type];
  ruleForm.value={
    id:r?.id||'',
    name:r?ruleName(r):RULE_NAMES[type],
    description:r?ruleDescription(r):'',
    type,
    code:r?(r.code||''):(scopeCode||''),
    scopeLocked:locked||(Boolean(scopeCode&&r&&r.code===scopeCode)),
    threshold:String(r?r.threshold:preset.threshold),
    activation:String(r?r.activation:preset.activation),
    stopLoss:String(r?stopLossOf(r):DEFAULT_STOP_LOSS),
    step:String(r?r.step:preset.step),
    buffer:String(r?r.buffer:preset.buffer),
    window:String(r?r.window:252),
    historyYears:r?.historyYears??0,
    basis:r?.basis||'pct',
    label:r?.label||'',
    paused:Boolean(r?.paused)
  };
  ruleOpen.value=true;
}
function onRuleTypeChange(newType){
  ruleForm.value.type=newType;
  ruleForm.value.basis='pct';
  if(newType==='PORTFOLIO_DD')ruleForm.value.code='';
  if(!ruleForm.value.id){
    const preset=RULE_DEFAULTS[newType];
    ruleForm.value.name=RULE_NAMES[newType];
    ruleForm.value.threshold=String(preset.threshold);
    ruleForm.value.activation=String(preset.activation);
    ruleForm.value.stopLoss=newType.startsWith('TRAILING_')?String(DEFAULT_STOP_LOSS):'0';
    ruleForm.value.step=String(preset.step);
    ruleForm.value.buffer=String(preset.buffer);
  }
}
function onBasisChange(newBasis){
  ruleForm.value.basis=newBasis;
  if(!ruleForm.value.id){
    if(newBasis==='amount'){ruleForm.value.threshold='';ruleForm.value.step='';ruleForm.value.buffer='0';}
    else{const preset=RULE_DEFAULTS[ruleForm.value.type];ruleForm.value.threshold=String(preset.threshold);ruleForm.value.step=String(preset.step);ruleForm.value.buffer=String(preset.buffer);}
  }
}
async function saveRule(){
  await act(async()=>{
    const rf=ruleForm.value,dailyVol=rf.type==='FUND_DAILY_VOL',trailing=rf.type.startsWith('TRAILING_');
    state.value=await api('rules',{
      id:rf.id||undefined,
      name:rf.name.trim()||undefined,
      description:rf.description.trim()||undefined,
      code:rf.type==='PORTFOLIO_DD'?null:(rf.code||null),
      type:rf.type,
      threshold:Number(rf.threshold),
      activation:trailing?Number(rf.activation):0,
      stopLoss:trailing?Number(rf.stopLoss):undefined,
      step:dailyVol?1:Number(rf.step),
      buffer:dailyVol?0:Number(rf.buffer),
      window:rf.type==='FUND_STAGE_DD'?Number(rf.window):252,
      historyYears:rf.type==='FUND_HIST_MDD'?rf.historyYears:0,
      basis:rf.type.startsWith('FIXED_')?rf.basis:'pct',
      label:rf.label.trim(),
      paused:rf.paused
    });
    ruleOpen.value=false;notice(rf.id?'规则已更新':'规则已创建');
  });
}
async function toggleRule(r){await act(async()=>{state.value=await api('rules',{...r,paused:!r.paused});});}
function deleteRule(r){
  uni.showModal({title:'删除规则',content:`确定删除规则「${ruleName(r)}」？`,success:async res=>{
    if(res.confirm)await act(async()=>{state.value=await api('remove-rule',{id:r.id});notice('规则已删除');});
  }});
}

async function subscribe(){const id=uni.getStorageSync('fundsentinel-template');if(!id)return notice('尚未配置订阅模板');uni.requestSubscribeMessage({tmplIds:[id],success:async result=>{if(result[id]==='accept')await act(async()=>{state.value=await api('wechat-subscribe',{});notice('本次订阅授权已记录');});else notice('未授予订阅权限');},fail:()=>notice('订阅授权失败')});}
async function scan(){await act(async()=>{const selection=await uni.chooseImage({count:1,sizeType:['original']}),source=selection.tempFilePaths[0];let output=source,size=Infinity;for(let quality=85;quality>=25;quality-=10){const compressed=await uni.compressImage({src:source,quality,compressedWidth:1280});output=compressed.tempFilePath;size=(await uni.getFileInfo({filePath:output})).size;if(size<500000)break;}if(size>=500000)throw new Error('图片过长，请分段截图');const image=await new Promise((resolve,reject)=>wx.getFileSystemManager().readFile({filePath:output,encoding:'base64',success:r=>resolve('data:image/jpeg;base64,'+r.data),fail:reject}));const result=await api('ocr-preview',{image});ocrRecords.value=result.records;});}
function confirmOcr(r){editingCalibration.value=false;form.value={id:'',code:r.fund_code||'',shares:r.holding_shares||'',cost:r.cost_unit||'',peakMode:'today',manualBasis:'nav',manual:'',peakReturn:'',start:'',ruleId:''};ocrRecords.value=[];formOpen.value=true;}
function editPosition(){const p=selected.value;editingCalibration.value=Boolean(p.needsCalibration);form.value={id:p.id,code:p.code,shares:String(p.shares),cost:String(p.cost),peakMode:p.needsCalibration?'today':'keep',manualBasis:'nav',manual:'',peakReturn:'',start:'',ruleId:''};formOpen.value=true;}
async function resetHwm(){uni.showModal({title:'重置水位线',content:'将最高水位线重置为最新确认净值，重新开始本轮监控？',success:async r=>{if(r.confirm)await act(async()=>{state.value=await api('reset-hwm',{id:selected.value.id});selected.value=state.value.positions.find(p=>p.id===selected.value.id);await drawCharts();});}});}
function deletePosition(){
  const p=selected.value,name=state.value.funds[p.code]?.name||p.code;
  uni.showModal({title:'删除基金',content:`从工作区删除 ${name}？其持仓记录与触发状态将一并移除。`,success:async r=>{
    if(r.confirm)await act(async()=>{state.value=await api('remove-position',{id:p.id});selected.value=null;page.value='dashboard';notice('持仓已删除');});
  }});
}
async function showDetail(p){selected.value=p;page.value='detail';await drawCharts();}
async function drawCharts(){await nextTick();if(!selected.value)return;const history=state.value.funds[selected.value.code].history;for(const [id,field]of [['unitChart','nav'],['adjChart','adj']]){const values=history.map(p=>p[field]).filter(v=>v!==null);if(!values.length)continue;const context=uni.createCanvasContext(id),width=300,height=130,min=Math.min(...values),max=Math.max(...values),range=max-min||1;context.setStrokeStyle(field==='nav'?'#3c8864':'#9a86bb');context.setLineWidth(2);context.beginPath();values.forEach((v,i)=>{const x=10+i/(values.length-1||1)*(width-20),y=10+(max-v)/range*(height-20);i?context.lineTo(x,y):context.moveTo(x,y);});context.stroke();context.draw();}}
onPullDownRefresh(refresh);if(token.value)refresh();
</script>

<style scoped>
.page{padding:22px 17px 35px;font-size:13px}.mast{display:flex;justify-content:space-between;align-items:center;margin-bottom:24px}.wordmark{font-size:23px;font-weight:600}.version{font-size:10px;color:#95a68a;letter-spacing:1px}.tabs{display:flex;justify-content:space-between;margin-bottom:23px;font-size:12px;color:#8d9d80}.tabs text{padding:8px 0}.tabs .active{color:#446d35;border-bottom:2px solid #446d35}.hero{background:#244c33;color:#dce9d0;border-radius:13px;padding:25px;display:flex;flex-direction:column;gap:18px}.hero>text:first-child,.hero>text:last-child{font-size:11px;color:#b3c6a2}.total{font-size:35px}.actions{display:flex;gap:8px;margin:17px 0}.actions button{flex:1;font-size:12px;background:white;color:#628051}.card{background:white;padding:21px;border-radius:11px;border:1px solid #e3eadb;margin:15px 0;display:flex;flex-direction:column;gap:12px}.row{display:flex;justify-content:space-between;align-items:center;gap:13px;font-size:12px}.row .fund{font-size:14px;font-weight:500}.tag{font-size:10px;padding:2px 8px;border-radius:4px;background:#eef4ea;color:#446d35;flex-shrink:0}.desc{font-size:12px;color:#4a6047;line-height:1.6}.muted{font-size:11px;line-height:1.8;color:#88977e}.up{color:#c56853}.down{color:#4c8b6e}.bar{height:4px;background:#eef2e7;border-radius:5px;margin-top:-4px;overflow:hidden}.bar>view{height:100%;background:#b1c697}.purple>view{background:#c1add5}.title{font-size:17px;font-weight:500;line-height:1.5}.disclaimer{display:block;font-size:10px;line-height:2;color:#a8b29e;margin-top:25px}.primary{background:#305e3c;color:white;margin-top:12px;width:100%}.overlay{position:fixed;inset:0;background:#14251e99;display:flex;align-items:center;justify-content:center;padding:16px;z-index:10}.sheet{max-height:86vh;overflow:auto;box-sizing:border-box;width:100%;background:white;border-radius:14px;padding:22px;display:flex;flex-direction:column;gap:13px}.sheet input,.picker,.textarea{background:#f6f8f2;border:1px solid #e2e9d8;border-radius:5px;padding:11px;min-height:22px;font-size:13px;width:100%;box-sizing:border-box}.textarea{min-height:66px}.warning{font-size:11px;color:#b28b4c;background:#fff8e8;padding:10px 12px;line-height:1.7;border-radius:5px}.preview{display:flex;flex-direction:column;gap:10px;border-bottom:1px solid #e2e9d8;padding-bottom:12px}.chart{width:300px;height:130px;max-width:100%}.login{padding:28px 21px}.card button{font-size:12px;background:#edf3e6;color:#64824f}.row-actions{display:flex;gap:8px;margin-top:4px}.row-actions button{flex:1}.danger-btn{background:#fdf2f0!important;color:#c35a4b!important}.strategy-item{padding:10px 0;border-bottom:1px solid #eef2e8;display:flex;flex-direction:column;gap:4px}.strategy-item:last-child{border-bottom:0;padding-bottom:0}
</style>
