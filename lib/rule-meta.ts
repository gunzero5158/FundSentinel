import type {RuleType} from './domain';

export interface RuleTypeMeta {
  name: string;
  badge: string;
  defaultRuleName: string;
  summary: string;
  scenario: string;
  example: string;
  formula: string;
  requiresHolding: boolean;
}

export const RULE_META: Record<RuleType, RuleTypeMeta> = {
  TRAILING_STOP_NAV: {
    name: '最高净值相对回撤（经典推荐）',
    badge: '移动止盈 · 保住利润',
    defaultRuleName: '移动止盈防守线',
    summary: '最经典的动态止盈策略。当基金净值从买入以来的「历史最高点」掉下来达到指定幅度时报警，防止利润坐过山车。',
    scenario: '适用于绝大多数偏股、混合型、指数型基金的获利保护与动态落袋为安。',
    example: '例：基金最高涨到 1.500 元，设回跌 5% 预警，当净值跌破 1.425 元（自高点回撤 5%）时触发提醒。',
    formula: '回撤幅度 =（历史最高净值 − 当前净值）÷ 历史最高净值 × 100%',
    requiresHolding: true
  },
  TRAILING_STOP_RET: {
    name: '持仓收益率回退点数',
    badge: '收益率直减 · 直观明了',
    defaultRuleName: '持仓收益率回退线',
    summary: '直接对比持仓收益率百分点。如果最高浮盈曾达到 +20%，回退超过 5 个百分点（即降到 +15%）立即报警。',
    scenario: '适合习惯直接根据理财 App 显示的持仓收益率百分比进行风控决策的投资者。',
    example: '例：最高收益率曾到 25%，设回退 5 个百分点，当收益率跌回 20% 时触发预警。',
    formula: '回退点数 = 最高持仓收益率（%） − 当前持仓收益率（%）',
    requiresHolding: true
  },
  TRAILING_STOP_PROFIT: {
    name: '已赚浮盈回吐比例',
    badge: '利润缩水 · 敏感防守',
    defaultRuleName: '已赚利润回吐防守线',
    summary: '专门盯住「已经赚到的利润缩水了多少」。浮盈回吐达到指定比例时报警，绝不让到手的利润全部蒸发。',
    scenario: '浮盈丰厚、极度厌恶利润回吐的保本型或阶段性落袋为安投资者。',
    example: '例：本金 10 万，最高赚到 2 万元浮盈。设回吐 30% 预警，当利润缩水 6000 元（仅剩 1.4 万）时报警。',
    formula: '回吐比例 =（最高浮盈金额 − 当前浮盈金额）÷ 最高浮盈金额 × 100%',
    requiresHolding: true
  },
  FIXED_TAKE_PROFIT: {
    name: '目标止盈线（达到就收）',
    badge: '目标兑现 · 绝对收益',
    defaultRuleName: '阶段目标止盈线',
    summary: '当累计持仓收益达到预设的目标（如赚 15% 或赚 5000 元）时提醒卖出止盈。',
    scenario: '定投达到预期年化目标、做波段止盈或有明确止盈目标的纪律性投资者。',
    example: '例：设目标 15%，持仓收益率一旦达到或超过 15%，立即发通知提醒止盈。',
    formula: '持仓收益率 ≥ 目标百分比，或累计收益额 ≥ 目标金额',
    requiresHolding: true
  },
  FIXED_STOP_LOSS: {
    name: '本金止损线（严控亏损）',
    badge: '底线防御 · 截断亏损',
    defaultRuleName: '本金硬止损线',
    summary: '当持仓亏损达到设定底线（如亏 8% 或亏 3000 元）时报警，提醒纪律性止损减仓，避免本金深度套牢。',
    scenario: '控制最大单笔损失，防止单只高风险赛道基金大幅下跌带来无法承受的损失。',
    example: '例：设止损 8%，当持仓浮亏达到 −8% 时立即报警提醒。',
    formula: '持仓亏损率 ≥ 止损百分比，或累计亏损额 ≥ 止损金额',
    requiresHolding: true
  },
  PORTFOLIO_DD: {
    name: '组合总资产高点回撤',
    badge: '账户全局 · 系统性风控',
    defaultRuleName: '账户总资产风控线',
    summary: '从整个账户全部持仓基金的「总市值历史最高峰」监控回撤，防范全盘系统性大跌风险。',
    scenario: '管理多只基金的整体组合仓位，需要控制账户总资产回撤的投资者。',
    example: '例：全部持仓总市值最高达到 20 万元，设组合回撤 5%，总市值跌至 19 万元时触发全盘预警。',
    formula: '组合回撤 =（历史最高总市值 − 当前总市值）÷ 历史最高总市值 × 100%',
    requiresHolding: true
  },
  FUND_STAGE_DD: {
    name: '阶段窗口最高点回撤（客观）',
    badge: '基金走势 · 阶段抗跌',
    defaultRuleName: '近1年阶段高点回撤监控',
    summary: '纯看基金自身净值走势（不要求个人持仓）。监控基金在近 N 个交易日内自阶段最高点的跌幅。',
    scenario: '用于持仓基金跟踪、等待回调买入机会或评估近期调整深度。',
    example: '例：观察窗口 252 交易日（近1年），基金近 1 年最高净值跌落 10% 时提醒关注。',
    formula: '阶段回撤 =（窗口期最高复权净值 − 当前复权净值）÷ 窗口期最高复权净值 × 100%',
    requiresHolding: false
  },
  FUND_HIST_MDD: {
    name: '历史最大回撤占比（客观）',
    badge: '深度回测 · 极值预警',
    defaultRuleName: '历史极端回撤预警',
    summary: '评估当前跌幅在基金历史上属于什么水平。当回撤达到历史最惨跌幅的 90% 时报警，提醒可能遭遇极端行情。',
    scenario: '排查基金经理是否遭遇历史上最严重的逆风期，辅助判断是否属于罕见极端低估或风格漂移。',
    example: '例：基金历史最深跌幅是 20%，设比例 90%，当本轮跌幅达到 18% 时触发警报。',
    formula: '占比 = 当前历史高点回撤 ÷ 基金历史最大回撤 (MDD) × 100%',
    requiresHolding: false
  },
  FUND_DAILY_VOL: {
    name: '单日异动涨跌幅（客观）',
    badge: '单日异动 · 暴涨暴跌',
    defaultRuleName: '单日净值异动预警',
    summary: '单日净值剧烈波动预警。当一天内净值涨跌幅绝对值超过阈值时提醒。',
    scenario: '监控重仓股暴雷、突发黑天鹅事件或指数巨幅波动。',
    example: '例：设阈值 3%，若单日净值大涨 +3.5% 或大跌 −3.2%，均触发异动提醒。',
    formula: '| 单日复权净值涨跌幅 | ≥ 阈值 %',
    requiresHolding: false
  },
  FUND_DOWN_DAYS: {
    name: '连续下跌天数（客观）',
    badge: '阴跌预警 · 情绪冰点',
    defaultRuleName: '连续阴跌情绪预警',
    summary: '连续阴跌天数监控。当基金连续 N 个交易日净值收绿下跌时报警提醒。',
    scenario: '防范深不见底的持续阴跌行情，或者用于网格定投在连续阴跌后寻找补仓契机。',
    example: '例：设连续 4 天，基金连续 4 个净值日收跌时触发提醒。',
    formula: '连续每日涨跌幅 < 0 的交易日天数 ≥ 设定值',
    requiresHolding: false
  }
};

export const descriptions: Record<RuleType, string> = Object.fromEntries(
  Object.entries(RULE_META).map(([k, v]) => [k, `${v.summary} ${v.example}`])
) as Record<RuleType, string>;

export function ruleUnit(type: RuleType, basis: string) {
  return type === 'FUND_DOWN_DAYS'
    ? '个交易日'
    : type === 'TRAILING_STOP_RET'
      ? '个百分点'
      : type.startsWith('FIXED_') && basis === 'amount'
        ? '元'
        : '%';
}

export const CHANNEL_LABELS: Record<string, string> = {
  bark: 'Bark（iOS）',
  wecom: '企业微信机器人',
  feishu: '飞书机器人',
  dingtalk: '钉钉机器人',
  pushplus: 'PushPlus',
  serverchan: 'Server酱',
  wechat: '微信小程序订阅',
  wechatOfficial: '微信服务号'
};
