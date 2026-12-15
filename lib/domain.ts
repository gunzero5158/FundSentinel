import packageMetadata from '../package.json';
import {RULE_DEFAULTS} from './rule-defaults';
export const VERSION = packageMetadata.version;
export const DISCLAIMER = '本工具仅基于公开历史净值及用户自行录入的数据提供客观指标计算与阈值通知，不构成任何投资建议。';
export type Point = {date: string; nav: number; acc: number; adj: number | null; daily: number | null; dividend: string};
export type FundStats = {reliable:boolean;stageDD:number;mdd:number;histDD:number;ratio:number;downDays:number;daily:number;peak:number};
// Full-history metrics precomputed once per NAV update, so reads need only a short tail of raw points.
export type FundDigest = {fetchedAt:string;lastDate:string;reliable:boolean;daily:number;downDays:number;years:Record<string,{mdd:number;histDD:number;peak:number}>;stage:Record<string,number>;chart:Point[]};
export type Fund = {code: string; name: string; type: string; source: string; history: Point[]; adjustmentReliable: boolean; fetchedAt: string; summaries?:Record<string,FundStats>; stats?:FundDigest; partial?:boolean};
export type Position = {id: string; code: string; holding: boolean; ruleBindings?: Record<string,string>; shares: number; cost: number; hwm: number; hwmDate: string; addedAt: string; lastEvaluated?: string; needsCalibration: boolean};
export const RULE_TYPES = ['TRAILING_STOP_NAV','TRAILING_STOP_RET','TRAILING_STOP_PROFIT','FIXED_TAKE_PROFIT','FIXED_STOP_LOSS','PORTFOLIO_DD','FUND_STAGE_DD','FUND_HIST_MDD','FUND_DAILY_VOL','FUND_DOWN_DAYS'] as const;
export type RuleType = typeof RULE_TYPES[number];
export const RULE_NAMES: Record<RuleType,string> = {
  TRAILING_STOP_NAV: '最高净值相对回撤', TRAILING_STOP_RET: '最高收益率回落百分点', TRAILING_STOP_PROFIT: '纯浮盈回吐比例',
  FIXED_TAKE_PROFIT: '累计收益阈值', FIXED_STOP_LOSS: '累计亏损阈值', PORTFOLIO_DD: '组合高点回撤',
  FUND_STAGE_DD: '基金阶段高点回撤', FUND_HIST_MDD: '历史最大回撤比例', FUND_DAILY_VOL: '单日复权波动', FUND_DOWN_DAYS: '连续下跌交易日',
};
export type Rule = {id: string; priority?: number; name?: string; description?: string; code: string | null; type: RuleType; threshold: number; activation: number; stopLoss?: number; step: number; buffer: number; window: number; historyYears?:0|3|5; basis: 'pct'|'amount'; label: string; paused: boolean};
export function ruleName(r: Rule): string { return r.name?.trim() || RULE_NAMES[r.type] || '未命名规则'; }
export function ruleDescription(r: Rule): string { return r.description?.trim() || ''; }
// A trailing stop stays silent until its activation gain, so a position that only ever falls needs a floor on loss from cost.
// Rules saved before the parameter existed get the default; 0 turns it off.
export const DEFAULT_STOP_LOSS = 8;
export const STOP_LOSS_TITLE = '本金止损线';
export function stopLossOf(r: Rule): number { return r.type.startsWith('TRAILING_STOP_') ? r.stopLoss ?? DEFAULT_STOP_LOSS : 0; }
export type RuleState = {status: 'ARMED'|'TRIGGERED'; value?: number; date?: string; evaluated?: string};
export type Alert = {id: string; code: string; ruleId: string; date: string; title: string; value: number; threshold: number; label: string; escalation: boolean; read: boolean; seq?: number};
export type Channel = {id: string; kind: 'bark'|'wecom'|'feishu'|'dingtalk'|'pushplus'|'serverchan'|'wechat'|'wechatOfficial'; endpoint: string; enabled: boolean; remaining?:number; cursor?:number};
export type Delivery = {id: string; channelId: string; alertIds: string[]; status: 'pending'|'sent'|'failed'; attempts: number; error?: string};
export type Workspace = {revision: number; positions: Position[]; rules: Rule[]; states: Record<string,RuleState>; alerts: Alert[]; funds: Record<string,Fund>; portfolioHwm: number; portfolioSignature: string; channels: Channel[]; deliveries: Delivery[]; lastSync?: string; syncErrors: string[]; demo: boolean;ocrUsage?:{date:string;count:number};alertSeq?:number;officialNonce?:string;deliveryLease?:{owner:string;expires:number}};
export function emptyWorkspace(): Workspace {
  return {revision:0,positions:[],rules:defaultRules(),states:{},alerts:[],funds:{},portfolioHwm:0,portfolioSignature:'',channels:[],deliveries:[],syncErrors:[],demo:false};
}
export function defaultRules(): Rule[] {
  return [
    {
      id: 'default-0',
      name: '全局默认移动止盈线',
      description: '系统基线策略。当基金最高浮盈曾达到 5% 时开启监控，自最高点回跌达 5% 触发报警，防范利润大幅回吐；持仓亏损达到 8% 时另发本金止损提醒。所有未单独配置专属规则的基金均默认继承此规则。',
      code: null,
      type: 'TRAILING_STOP_NAV',
      threshold: 5,
      activation: 5,
      stopLoss: DEFAULT_STOP_LOSS,
      step: 2,
      buffer: 1,
      window: 252,
      basis: 'pct',
      label: '全局基线',
      paused: false
    }
  ];
}
// Monotonic sequence lets each channel keep a cursor instead of remembering every alert id it has covered.
// One alert per rule, target and NAV date: re-evaluating after an edit must not repeat it.
export function addAlert(w: Workspace,alert: Omit<Alert,'seq'>){if(w.alerts.some(a=>a.id===alert.id))return;w.alertSeq=(w.alertSeq??0)+1;w.alerts.push({...alert,seq:w.alertSeq});}
export function latest(f: Fund): Point { if(!f.history.length) throw new Error('基金缺少有效净值'); return f.history[f.history.length-1]; }
export function positionMetrics(p: Position,f: Fund) {
  const t=latest(f), prev=f.history.at(-2), hwm=Math.max(p.hwm,t.nav), ret=p.cost>0?(t.nav/p.cost-1)*100:0;
  return {nav:t.nav,date:t.date,market:p.shares*t.nav,cost:p.shares*p.cost,profit:p.shares*(t.nav-p.cost),ret,hwm,
    hwmReturn:p.cost>0?(hwm/p.cost-1)*100:0,ddNav:(hwm-t.nav)/hwm*100,ddRet:p.cost>0?(hwm-t.nav)/p.cost*100:0,
    ddProfit:hwm>p.cost?(hwm-t.nav)/(hwm-p.cost)*100:0,today:prev?p.shares*(t.nav-prev.nav):null};
}
export const DIGEST_WINDOWS=[60,252,1260];
export const freshDigest=(f: Fund)=>f.stats&&f.stats.fetchedAt===f.fetchedAt&&f.stats.lastDate===f.history.at(-1)?.date?f.stats:undefined;
export function digest(f: Fund):FundDigest {
  const step=Math.max(1,Math.ceil(f.history.length/398)),base=computeMetrics(f,252,0);
  return {fetchedAt:f.fetchedAt,lastDate:latest(f).date,reliable:base.reliable,daily:base.daily,downDays:base.downDays,
    years:Object.fromEntries([0,3,5].map(y=>{const m=computeMetrics(f,252,y);return [y,{mdd:m.mdd,histDD:m.histDD,peak:m.peak}];})),
    stage:Object.fromEntries(DIGEST_WINDOWS.map(w=>[w,computeMetrics(f,w,0).stageDD])),
    // Chart transport keeps every step-th point and the latest two daily points.
    chart:f.history.filter((_,i)=>i%step===0||i>=f.history.length-2)};
}
export function fundMetrics(f: Fund,window=252,historyYears=0):FundStats {
  if(f.summaries?.[`${window}:${historyYears}`])return f.summaries[`${window}:${historyYears}`];
  const d=freshDigest(f),y=d?.years[historyYears];
  if(!d||!y)return computeMetrics(f,window,historyYears);
  if(!d.reliable)return {reliable:false,stageDD:0,mdd:0,histDD:0,ratio:0,downDays:0,daily:0,peak:0};
  // Uncommon windows use the tail, which the loader sizes to cover the largest rule window.
  let stageDD=d.stage[window];
  if(stageDD===undefined){const values=f.history.map(p=>p.adj!),cur=values.at(-1)!,peak=Math.max(...values.slice(-Math.max(1,window)));stageDD=(peak-cur)/peak*100;}
  return {reliable:true,stageDD,mdd:y.mdd,histDD:y.histDD,ratio:y.mdd>0?y.histDD/y.mdd*100:0,downDays:d.downDays,daily:d.daily,peak:y.peak};
}
function computeMetrics(f: Fund,window: number,historyYears: number):FundStats {
  const reliable=f.adjustmentReliable && f.history.length>0 && f.history.every(p=>p.adj!==null), points=f.history;
  if(!reliable) return {reliable:false,stageDD:0,mdd:0,histDD:0,ratio:0,downDays:0,daily:0,peak:0};
  const values=points.map(p=>p.adj!), cur=values.at(-1)!;
  const start=new Date(points.at(-1)!.date);start.setUTCFullYear(start.getUTCFullYear()-historyYears);
  const histValues=historyYears?points.filter(p=>p.date>=start.toISOString().slice(0,10)).map(p=>p.adj!):values;
  const before=histValues.slice(0,-1),historical=before.length?before:histValues;
  let peak=historical[0],mdd=0;
  for(const v of historical){peak=Math.max(peak,v);mdd=Math.max(mdd,(peak-v)/peak*100);}
  const histPeak=Math.max(...histValues), stagePeak=Math.max(...values.slice(-Math.max(1,window)));
  let downDays=0;for(let i=values.length-1;i>0 && values[i]<values[i-1];i--)downDays++;
  const histDD=(histPeak-cur)/histPeak*100;
  return {reliable:true,stageDD:(stagePeak-cur)/stagePeak*100,mdd,histDD,ratio:mdd>0?histDD/mdd*100:0,downDays,daily:values.length>1?(cur/values.at(-2)!-1)*100:0,peak:histPeak};
}
export function ruleDimension(type:RuleType):string { return type.startsWith('TRAILING_STOP_')?'TRAILING_STOP':type; }
export function effectiveRules(w: Workspace,code: string): Rule[] {
  const chosen=new Map<string,Rule>();
  const sorted=[...w.rules].sort((a,b)=>(a.priority??0)-(b.priority??0)||a.id.localeCompare(b.id));
  for(const scope of [null,code])for(const r of sorted)if(r.code===scope&&r.type!=='PORTFOLIO_DD')chosen.set(ruleDimension(r.type),r);
  const bindings=w.positions.find(p=>p.code===code)?.ruleBindings??{};
  for(const [dimension,id] of Object.entries(bindings)){const r=w.rules.find(r=>r.id===id);if(r&&r.type!=='PORTFOLIO_DD'&&ruleDimension(r.type)===dimension)chosen.set(dimension,r);}
  return [...chosen.values()];
}
export function applyRule(w:Workspace,id:string,codes:string[]) {
  const rule=w.rules.find(r=>r.id===id);if(!rule||rule.type==='PORTFOLIO_DD')throw new Error('请选择有效的基金规则');
  if(codes.some(code=>!w.positions.some(p=>p.code===code&&p.holding)))throw new Error('应用范围包含不存在的持仓');
  for(const p of w.positions.filter(p=>codes.includes(p.code))){
    p.ruleBindings={...p.ruleBindings,[ruleDimension(rule.type)]:id};
    for(const r of w.rules.filter(r=>ruleDimension(r.type)===ruleDimension(rule.type))){delete w.states[r.id+':'+p.id];delete w.states[r.id+':stop:'+p.id];}
  }
}
export function ruleValue(r: Rule,p: Position,f: Fund): number | null {
  const m=positionMetrics(p,f);
  const since=f.history.filter(point=>point.date>=p.addedAt);
  const fm=r.type==='FUND_STAGE_DD'&&r.window===0?(f.summaries?.sinceAdded??fundMetrics({...f,history:since,summaries:undefined,stats:undefined},1_000_000)):fundMetrics(f,r.window,r.historyYears??0);
  if(r.type.startsWith('FUND_')){
    if(!fm.reliable) return null;
    return {FUND_STAGE_DD:fm.stageDD,FUND_HIST_MDD:fm.mdd>0?fm.ratio:null,FUND_DAILY_VOL:Math.abs(fm.daily),FUND_DOWN_DAYS:fm.downDays}[r.type as 'FUND_STAGE_DD'];
  }
  if(!p.holding || p.needsCalibration) return null;
  if(['TRAILING_STOP_NAV','TRAILING_STOP_RET','TRAILING_STOP_PROFIT'].includes(r.type) && (m.hwmReturn<r.activation || m.hwm<=p.cost)) return null;
  switch(r.type){
    case 'TRAILING_STOP_NAV': return m.ddNav;
    case 'TRAILING_STOP_RET': return m.ddRet;
    case 'TRAILING_STOP_PROFIT': return m.ddProfit;
    case 'FIXED_TAKE_PROFIT': return r.basis==='amount'?m.profit:m.ret;
    case 'FIXED_STOP_LOSS': return r.basis==='amount'?-m.profit:-m.ret;
    default:return null;
  }
}
export function transition(s: RuleState | undefined,r: Rule,value: number,date: string): {state:RuleState;notify:boolean;escalation:boolean} {
  const old=s??{status:'ARMED'};
  if(r.paused || (old.evaluated && date<=old.evaluated))return {state:old,notify:false,escalation:false};
  // A daily move is an event, not a level: each day past the threshold alerts on its own.
  if(r.type==='FUND_DAILY_VOL')return value+1e-9>=r.threshold?{state:{status:'TRIGGERED',value,date,evaluated:date},notify:true,escalation:false}:{state:{status:'ARMED',evaluated:date},notify:false,escalation:false};
  const next={...old,evaluated:date};
  if(value<r.threshold-r.buffer)return {state:{status:'ARMED',evaluated:date},notify:false,escalation:false};
  const escalation=old.status==='TRIGGERED';
  if(value+1e-9>=r.threshold && (!escalation || value+1e-9>=(old.value??r.threshold)+r.step))
    return {state:{status:'TRIGGERED',value,date,evaluated:date},notify:true,escalation};
  return {state:next,notify:false,escalation:false};
}
// Corporate actions the position has not been evaluated past; lastEvaluated is the cursor and must survive re-evaluation.
export const pendingActions=(p: Position,f: Fund)=>f.history.filter(x=>x.dividend && x.date>(p.lastEvaluated??'') && x.date>=p.addedAt);
export function resetWatermark(w:Workspace,p:Position):boolean {
  const f=w.funds[p.code];
  if(p.needsCalibration || pendingActions(p,f).length)return false;
  const t=latest(f);
  p.hwm=t.nav;
  p.hwmDate=t.date;
  // Keep the observation start and the evaluation cursor for independent rules.
  for(const r of w.rules)if(r.type.startsWith('TRAILING_STOP_'))delete w.states[`${r.id}:${p.id}`];
  return true;
}

