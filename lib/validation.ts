import {z} from 'zod';
import {RULE_TYPES} from './domain';
const ruleBaseSchema=z.object({id:z.string().max(80).optional(),name:z.string().max(40).optional(),description:z.string().max(300).optional(),code:z.string().regex(/^\d{6}$/).nullable(),type:z.enum(RULE_TYPES),threshold:z.number().positive().max(1e10),activation:z.number().min(0).max(10000),stopLoss:z.number().min(0).max(100).optional(),step:z.number().positive().max(1e10),buffer:z.number().min(0).max(10000),window:z.number().int().min(0).max(10000),historyYears:z.union([z.literal(0),z.literal(3),z.literal(5)]).default(0),basis:z.enum(['pct','amount']),label:z.string().max(15).optional().default(''),paused:z.boolean()});
function validateRuleParams(r:{type:string;threshold:number;step:number;buffer:number},ctx:z.RefinementCtx){if(r.buffer>=r.threshold)ctx.addIssue({code:'custom',message:'复位缓冲必须小于触发阈值'});if(r.type==='FUND_DOWN_DAYS'&&![r.threshold,r.step,r.buffer].every(Number.isInteger))ctx.addIssue({code:'custom',message:'连续下跌规则的参数必须为整数交易日'});}
export const ruleSchema=ruleBaseSchema.superRefine(validateRuleParams);
const importedRuleSchema=ruleBaseSchema.extend({id:z.string().min(1).max(80),priority:z.number().optional()}).superRefine(validateRuleParams);
const importedPositionSchema=z.object({
  id:z.string().min(1).max(80),
  code:z.string().regex(/^\d{6}$/),
  holding:z.boolean(),
  shares:z.number().min(0).max(1e12),
  cost:z.number().min(0).max(1e8),
  hwm:z.number().min(0).max(1e8),
  hwmDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  addedAt:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lastEvaluated:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  needsCalibration:z.boolean().optional().default(false),
  ruleBindings:z.record(z.string().max(40),z.string().max(80)).optional(),
}).superRefine((p,ctx)=>{
  if(p.holding&&(!(p.shares>0)||!(p.cost>0)||!(p.hwm>0)))ctx.addIssue({code:'custom',message:`持仓基金 ${p.code} 的份额、成本与高水位线必须大于 0`});
});
export const workspaceImportSchema=z.object({
  positions:z.array(importedPositionSchema).max(200),
  rules:z.array(importedRuleSchema).max(200),
  states:z.record(z.string().max(180),z.object({
    status:z.enum(['ARMED','TRIGGERED']),
    value:z.number().optional(),
    date:z.string().max(20).optional(),
    evaluated:z.string().max(20).optional(),
  })).optional().default({}),
  alerts:z.array(z.object({
    id:z.string().max(160),
    code:z.string().max(20),
    ruleId:z.string().max(80),
    date:z.string().max(20),
    title:z.string().max(100),
    value:z.number(),
    threshold:z.number(),
    label:z.string().max(40).optional().default(''),
    escalation:z.boolean().optional().default(false),
    read:z.boolean().optional().default(true),
    seq:z.number().int().nonnegative().optional(),
  })).max(500).optional().default([]),
  portfolioHwm:z.number().min(0).optional().default(0),
  portfolioSignature:z.string().max(10000).optional().default(''),
  funds:z.record(z.string().max(16),z.unknown()).optional().default({}),
}).superRefine((w,ctx)=>{
  const seen=new Set<string>();
  for(const p of w.positions){
    if(seen.has(p.code))ctx.addIssue({code:'custom',message:`导入备份中包含重复基金代码 ${p.code}`});
    seen.add(p.code);
  }
});
export const positionSchema=z.object({id:z.string().max(80).optional(),code:z.string().regex(/^\d{6}$/),ruleId:z.string().max(80).optional(),holding:z.boolean(),shares:z.number().positive().max(1e12).optional(),cost:z.number().positive().max(1e8).optional(),peakMode:z.enum(['auto','cost','60','today','manual','date','keep']).default('today'),start:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),manualBasis:z.enum(['nav','return']).default('nav'),manual:z.number().positive().optional(),currentReturn:z.number().optional(),currentProfit:z.number().optional(),peakReturn:z.number().max(100000).optional()}).superRefine((v,ctx)=>{if(v.holding&&(!v.shares||!v.cost))ctx.addIssue({code:'custom',message:'持仓必须填写正数份额与成本单价'});if(v.peakMode==='date'){
 if(!v.start)ctx.addIssue({code:'custom',message:'请选择建仓日期'});
 else {const date=new Date(v.start+'T00:00:00Z');if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==v.start||v.start>new Date(Date.now()+8*3600000).toISOString().slice(0,10))ctx.addIssue({code:'custom',message:'建仓日期必须为真实且不晚于今天的日期'});}
 }if(v.peakMode==='manual'){if(v.manualBasis==='nav'&&v.manual===undefined)ctx.addIssue({code:'custom',message:'请输入历史最高净值'});if(v.manualBasis==='return'&&(v.peakReturn===undefined||!v.cost))ctx.addIssue({code:'custom',message:'请输入最高浮盈率及正数成本单价'});if(v.manual!==undefined&&v.peakReturn!==undefined)ctx.addIssue({code:'custom',message:'最高净值和最高浮盈率只能选择一种输入'});}
 if(v.peakMode==='keep'&&!v.id)ctx.addIssue({code:'custom',message:'新持仓不能保持旧水位线'});
 if(v.peakReturn!==undefined&&v.peakReturn<0)ctx.addIssue({code:'custom',message:'最高浮盈率不能为负数'});});
export const OCR_ERROR='未识别到完整有效持仓信息（缺少成本价、持仓份额/金额或盈亏数据），请上传包含完整持仓明细的截图';
export type OcrRecord={fund_code:string|null;fund_name:string|null;cost_unit:number|null;holding_shares:number|null;holding_amount:number|null;holding_profit:number|null;holding_return_pct:number|null;total_cost:number|null;is_valid:boolean;error_message:string|null};
export function validateOcr(value:unknown):OcrRecord[] {
  if(!Array.isArray(value)||!value.length||value.length>60)throw new Error('未识别到有效基金持仓记录');
  return value.map(raw=>{
    const r=(raw && typeof raw==='object'?raw:{}) as Record<string,unknown>;
    const number=(key:string)=>{const v=r[key];return typeof v==='number'&&Number.isFinite(v)?v:null;};
    const code=typeof r.fund_code==='string'&&/^\d{6}$/.test(r.fund_code)?r.fund_code:null;
    const name=typeof r.fund_name==='string'&&r.fund_name.trim()?r.fund_name.slice(0,100):null;
    const cost=number('cost_unit'),shares=number('holding_shares'),amount=number('holding_amount'),profit=number('holding_profit'),ret=number('holding_return_pct'),total=number('total_cost');
    const valid=!!(code||name) && cost!==null&&cost>0 && ((shares!==null&&shares>0)||(amount!==null&&amount>0)||(total!==null&&total>0)) && (profit!==null||ret!==null);
    return {fund_code:code,fund_name:name,cost_unit:cost,holding_shares:shares,holding_amount:amount,holding_profit:profit,holding_return_pct:ret,total_cost:total,is_valid:valid,error_message:valid?null:OCR_ERROR};
  });
}
