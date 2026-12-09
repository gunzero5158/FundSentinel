import {defaultRules,evaluate,Fund,Point,Position,Rule,Workspace} from './domain';
import {armChannel} from './notifications';
import {workspaceImportSchema} from './validation';

function isValidFallbackFund(raw:unknown,code:string):raw is Fund{
  if(!raw||typeof raw!=='object')return false;
  const f=raw as Record<string,unknown>;
  if(!Array.isArray(f.history)||!f.history.length)return false;
  const last=f.history[f.history.length-1] as Partial<Point>|undefined;
  return Boolean(last&&typeof last.date==='string'&&typeof last.nav==='number'&&Number.isFinite(last.nav)&&last.nav>0);
}

function normalizeFallbackFund(raw:Fund,code:string):Fund{
  return {
    code:raw.code||code,
    name:typeof raw.name==='string'&&raw.name.trim()?raw.name:code,
    type:typeof raw.type==='string'&&raw.type.trim()?raw.type:'未知类型',
    source:typeof raw.source==='string'&&raw.source.trim()?raw.source:'备份快照（待同步）',
    history:raw.history,
    adjustmentReliable:Boolean(raw.adjustmentReliable),
    fetchedAt:typeof raw.fetchedAt==='string'&&raw.fetchedAt?raw.fetchedAt:new Date().toISOString(),
  };
}

// Merge an exported workspace backup into the current user workspace while keeping local notification credentials intact.
export async function mergeImportedWorkspace(
  current:Workspace,
  raw:unknown,
  fetchMissingFund:(code:string)=>Promise<Fund>
):Promise<Workspace>{
  const parsed=workspaceImportSchema.parse(raw);
  const rules:Rule[]=parsed.rules.length?parsed.rules:defaultRules();
  const validRuleIds=new Set(rules.map(r=>r.id));

  const positions:Position[]=parsed.positions.map(p=>{
    const cleanedBindings=p.ruleBindings
      ?Object.fromEntries(Object.entries(p.ruleBindings).filter(([,ruleId])=>validRuleIds.has(ruleId)))
      :undefined;
    return {
      ...p,
      ruleBindings:cleanedBindings&&Object.keys(cleanedBindings).length?cleanedBindings:undefined,
    };
  });
  const validPositionIds=new Set(positions.map(p=>p.id));

  const states:Workspace['states']={};
  for(const [key,state] of Object.entries(parsed.states)){
    const parts=key.split(':');
    const ruleId=parts[0];
    const targetId=parts[parts.length-1];
    if(validRuleIds.has(ruleId)&&(targetId==='portfolio'||validPositionIds.has(targetId))){
      states[key]=state;
    }
  }

  const funds:Record<string,Fund>={};
  const syncErrors:string[]=[];
  const codes=[...new Set(positions.map(p=>p.code))];
  for(let i=0;i<codes.length;i+=4){
    await Promise.all(codes.slice(i,i+4).map(async code=>{
      const existing=current.funds[code];
      if(existing&&!existing.partial&&existing.history.length>0){
        funds[code]=existing;
        return;
      }
      try{
        funds[code]=await fetchMissingFund(code);
      }catch{
        const candidate=parsed.funds[code];
        if(isValidFallbackFund(candidate,code)){
          funds[code]=normalizeFallbackFund(candidate,code);
          syncErrors.push(`基金 ${code} 净值拉取失败，暂用备份快照，请稍后手动同步净值`);
        }else{
          throw new Error(`基金 ${code} 无法获取净值，导入中止`);
        }
      }
    }));
  }

  const maxSeq=parsed.alerts.reduce((m,a)=>Math.max(m,a.seq??0),0);
  const alertSeq=Math.max(current.alertSeq??0,maxSeq,parsed.alerts.length);
  const channels=current.channels.map(c=>({...c}));

  const next:Workspace={
    revision:current.revision,
    positions,
    rules,
    states,
    alerts:parsed.alerts,
    funds,
    portfolioHwm:parsed.portfolioHwm,
    portfolioSignature:parsed.portfolioSignature,
    channels,
    deliveries:[...current.deliveries],
    lastSync:current.lastSync,
    syncErrors,
    demo:false,
    ocrUsage:current.ocrUsage,
    alertSeq,
    officialNonce:current.officialNonce,
  };

  for(const c of next.channels)if(c.enabled)armChannel(next,c);
  evaluate(next,true);
  return next;
}