export function activeStop(rules:Rule[]){
  const fixed=rules.find(r=>r.type==='FIXED_STOP_LOSS'&&!r.paused);
  if(fixed)return {rule:fixed,threshold:fixed.threshold,unit:fixed.basis==='amount'?'元':'%',builtIn:false};
  const trailing=rules.find(r=>!r.paused&&stopLossOf(r)>0);
  if(trailing)return {rule:trailing,threshold:stopLossOf(trailing),unit:'%',builtIn:true};
}

export function stopSummary(p:Position,rules:Rule[]){
  if(p.needsCalibration)return '本金止损暂停，需先校准成本和份额';
  const stop=activeStop(rules);
  return stop?`${stop.builtIn?'移动止盈内置止损':'固定止损'} · 持仓亏损 ≥ ${stop.threshold}${stop.unit} 时提醒`:'未启用本金止损提醒';
}
// force re-runs the current NAV date after a rule or position change; rule states keep it idempotent.
export function evaluate(w: Workspace,force=false): Workspace {
  for(const p of w.positions){
    const f=w.funds[p.code];if(!f)continue;
    const t=latest(f);if(!force && p.lastEvaluated && p.lastEvaluated>=t.date)continue;
    // Any missed corporate action since the previous evaluation invalidates the personal cost basis.
    const actions=pendingActions(p,f);
    if(p.holding && actions.length){
      p.needsCalibration=true;
      for(const a of actions){const id=`corporate:${p.id}:${a.date}`;if(!w.alerts.some(x=>x.id===id))addAlert(w,{id,code:p.code,ruleId:'corporate',date:a.date,title:'分红除权校准提醒：请确认份额与成本',value:0,threshold:0,label:a.dividend,escalation:false,read:false});}
    }
    if(!p.needsCalibration){
      for(const point of f.history){
        if(point.date<p.addedAt || point.date<p.hwmDate || point.date<=(p.lastEvaluated??''))continue;
        if(point.nav>p.hwm){p.hwm=point.nav;p.hwmDate=point.date;}
      }
      // New positions can already have today's cursor when initialized at cost.
      if(t.nav>p.hwm){p.hwm=t.nav;p.hwmDate=t.date;}
    }
    const rules=effectiveRules(w,p.code);
    const floor=activeStop(rules);
    for(const r of rules){
      if(r.type.startsWith('TRAILING_STOP_')&&!floor?.builtIn)delete w.states[`${r.id}:stop:${p.id}`];
      if(floor?.builtIn && floor.rule===r && p.holding && !p.needsCalibration && p.cost>0){
        const stop=floor.threshold;
        const {step,buffer}=RULE_DEFAULTS.FIXED_STOP_LOSS,loss=-positionMetrics(p,f).ret;
        const key=`${r.id}:stop:${p.id}`,next=transition(w.states[key],{...r,threshold:stop,step,buffer:Math.min(buffer,stop/2)},loss,t.date);w.states[key]=next.state;
        if(next.notify)addAlert(w,{id:`${key}:${t.date}`,code:p.code,ruleId:r.id,date:t.date,title:STOP_LOSS_TITLE,value:loss,threshold:stop,label:r.label,escalation:next.escalation,read:false});
      }
      const value=ruleValue(r,p,f);if(value===null)continue;
      const key=`${r.id}:${p.id}`,next=transition(w.states[key],r,value,t.date);w.states[key]=next.state;
      if(next.notify)addAlert(w,{id:`${key}:${t.date}`,code:p.code,ruleId:r.id,date:t.date,title:RULE_NAMES[r.type],value,threshold:r.threshold,label:r.label,escalation:next.escalation,read:false});
    }
    p.lastEvaluated=t.date;
  }
  const held=w.positions.filter(p=>p.holding && w.funds[p.code]);
  const signature=held.map(p=>`${p.id}:${p.shares}:${p.cost}`).sort().join('|');
  const market=held.reduce((sum,p)=>sum+positionMetrics(p,w.funds[p.code]).market,0);
  // A contribution/withdrawal changes the base; never interpret it as market drawdown.
  if(signature!==w.portfolioSignature){w.portfolioHwm=market;w.portfolioSignature=signature;for(const r of w.rules.filter(r=>r.type==='PORTFOLIO_DD'))delete w.states[`${r.id}:portfolio`];}
  // QDII/FOF confirm a day or more later than domestic funds, so a common NAV date may never occur.
  // Use each fund's latest NAV and key the evaluation by the earliest of them: the portfolio is
  // re-evaluated once every holding has advanced, and never twice for the same set of NAVs.
  const date=held.map(p=>latest(w.funds[p.code]).date).sort()[0];
  if(held.length && !held.some(p=>p.needsCalibration)){
    w.portfolioHwm=Math.max(w.portfolioHwm,market);
    for(const r of w.rules.filter(r=>r.type==='PORTFOLIO_DD')){
      const value=w.portfolioHwm>0?(w.portfolioHwm-market)/w.portfolioHwm*100:0;
      const key=`${r.id}:portfolio`,next=transition(w.states[key],r,value,date);w.states[key]=next.state;
      if(next.notify)addAlert(w,{id:`${key}:${date}`,code:'portfolio',ruleId:r.id,date,title:RULE_NAMES.PORTFOLIO_DD,value,threshold:r.threshold,label:r.label,escalation:next.escalation,read:false});
    }
  }
  return w;
}
