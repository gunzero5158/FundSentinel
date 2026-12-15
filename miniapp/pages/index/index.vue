<template>
  <view class="page">
    <view class="mast">
      <view>
        <text class="wordmark">净值哨兵</text>
        <text class="version">FUND SENTINEL · v{{VERSION}}</text>
      </view>
      <text class="env-pill">{{state.demo?'演示数据':config.cloud?'云端同步':'在线工作区'}}</text>
    </view>

    <view v-if="!token" class="card login">
      <text class="title">让规则，守住你的投资纪律。</text>
      <text class="desc">以盘后确认净值为基准，独立跟踪个人持仓盈亏与基金历史客观风险。</text>
      <text class="muted">通过微信登录你的独立监控工作区。</text>
      <button class="primary" :loading="busy" @tap="login">微信登录</button>
    </view>

    <template v-else>
      <view class="tabs">
        <view
          v-for="item in tabList"
          :key="item.id"
          class="tab-item"
          :class="{active: page===item.id || (page==='detail' && item.id==='dashboard')}"
          @tap="switchTab(item.id)"
        >
          <text>{{item.label}}</text>
          <text v-if="item.id==='alerts' && unreadCount>0" class="badge">{{unreadCount}}</text>
        </view>
      </view>

      <view v-if="state.demo" class="warning">当前为合成演示数据，非真实行情，仅用于体验工作台功能。</view>

      <!-- 1. 全景监控页 -->
      <template v-if="page==='dashboard'">
        <view class="hero">
          <text class="hero-label">总持仓市值（{{held.length}} 只持仓基金）</text>
          <text class="total">¥ {{money(totalMarket)}}</text>
          <view class="hero-grid">
            <view class="hero-cell">
              <text class="hero-sub">累计持仓盈亏</text>
              <text class="hero-val" :class="totalProfit>=0?'hero-up':'hero-down'">{{signedMoney(totalProfit)}}（{{pct(totalReturnPct)}}）</text>
            </view>
            <view class="hero-cell">
              <text class="hero-sub">{{sameDate?'今日确认盈亏':'最新一日盈亏'}}</text>
              <text class="hero-val" :class="todayProfit>=0?'hero-up':'hero-down'">{{signedMoney(todayProfit)}}</text>
            </view>
            <view class="hero-cell">
              <text class="hero-sub">组合高点回撤</text>
              <text class="hero-val">{{portfolioDd.toFixed(2)}}%</text>
            </view>
            <view class="hero-cell">
              <text class="hero-sub">最新净值口径</text>
              <text class="hero-val">{{sameDate?latestNavDate:'日期不一致'}}</text>
            </view>
          </view>
        </view>

        <view class="strip-bar">
          <text class="muted">{{state.lastSync?'上次同步 '+formatSyncTime(state.lastSync):'盘后实际净值 · 无盘中估算'}}</text>
          <button class="mini-sync" :disabled="busy||state.demo" :loading="busy" @tap="syncAll">同步净值</button>
        </view>
        <view v-if="state.syncErrors && state.syncErrors.length" class="warning">{{state.syncErrors.join('；')}}</view>

        <view class="actions">
          <button @tap="openNewPosition">手动添加</button>
          <button @tap="scan" :loading="busy">截图导入</button>
          <button @tap="subscribe">续订提醒</button>
        </view>

        <!-- 批量应用规则面板 -->
        <view v-if="held.length && assignableRules.length" class="card compact-card">
          <view class="row" @tap="batchOpen=!batchOpen">
            <text class="sub-title">批量应用规则到持仓</text>
            <text class="link-text">{{batchOpen?'收起 ▲':'展开 ▼'}}</text>
          </view>
          <template v-if="batchOpen">
            <text class="muted">所选规则将替代同一监控维度的原规则；之后修改该规则，引用它的基金同步更新。</text>
            <picker :range="assignableRuleLabels" @change="onBatchRulePick">
              <view class="picker">选择规则：{{batchRuleLabel}}</view>
            </picker>
            <view class="row">
              <text class="muted">已选 {{batchCodes.length}} / {{held.length}} 只基金</text>
              <text class="link-text" @tap="toggleBatchAll">{{batchCodes.length===held.length?'取消全选':'全选持仓'}}</text>
            </view>
            <view class="chip-grid">
              <text
                v-for="p in held"
                :key="p.id"
                class="fund-chip"
                :class="{selected: batchCodes.includes(p.code)}"
                @tap="toggleBatchCode(p.code)"
              >{{fundName(p.code)}}</text>
            </view>
            <button class="primary" :disabled="busy||!batchRuleId||!batchCodes.length" @tap="applyBatchRule">应用到 {{batchCodes.length}} 只基金</button>
          </template>
        </view>

        <!-- 搜索、筛选与排序 -->
        <view v-if="held.length" class="card compact-card">
          <input v-model="query" placeholder="搜索基金名称或 6 位代码" class="search-input"/>
          <view class="pill-row">
            <text class="filter-pill" :class="{active:dashFilter==='all'}" @tap="dashFilter='all'">全部 {{held.length}}</text>
            <text class="filter-pill" :class="{active:dashFilter==='alert'}" @tap="dashFilter='alert'">今日触发 {{triggeredCodes.length}}</text>
            <text class="filter-pill" :class="{active:dashFilter==='near'}" @tap="dashFilter='near'">临近阈值 {{nearCount}}</text>
          </view>
          <picker :range="sortLabels" @change="sortKey=sortOptions[$event.detail.value].value">
            <view class="picker">排序：{{currentSortLabel}}（点击切换）</view>
          </picker>
        </view>

        <view class="card" v-for="p in filteredHeld" :key="p.id" @tap="showDetail(p)">
          <view class="row">
            <view class="fund-title-wrap">
              <text class="fund">{{fundName(p.code)}}</text>
              <text class="muted">{{p.code}} · {{fundType(p.code)}}</text>
            </view>
            <text class="status-tag" :class="positionStatusClass(p)">{{positionStatusLabel(p)}}</text>
          </view>
          <view class="row">
            <text>持仓市值 / 收益率</text>
            <text class="strong-num" :class="metric(p).ret>=0?'up':'down'">¥ {{money(metric(p).market)}} · {{pct(metric(p).ret)}}</text>
          </view>
          <view class="row">
            <text>持仓高点回撤（最高 {{pct(metric(p).hwmReturn)}} · 阈值 {{trailingThresholdLabel(p)}}）</text>
            <text>{{metric(p).ddNav.toFixed(2)}}%</text>
          </view>
          <view class="bar"><view :class="isTriggered(p.code)?'bar-danger':''" :style="{width:trailingBarWidth(p)}"/></view>
          <view class="row">
            <text>基金历史回撤占比（{{fundMetric(p).reliable?`${fundMetric(p).histDD.toFixed(1)}% / ${fundMetric(p).mdd.toFixed(1)}%`:'复权待校验'}}）</text>
            <text>{{fundMetric(p).reliable?fundMetric(p).ratio.toFixed(1)+'%':'待校验'}}</text>
          </view>
          <view class="bar purple"><view :style="{width:Math.min(100,fundMetric(p).ratio)+'%'}"/></view>
          <view class="row">
            <text class="muted">净值 {{metric(p).date}} · {{p.needsCalibration?'分红待校准':'点击查看双轨图与生效策略'}}</text>
            <text class="link-text">详情 ›</text>
          </view>
        </view>

        <view v-if="!held.length" class="card">
          <text class="title">开启有纪律的基金监控</text>
          <text class="desc">添加真实持仓基金后，系统将在每个净值日自动核算个人止盈止损线与基金客观历史回撤。</text>
          <button class="primary" @tap="openNewPosition">手动添加第一只基金</button>
        </view>
        <view v-else-if="!filteredHeld.length" class="card">
          <text class="muted">当前搜索或筛选条件下没有匹配的持仓基金。</text>
        </view>
      </template>

      <!-- 2. 策略规则页 -->
      <template v-if="page==='strategies'">
        <button class="primary" @tap="openRule(null,null)">创建新规则</button>
        <view class="pill-row top-gap">
          <text class="filter-pill" :class="{active:strategyFilter==='all'}" @tap="strategyFilter='all'">全部 ({{state.rules.length}})</text>
          <text class="filter-pill" :class="{active:strategyFilter==='global'}" @tap="strategyFilter='global'">全局默认 ({{globalRuleCount}})</text>
          <text class="filter-pill" :class="{active:strategyFilter==='specific'}" @tap="strategyFilter='specific'">单基金专属 ({{specificRuleCount}})</text>
          <text class="filter-pill" :class="{active:strategyFilter==='portfolio'}" @tap="strategyFilter='portfolio'">组合规则 ({{portfolioRuleCount}})</text>
        </view>

        <view class="card" v-for="r in filteredRules" :key="r.id">
          <view class="row">
            <text class="tag">{{ruleScopeText(r)}}</text>
            <text class="status-tag" :class="r.paused?'status-warn':'status-ok'">{{r.paused?'已暂停':'已启用'}}</text>
          </view>
          <text class="title">{{ruleName(r)}}</text>
          <view class="row">
            <text class="type-pill">{{RULE_NAMES[r.type]}}</text>
            <text class="rule-threshold">{{r.threshold}}{{ruleUnitText(r)}}</text>
          </view>
          <text class="desc">{{ruleSummaryText(r)}}</text>
          <text class="muted">{{ruleDetailLine(r)}}</text>
          <view class="applied-box">
            <text class="applied-title">{{r.type==='PORTFOLIO_DD'?'应用范围：整个持仓组合':`引用此规则：${appliedFundsForRule(r).length} 只基金`}}</text>
            <view v-if="r.type!=='PORTFOLIO_DD' && appliedFundsForRule(r).length" class="chip-grid">
              <text v-for="p in appliedFundsForRule(r)" :key="p.id" class="applied-chip">{{fundName(p.code)}}</text>
            </view>
          </view>
          <text v-if="r.label" class="muted">个人备忘标签：{{r.label}}</text>
          <view class="row-actions">
            <button @tap="openRule(r,r.code)">编辑参数</button>
            <button @tap="toggleRule(r)">{{r.paused?'恢复监控':'暂停监控'}}</button>
            <button class="danger-btn" @tap="deleteRule(r)">删除</button>
          </view>
        </view>

        <view v-if="!filteredRules.length" class="card">
          <text class="muted">当前分类下暂无策略规则。</text>
        </view>

        <!-- 指标说明手册 -->
        <view class="card compact-card">
          <view class="row" @tap="handbookOpen=!handbookOpen">
            <text class="sub-title">指标说明手册（10 类规则口径与适用场景）</text>
            <text class="link-text">{{handbookOpen?'收起 ▲':'展开 ▼'}}</text>
          </view>
          <template v-if="handbookOpen">
            <view v-for="t in RULE_TYPES" :key="t" class="handbook-item">
              <view class="row">
                <text class="handbook-title">{{RULE_NAMES[t]}}</text>
                <text class="tag">{{RULE_META[t].badge}}</text>
              </view>
              <text class="desc">{{RULE_META[t].summary}}</text>
              <text class="muted">公式：{{RULE_META[t].formula}}</text>
              <text class="muted">场景：{{RULE_META[t].scenario}}</text>
              <text class="muted">{{RULE_META[t].example}}</text>
            </view>
          </template>
        </view>
      </template>

      <!-- 3. 提醒中心页 -->
      <template v-if="page==='alerts'">
        <view class="row top-gap">
          <text class="muted">共 {{state.alerts.length}} 条记录 · {{unreadCount}} 条未读</text>
          <button v-if="unreadCount>0" class="mini-sync" :disabled="busy" @tap="markAllRead">全部标为已读</button>
        </view>
        <view
          class="card"
          :class="{'alert-read': a.read}"
          v-for="a in reversedAlerts"
          :key="a.id"
          @tap="openAlertTarget(a)"
        >
          <view class="row">
            <text class="title">{{a.title}}</text>
            <text v-if="a.escalation" class="status-tag status-warn">阶梯升级</text>
            <text v-else-if="!a.read" class="status-tag status-danger">未读</text>
          </view>
          <text>{{a.code==='portfolio'?'账户组合':fundName(a.code)}} · {{a.date}} 净值</text>
          <text>指标 {{a.value.toFixed(2)}} / 阈值 {{a.threshold.toFixed(2)}}</text>
          <text v-if="a.label" class="muted">个人标签：{{a.label}}</text>
          <text class="link-text">{{a.code==='portfolio'?'回到全景看板 ›':'查看基金详情 ›'}}</text>
        </view>
        <view v-if="!state.alerts.length" class="card">
          <text class="muted">暂无指标触发记录。</text>
        </view>
      </template>

      <!-- 4. 设置页 -->
      <template v-if="page==='settings'">
        <view class="card">
          <text class="title">微信与消息订阅</text>
          <text class="desc">微信小程序订阅每次授权可下发 1 次模板提醒（当前剩余 {{wechatRemaining}} 次）。也可配置微信服务号或企业微信/飞书/Bark 等长效通道。</text>
          <button class="primary" :loading="busy" @tap="subscribe">授权一次订阅提醒</button>
          <button v-if="config.official" :loading="busy" @tap="copyOfficialBindUrl">复制微信服务号绑定链接</button>
        </view>

        <view class="card">
          <text class="title">多平台通知通道</text>
          <text class="muted">保存推送地址不会立即发消息；如需验证连通性，请点击通道旁的「测试发送」。</text>
          <view v-for="c in state.channels" :key="c.id" class="channel-row">
            <view class="channel-info">
              <text class="fund">{{channelLabel(c.kind)}}</text>
              <text class="muted">已保存 · {{c.enabled?'已启用':'已停用'}}</text>
            </view>
            <view class="channel-btns">
              <button class="mini-btn" :disabled="busy||!c.enabled" @tap="testSavedChannel(c)">测试发送</button>
              <button class="mini-btn danger-btn" :disabled="busy" @tap="removeSavedChannel(c)">移除</button>
            </view>
          </view>
          <text v-if="!state.channels.length" class="muted">尚未配置外部通知通道。</text>

          <view class="divider"/>
          <text class="field-label">新增或更新外部通道</text>
          <picker :range="channelKindLabels" @change="channelForm.kind=CHANNEL_KINDS[$event.detail.value].value">
            <view class="picker">通知平台：{{selectedChannelKindLabel}}（点击切换）</view>
          </picker>
          <text class="field-label">官方推送地址 / Webhook</text>
          <input v-model="channelForm.endpoint" placeholder="如 https://api.day.app/你的密钥"/>
          <button class="primary" :loading="busy" @tap="saveExternalChannel">保存通知通道</button>
        </view>

        <view class="card">
          <text class="title">工作区备份导出与恢复</text>
          <text class="muted">导出内容包含持仓、规则与提醒记录，不含通知通道密钥。导入会覆盖当前持仓与规则，并自动补齐净值与通道游标。</text>
          <button @tap="copyWorkspaceBackup">复制工作区备份（JSON）</button>
          <button @tap="openImportModal">导入工作区备份（JSON）</button>
        </view>

        <view class="card">
          <text class="title">运行环境与账户</text>
          <view class="row"><text class="muted">小程序版本</text><text>v{{VERSION}}</text></view>
          <view class="row"><text class="muted">服务端版本</text><text>v{{config.version||VERSION}}</text></view>
          <view class="row"><text class="muted">数据存储</text><text>{{config.cloud?'Supabase + 用户隔离':'本地持久化'}}</text></view>
          <view class="row"><text class="muted">截图识别</text><text>{{config.vision?'Vision 服务已配置':'未配置 · 手动录入可用'}}</text></view>
          <view class="row"><text class="muted">盘后定时扫描</text><text>21:17 / 22:47 / 08:47</text></view>
          <button @tap="refresh">刷新工作区</button>
          <button class="danger-btn" @tap="logout">退出微信账户</button>
        </view>
      </template>

      <!-- 5. 单基金详情页 -->
      <template v-if="page==='detail' && selected && state.funds[selected.code]">
        <view class="card">
          <text class="title">{{fundName(selected.code)}}</text>
          <text class="muted">{{selected.code}} · {{fundType(selected.code)}} · 净值 {{metric(selected).date}}</text>
          <text v-if="selected.needsCalibration" class="warning">分红或拆分后个人成本基准待确认，请点击「修改持仓信息」核对份额与成本。</text>

          <view class="detail-grid">
            <view class="detail-cell">
              <text class="muted">单位净值</text>
              <text class="detail-val">{{metric(selected).nav.toFixed(4)}}</text>
            </view>
            <view class="detail-cell">
              <text class="muted">持仓收益率</text>
              <text class="detail-val" :class="metric(selected).ret>=0?'up':'down'">{{pct(metric(selected).ret)}}</text>
            </view>
            <view class="detail-cell">
              <text class="muted">持仓高点回撤</text>
              <text class="detail-val">{{metric(selected).ddNav.toFixed(2)}}%</text>
            </view>
            <view class="detail-cell">
              <text class="muted">历史最大回撤</text>
              <text class="detail-val">{{selectedFundMetrics.reliable?selectedFundMetrics.mdd.toFixed(2)+'%':'待校验'}}</text>
            </view>
          </view>

          <text class="muted">持有份额 {{selected.shares}} · 成本单价 {{selected.cost}} · 最高水位 {{selected.hwm.toFixed(4)}}</text>
          <text class="muted">上图单位净值；下图复权净值，不同口径独立展示。</text>
          <canvas canvas-id="unitChart" class="chart"/>
          <canvas canvas-id="adjChart" class="chart"/>

          <button class="primary" @tap="editPosition">修改持仓信息</button>
          <button :disabled="selected.needsCalibration" @tap="resetHwm">重置最高水位线</button>
          <button class="danger-btn" @tap="deletePosition">删除此基金</button>
          <button @tap="page='dashboard'">返回看板</button>
        </view>

        <view class="card">
          <view class="row">
            <view>
              <text class="title">当前生效策略</text>
              <text class="muted">同维度只执行一条；已选规则优先于全局默认。</text>
            </view>
            <button class="mini-sync" @tap="openRule(null,selected.code)">+ 专属规则</button>
          </view>
          <text class="muted">{{stopSummary(selected,selectedEffectiveRules)}}</text>
          <view class="strategy-item" v-for="r in selectedEffectiveRules" :key="r.id">
            <view class="row">
              <text class="tag">{{r.code===selected.code?'此基金专属':isBoundRule(selected,r.id)?'已选规则（共享）':'继承全局默认'}}</text>
              <text class="status-tag" :class="r.paused?'status-warn':'status-ok'">{{r.paused?'已暂停':'监控中'}}</text>
            </view>
            <view class="row">
              <text class="fund">{{ruleName(r)}}</text>
              <text class="rule-threshold-sm">{{r.threshold}}{{ruleUnitText(r)}}</text>
            </view>
            <text class="muted">{{RULE_NAMES[r.type]}} · {{ruleDetailLine(r,false)}}</text>
            <view class="row-actions">
              <button @tap="editDetailRule(r)">{{r.code===selected.code?'编辑专属参数':'单独调整此基金'}}</button>
            </view>
          </view>
        </view>

        <text class="muted">数据源：{{state.funds[selected.code]?.source || '公开披露净值'}}</text>
      </template>
    </template>

    <!-- 持仓录入 / 编辑弹窗 -->
    <view v-if="formOpen" class="overlay">
      <view class="sheet">
        <text class="title">{{form.id?'修改基金持仓':'添加基金持仓'}}</text>
        <text v-if="editingCalibration" class="warning">该基金发生过分红/拆分，保存时须重新指定水位线基准。</text>

        <text class="field-label">基金 6 位代码（保存时校验真实净值）</text>
        <input v-model="form.code" maxlength="6" placeholder="例如 000001" @input="onFormCodeInput"/>

        <text class="field-label">持有份额（必填）</text>
        <input v-model="form.shares" type="digit" placeholder="输入实际持有份额"/>

        <text class="field-label">持仓成本单价（必填）</text>
        <input v-model="form.cost" type="digit" placeholder="输入持仓成本单价"/>

        <text class="field-label">{{form.id?'最高水位线设置':'初始最高水位线基准'}}</text>
        <picker :range="peakOptionLabels" @change="form.peakMode=peakOptions[$event.detail.value].value">
          <view class="picker">{{peakModeLabel}}（点击更改）</view>
        </picker>

        <template v-if="form.peakMode==='manual'">
          <text class="field-label">历史高点输入方式</text>
          <picker :range="['按历史最高净值','按最高浮盈率 %']" @change="form.manualBasis=Number($event.detail.value)===1?'return':'nav'">
            <view class="picker">{{form.manualBasis==='return'?'按最高浮盈率 %':'按历史最高净值'}}（点击切换）</view>
          </picker>
          <text class="field-label">{{form.manualBasis==='nav'?'历史最高净值（不低于最新净值）':'持仓最高浮盈率 %（不低于当前浮盈）'}}</text>
          <input v-if="form.manualBasis==='nav'" v-model="form.manual" type="digit" placeholder="例如 1.6520"/>
          <input v-else v-model="form.peakReturn" type="digit" placeholder="例如 25 表示最高盈利 +25%"/>
        </template>

        <template v-if="form.peakMode==='date'">
          <text class="field-label">建仓日期（必填）</text>
          <picker mode="date" @change="form.start=$event.detail.value">
            <view class="picker">{{form.start||'请选择建仓日期'}}</view>
          </picker>
        </template>

        <text class="field-label">绑定监控规则（替换同维度原规则）</text>
        <picker :range="positionRuleLabels" @change="form.ruleId=positionRuleOptions[$event.detail.value].id">
          <view class="picker">{{selectedRuleLabel}}（点击选择）</view>
        </picker>

        <button class="primary" :loading="busy" @tap="savePosition">确认保存</button>
        <button v-if="form.id" class="danger-btn" :disabled="busy" @tap="deleteEditingPosition">删除此持仓</button>
        <button @tap="formOpen=false">取消</button>
      </view>
    </view>

    <!-- 截图字段校验预览 -->
    <view v-if="ocrRecords.length" class="overlay">
      <view class="sheet">
        <text class="title">截图字段校验预览</text>
        <text class="muted">严格提取清晰字段；仅有金额时按同一截图会计恒等式换算待核对份额。</text>
        <view v-for="(r,i) in ocrRecords" :key="i" class="preview">
          <text class="fund">{{r.fund_name||r.fund_code||'未知标的'}}</text>
          <text>代码 {{r.fund_code||'未识别'}} · 成本 {{r.cost_unit??'缺失'}} · 份额 {{r.holding_shares??'待换算'}}</text>
          <text>金额 {{r.holding_amount??'缺失'}} · 盈亏 {{r.holding_profit??r.holding_return_pct??'缺失'}}</text>
          <text v-if="!r.is_valid" class="warning">{{r.error_message}}</text>
          <button @tap="confirmOcr(r)">核对并补全保存</button>
        </view>
        <button @tap="ocrRecords=[]">关闭</button>
      </view>
    </view>

    <!-- 策略新建 / 编辑弹窗 -->
    <view v-if="ruleOpen" class="overlay">
      <view class="sheet">
        <text class="title">{{ruleModalTitle}}</text>
        <text class="muted">{{ruleModalSubtitle}}</text>

        <text class="field-label">规则名称（与规则类型独立）</text>
        <input v-model="ruleForm.name" maxlength="35" placeholder="例如：移动止盈防守线"/>

        <text class="field-label">规则简介与适用情况（选填）</text>
        <textarea v-model="ruleForm.description" maxlength="300" placeholder="说明适用基金类型与触发预期" class="textarea"/>

        <text class="field-label">规则类型</text>
        <picker :range="ruleTypeLabels" @change="onRuleTypeChange(ruleTypeChoices[$event.detail.value])">
          <view class="picker">{{RULE_NAMES[ruleForm.type]}}（点击切换）</view>
        </picker>

        <view class="help-box">
          <view class="row" @tap="ruleHelpOpen=!ruleHelpOpen">
            <text class="link-text">{{ruleHelpOpen?'收起当前指标说明 ▲':'查看当前类型指标说明 ▼'}}</text>
            <text class="tag">{{currentRuleMeta.badge}}</text>
          </view>
          <template v-if="ruleHelpOpen">
            <text class="desc">{{currentRuleMeta.summary}}</text>
            <text class="muted">公式：{{currentRuleMeta.formula}}</text>
            <text class="muted">{{currentRuleMeta.example}}</text>
          </template>
        </view>

        <text class="field-label">应用范围</text>
        <view v-if="ruleForm.scopeLocked" class="picker">仅单基金专属：{{fundName(ruleForm.code)}}（不覆盖全局默认）</view>
        <picker v-else-if="ruleForm.type!=='PORTFOLIO_DD'" :range="ruleScopeLabels" @change="ruleForm.code=ruleScopeOptions[$event.detail.value].code">
          <view class="picker">{{ruleScopeLabel}}（点击切换）</view>
        </picker>
        <view v-else class="picker">整个持仓组合（组合级）</view>

        <template v-if="ruleForm.type.startsWith('FIXED_')">
          <text class="field-label">阈值计算口径</text>
          <picker :range="['按百分比（%）','按金额（元）']" @change="onBasisChange(Number($event.detail.value)===1?'amount':'pct')">
            <view class="picker">{{ruleForm.basis==='amount'?'按金额（元）':'按百分比（%）'}}（点击切换）</view>
          </picker>
        </template>

        <text class="field-label">预警触发阈值：指标 ≥（{{ruleFormUnit}}）</text>
        <input v-model="ruleForm.threshold" type="digit" :placeholder="`输入触发阈值（${ruleFormUnit}）`"/>

        <template v-if="ruleForm.type.startsWith('TRAILING_')">
          <text class="field-label">回撤监控开启门槛：最高浮盈曾 ≥（%）</text>
          <input v-model="ruleForm.activation" type="digit" placeholder="达到该浮盈比例才开始回撤监控"/>
          <text class="field-label">本金止损线：持仓亏损 ≥（%，填 0 关闭）</text>
          <input v-model="ruleForm.stopLoss" type="digit" placeholder="固定止损暂停时使用此设置"/>
        </template>

        <template v-if="ruleForm.type!=='FUND_DAILY_VOL'">
          <text class="field-label">加深追报步长：首次预警后每增加（{{ruleFormUnit}}）</text>
          <input v-model="ruleForm.step" type="digit" :placeholder="`输入追报步长（${ruleFormUnit}）`"/>
          <text class="field-label">自动复位缓冲：低于「阈值 − 缓冲」时复位（{{ruleFormUnit}}）</text>
          <input v-model="ruleForm.buffer" type="digit" :placeholder="`须小于阈值（${ruleFormUnit}）`"/>
        </template>

        <template v-if="ruleForm.type==='FUND_STAGE_DD'">
          <text class="field-label">历史观察周期窗口（交易日，0=加入日起）</text>
          <input v-model="ruleForm.window" type="number" placeholder="如 252（约 1 年）"/>
        </template>

        <template v-if="ruleForm.type==='FUND_HIST_MDD'">
          <text class="field-label">历史极值统计范围</text>
          <picker :range="['数据源全部可用历史','近 3 年','近 5 年']" @change="ruleForm.historyYears=[0,3,5][$event.detail.value]">
            <view class="picker">{{ruleForm.historyYears===0?'数据源全部可用历史':`近 ${ruleForm.historyYears} 年`}}</view>
          </picker>
        </template>

        <text class="field-label">个人策略便签（15 字以内，选填）</text>
        <input v-model="ruleForm.label" maxlength="15" placeholder="提醒卡片上展示的短提示"/>

        <template v-if="Boolean(ruleForm.id)">
          <text class="field-label">保存方式</text>
          <picker :range="saveModeLabels" @change="onSaveModeChange(['replace','create_new'][$event.detail.value])">
            <view class="picker">{{ruleForm.saveMode==='create_new'?'另存为新规则':(isCustomizingFromGlobal?'保存为单基金专属':'修改当前规则')}}</view>
          </picker>
        </template>

        <button class="primary" :loading="busy" @tap="saveRule">{{ruleForm.saveMode==='create_new'?'创建新规则':'保存修改'}}</button>
        <button @tap="ruleOpen=false">取消</button>
      </view>
    </view>

    <!-- 导入工作区备份弹窗 -->
    <view v-if="importOpen" class="overlay">
      <view class="sheet">
        <text class="title">导入工作区备份（JSON）</text>
        <text class="muted">粘贴之前导出的 JSON 备份内容，或从微信聊天记录选择 .json 备份文件。现有通知通道与密钥会自动保留。</text>
        <button v-if="canPickWechatFile" @tap="pickBackupFile">从微信聊天选择 JSON 文件</button>
        <textarea v-model="importText" maxlength="2000000" placeholder="粘贴工作区备份 JSON 文本…" class="textarea import-area"/>
        <button class="primary" :loading="busy" @tap="submitImportBackup">校验并导入恢复</button>
        <button @tap="importOpen=false">取消</button>
      </view>
    </view>

    <text class="disclaimer">{{DISCLAIMER}}</text>
  </view>
</template>

<script setup>
import {ref,computed,nextTick} from 'vue';
import {onPullDownRefresh} from '@dcloudio/uni-app';
import {API_ORIGIN} from '../../config';
import {
  emptyWorkspace,latest,positionMetrics,fundMetrics,effectiveRules,
  ruleName,ruleDescription,ruleValue,stopSummary,stopLossOf,DEFAULT_STOP_LOSS,
  VERSION,RULE_NAMES,RULE_TYPES,DISCLAIMER
} from '../../../lib/domain';
import {RULE_DEFAULTS} from '../../../lib/rule-defaults';
import {RULE_META,ruleUnit,CHANNEL_LABELS} from '../../../lib/rule-meta';

const CHANNEL_KINDS=[
  {value:'bark',label:'Bark（iOS）'},
  {value:'wecom',label:'企业微信机器人'},
  {value:'feishu',label:'飞书机器人'},
  {value:'dingtalk',label:'钉钉机器人'},
  {value:'pushplus',label:'PushPlus'},
  {value:'serverchan',label:'Server酱'}
];
const sortOptions=[
  {value:'risk',label:'距离触发线最近'},
  {value:'return',label:'持仓收益率从高到低'},
  {value:'dd',label:'高点回撤幅度从大到小'},
  {value:'history',label:'历史回撤比例从高到低'}
];
const tabList=[
  {id:'dashboard',label:'全景监控'},
  {id:'strategies',label:'策略规则'},
  {id:'alerts',label:'提醒中心'},
  {id:'settings',label:'设置'}
];

const token=ref(uni.getStorageSync('fundsentinel-token')||'');
const state=ref(emptyWorkspace());
const config=ref({version:VERSION,cloud:false,vision:false,official:false});
const busy=ref(false);
const page=ref('dashboard');
const selected=ref(null);

const query=ref('');
const dashFilter=ref('all');
const sortKey=ref('risk');
const strategyFilter=ref('all');
const batchOpen=ref(false);
const batchRuleId=ref('');
const batchCodes=ref([]);
const handbookOpen=ref(false);

const formOpen=ref(false);
const editingCalibration=ref(false);
const form=ref({id:'',code:'',shares:'',cost:'',peakMode:'today',manualBasis:'nav',manual:'',peakReturn:'',start:'',ruleId:''});
const ocrRecords=ref([]);

const ruleOpen=ref(false);
const ruleHelpOpen=ref(false);
const ruleForm=ref({
  id:'',originalName:'',originalCode:'',saveMode:'create_new',
  name:'',description:'',type:'TRAILING_STOP_NAV',code:'',scopeLocked:false,
  threshold:'5',activation:'5',stopLoss:String(DEFAULT_STOP_LOSS),
  step:'2',buffer:'1',window:'252',historyYears:0,basis:'pct',label:'',paused:false
});

const channelForm=ref({kind:'bark',endpoint:''});
const importOpen=ref(false);
const importText=ref('');

const held=computed(()=>state.value.positions.filter(p=>p.holding && Boolean(state.value.funds[p.code])));
const fundName=code=>state.value.funds[code]?.name || code;
const fundType=code=>state.value.funds[code]?.type || '公募基金';
const money=n=>Number(n||0).toFixed(2);
const signedMoney=n=>(n>=0?'+':'−')+Math.abs(Number(n||0)).toFixed(2);
const pct=n=>(n>0?'+':'')+Number(n||0).toFixed(2)+'%';
const metric=p=>positionMetrics(p,state.value.funds[p.code]);
const fundMetric=p=>fundMetrics(state.value.funds[p.code]);
const totalMarket=computed(()=>held.value.reduce((sum,p)=>sum+metric(p).market,0));
const totalCost=computed(()=>held.value.reduce((sum,p)=>sum+metric(p).cost,0));
const totalProfit=computed(()=>held.value.reduce((sum,p)=>sum+metric(p).profit,0));
const totalReturnPct=computed(()=>totalCost.value?totalProfit.value/totalCost.value*100:0);
const todayProfit=computed(()=>held.value.reduce((sum,p)=>sum+(metric(p).today??0),0));
const navDates=computed(()=>Array.from(new Set(held.value.map(p=>latest(state.value.funds[p.code]).date))).sort());
const sameDate=computed(()=>navDates.value.length===1);
const latestNavDate=computed(()=>navDates.value.at(-1)||'尚无净值');
const portfolioDd=computed(()=>state.value.portfolioHwm>0?(state.value.portfolioHwm-totalMarket.value)/state.value.portfolioHwm*100:0);

const unreadCount=computed(()=>state.value.alerts.filter(a=>!a.read).length);
const reversedAlerts=computed(()=>[...state.value.alerts].reverse());
const triggeredSet=computed(()=>new Set(state.value.alerts.filter(a=>a.date===latestNavDate.value).map(a=>a.code)));
const triggeredCodes=computed(()=>held.value.filter(p=>triggeredSet.value.has(p.code)).map(p=>p.code));
const isTriggered=code=>triggeredSet.value.has(code);

function riskGap(p){
  const f=state.value.funds[p.code];
  if(!f)return Infinity;
  const gaps=effectiveRules(state.value,p.code)
    .filter(r=>!r.paused && r.basis!=='amount')
    .map(r=>{const v=ruleValue(r,p,f);return v===null?Infinity:r.threshold-v;});
  return Math.min(...gaps,Infinity);
}
const nearCount=computed(()=>held.value.filter(p=>{const g=riskGap(p);return g>0 && g<1;}).length);
const positionStatusLabel=p=>p.needsCalibration?'待分红校准':isTriggered(p.code)?'阈值已触发':(riskGap(p)>0&&riskGap(p)<1)?'临近阈值':'监控中';
const positionStatusClass=p=>p.needsCalibration?'status-warn':isTriggered(p.code)?'status-danger':(riskGap(p)>0&&riskGap(p)<1)?'status-warn':'status-ok';

const trailingThreshold=p=>effectiveRules(state.value,p.code).find(r=>r.type==='TRAILING_STOP_NAV'||r.type.startsWith('TRAILING_'))?.threshold??5;
const trailingThresholdLabel=p=>{const r=effectiveRules(state.value,p.code).find(x=>x.type==='TRAILING_STOP_NAV'||x.type.startsWith('TRAILING_'));return r?`${r.threshold}%`:'未设';};
const trailingBarWidth=p=>`${Math.min(100,Math.max(0,metric(p).ddNav/(trailingThreshold(p)||5)*100))}%`;

const sortLabels=sortOptions.map(o=>o.label);
const currentSortLabel=computed(()=>sortOptions.find(o=>o.value===sortKey.value)?.label||'距离触发线最近');

const filteredHeld=computed(()=>{
  const q=query.value.trim();
  return held.value.filter(p=>{
    if(q && !(`${p.code}${fundName(p.code)}`.includes(q)))return false;
    if(dashFilter.value==='alert')return isTriggered(p.code);
    if(dashFilter.value==='near'){const g=riskGap(p);return g>0 && g<1;}
    return true;
  }).sort((a,b)=>{
    const ma=metric(a),mb=metric(b);
    if(sortKey.value==='return')return mb.ret-ma.ret;
    if(sortKey.value==='dd')return mb.ddNav-ma.ddNav;
    if(sortKey.value==='history')return fundMetric(b).ratio-fundMetric(a).ratio;
    return riskGap(a)-riskGap(b);
  });
});

const assignableRules=computed(()=>state.value.rules.filter(r=>r.type!=='PORTFOLIO_DD'));
const assignableRuleLabels=computed(()=>assignableRules.value.map(r=>`${ruleName(r)} · ${RULE_NAMES[r.type]}${r.paused?'（已暂停）':''}`));
const batchRuleLabel=computed(()=>{
  const r=assignableRules.value.find(x=>x.id===batchRuleId.value);
  return r?`${ruleName(r)} · ${RULE_NAMES[r.type]}`:'请选择规则（点击选择）';
});

const globalRuleCount=computed(()=>state.value.rules.filter(r=>r.code===null && r.type!=='PORTFOLIO_DD').length);
const specificRuleCount=computed(()=>state.value.rules.filter(r=>r.code!==null).length);
const portfolioRuleCount=computed(()=>state.value.rules.filter(r=>r.type==='PORTFOLIO_DD').length);
const filteredRules=computed(()=>state.value.rules.filter(r=>{
  if(strategyFilter.value==='global')return r.code===null && r.type!=='PORTFOLIO_DD';
  if(strategyFilter.value==='specific')return r.code!==null;
  if(strategyFilter.value==='portfolio')return r.type==='PORTFOLIO_DD';
  return true;
}));
const appliedFundsForRule=r=>r.type==='PORTFOLIO_DD'?[]:held.value.filter(p=>effectiveRules(state.value,p.code).some(x=>x.id===r.id));

const selectedFundMetrics=computed(()=>selected.value && state.value.funds[selected.value.code]?fundMetrics(state.value.funds[selected.value.code]):{reliable:false,mdd:0,ratio:0,histDD:0});
const selectedEffectiveRules=computed(()=>selected.value?effectiveRules(state.value,selected.value.code):[]);
const isBoundRule=(p,ruleId)=>Object.values(p.ruleBindings||{}).includes(ruleId);

const peakOptions=computed(()=>{
  const base=[
    {value:'today',label:'以最新确认净值为基准'},
    {value:'cost',label:'以买入成本初始化'},
    {value:'60',label:'回溯近 60 个净值交易日高点'},
    {value:'date',label:'自指定建仓日期回溯'},
    {value:'manual',label:'手动设置历史高点'}
  ];
  if(form.value.id && !editingCalibration.value)return [{value:'keep',label:'保持当前最高水位线（推荐）'},...base];
  return base;
});
const peakOptionLabels=computed(()=>peakOptions.value.map(o=>o.label));
const peakModeLabel=computed(()=>peakOptions.value.find(o=>o.value===form.value.peakMode)?.label||'请选择');

const positionRuleOptions=computed(()=>{
  const list=assignableRules.value.map(r=>({id:r.id,label:`${ruleName(r)} · ${RULE_NAMES[r.type]}${r.paused?'（已暂停）':''}`}));
  return [{id:'',label:form.value.id?'保持当前规则':'继承全局默认'},...list];
});
const positionRuleLabels=computed(()=>positionRuleOptions.value.map(o=>o.label));
const selectedRuleLabel=computed(()=>positionRuleOptions.value.find(o=>o.id===form.value.ruleId)?.label||'继承全局默认');

const ruleTypeChoices=computed(()=>ruleForm.value.scopeLocked?RULE_TYPES.filter(t=>t!=='PORTFOLIO_DD'):RULE_TYPES);
const ruleTypeLabels=computed(()=>ruleTypeChoices.value.map(t=>RULE_NAMES[t]));
const ruleScopeOptions=computed(()=>[{code:'',label:'全局默认 · 所有适用基金'},...held.value.map(p=>({code:p.code,label:`仅专属：${fundName(p.code)} (${p.code})`}))]);
const ruleScopeLabels=computed(()=>ruleScopeOptions.value.map(o=>o.label));
const ruleScopeLabel=computed(()=>ruleScopeOptions.value.find(o=>o.code===ruleForm.value.code)?.label||'全局默认');
const ruleFormUnit=computed(()=>ruleUnit(ruleForm.value.type,ruleForm.value.basis));
const currentRuleMeta=computed(()=>RULE_META[ruleForm.value.type]);
const isCustomizingFromGlobal=computed(()=>ruleForm.value.scopeLocked && Boolean(ruleForm.value.id) && ruleForm.value.originalCode!==ruleForm.value.code);
const saveModeLabels=computed(()=>[isCustomizingFromGlobal.value?'保存为单基金专属':'修改当前规则','另存为新规则']);
const ruleModalTitle=computed(()=>ruleForm.value.scopeLocked?(ruleForm.value.id?`调整「${fundName(ruleForm.value.code)}」策略`:`配置「${fundName(ruleForm.value.code)}」专属策略`):(ruleForm.value.id?'编辑监控规则':'创建监控规则'));
const ruleModalSubtitle=computed(()=>{
  if(ruleForm.value.scopeLocked){
    if(isCustomizingFromGlobal.value)return '当前参考的是全局或共享规则。保存后将为该基金生成独立的专属覆盖规则，原规则保持不变。';
    if(ruleForm.value.id)return '当前正在修改此基金的专属规则，保存后仅影响该基金。';
    return '为此基金创建专属规则，同维度优先于全局默认生效。';
  }
  return ruleForm.value.id?'可修改当前规则参数，或选择「另存为新规则」生成新策略。':'选择应用范围与指标条件。';
});

const wechatRemaining=computed(()=>state.value.channels.find(c=>c.kind==='wechat')?.remaining??0);
const channelKindLabels=CHANNEL_KINDS.map(k=>k.label);
const selectedChannelKindLabel=computed(()=>CHANNEL_KINDS.find(k=>k.value===channelForm.value.kind)?.label||'Bark（iOS）');
const channelLabel=kind=>CHANNEL_LABELS[kind]||kind;
const canPickWechatFile=typeof wx!=='undefined'&&typeof wx.chooseMessageFile==='function';

const ruleUnitText=r=>ruleUnit(r.type,r.basis);
const ruleScopeText=r=>r.type==='PORTFOLIO_DD'?'组合全局':r.code?fundName(r.code)+' 专属':'全局默认';
const ruleSummaryText=r=>ruleDescription(r)||RULE_META[r.type]?.summary||'';
const ruleDetailLine=(r,showFloor=true)=>{
  const u=ruleUnitText(r);
  const parts=[];
  if(r.type.startsWith('TRAILING_'))parts.push(`浮盈曾 ≥ ${r.activation}% 开启`);
  parts.push(`指标 ≥ ${r.threshold}${u} 触发`);
  if(r.type==='FUND_DAILY_VOL')parts.push('每个净值日独立判断');
  else parts.push(`每增 ${r.step}${u} 追报 · 低于 ${Number((r.threshold-r.buffer).toFixed(2))}${u} 复位`);
  if(showFloor&&stopLossOf(r)>0)parts.push(`亏损 ≥ ${stopLossOf(r)}% 止损`);
  return parts.join(' · ');
};
const formatSyncTime=iso=>{try{return new Date(iso).toLocaleString('zh-CN');}catch{return iso;}};
const notice=message=>uni.showToast({title:String(message).slice(0,80),icon:'none',duration:3500});

function api(path,data){
  return new Promise((resolve,reject)=>uni.request({
    url:API_ORIGIN+'/api/'+path,
    method:data===undefined?'GET':'POST',
    header:{Authorization:'Bearer '+token.value,'Content-Type':'application/json'},
    data,
    success:r=>{
      if(r.statusCode===401){token.value='';uni.removeStorageSync('fundsentinel-token');}
      if(r.statusCode<300)resolve(r.data);
      else reject(new Error(r.data?.error||'操作失败'));
    },
    fail:()=>reject(new Error('连接失败，请检查域名配置'))
  }));
}

async function act(fn){busy.value=true;try{await fn();}catch(e){notice(e.message||'操作失败');}finally{busy.value=false;}}
async function loadConfig(){try{const c=await api('config');config.value=c;}catch{}}
async function login(){
  await act(async()=>{
    const wxSession=await uni.login({provider:'weixin'});
    const session=await api('wechat-login',{code:wxSession.code});
    token.value=session.access_token;
    uni.setStorageSync('fundsentinel-token',token.value);
    if(session.templateId)uni.setStorageSync('fundsentinel-template',session.templateId);
    await Promise.all([loadConfig(),refresh()]);
  });
}
async function refresh(){
  try{
    state.value=await api('workspace');
    if(selected.value){
      selected.value=state.value.positions.find(p=>p.id===selected.value.id)||null;
      if(!selected.value && page.value==='detail')page.value='dashboard';
      else if(selected.value && page.value==='detail')await drawCharts();
    }
  }catch(e){notice(e.message||'加载失败');}finally{uni.stopPullDownRefresh();}
}
function logout(){token.value='';uni.removeStorageSync('fundsentinel-token');state.value=emptyWorkspace();selected.value=null;page.value='dashboard';}
function switchTab(id){page.value=id;}

async function syncAll(){
  if(state.value.demo)return notice('演示数据不支持同步真实净值');
  await act(async()=>{
    const codes=Array.from(new Set(held.value.map(p=>p.code)));
    const errors=[];
    for(let i=0;i<codes.length;i+=4){
      const batch=await api('sync',{codes:codes.slice(i,i+4),final:false});
      errors.push(...(batch.syncErrors||[]));
      state.value={...batch,syncErrors:[...errors]};
    }
    const result=await api('sync',{codes:[],final:true});
    state.value={...result,syncErrors:[...errors,...(result.syncErrors||[])]};
    if(state.value.syncErrors && state.value.syncErrors.length)notice(state.value.syncErrors[0]);
    else notice('净值同步与策略核算完成');
  });
}

function onBatchRulePick(e){const r=assignableRules.value[e.detail.value];batchRuleId.value=r?r.id:'';}
function toggleBatchCode(code){
  if(batchCodes.value.includes(code))batchCodes.value=batchCodes.value.filter(c=>c!==code);
  else batchCodes.value=[...batchCodes.value,code];
}
function toggleBatchAll(){batchCodes.value=batchCodes.value.length===held.value.length?[]:held.value.map(p=>p.code);}
async function applyBatchRule(){
  await act(async()=>{
    state.value=await api('apply-rule',{id:batchRuleId.value,codes:batchCodes.value});
    batchCodes.value=[];batchOpen.value=false;notice('规则已批量应用');
  });
}

function openNewPosition(){
  editingCalibration.value=false;
  form.value={id:'',code:'',shares:'',cost:'',peakMode:'today',manualBasis:'nav',manual:'',peakReturn:'',start:'',ruleId:''};
  formOpen.value=true;
}
function onFormCodeInput(){if(form.value.peakMode==='keep')form.value.peakMode='today';}
async function savePosition(){
  await act(async()=>{
    const f=form.value;
    if(!/^\d{6}$/.test(f.code.trim()))throw new Error('请输入 6 位基金代码');
    if(!(Number(f.shares)>0) || !(Number(f.cost)>0))throw new Error('请填写有效的持有份额与成本单价');
    if(f.peakMode==='manual'){
      const byReturn=f.manualBasis==='return';
      const raw=String((byReturn?f.peakReturn:f.manual)??'').trim();
      if(!raw||!Number.isFinite(Number(raw))||(byReturn?Number(raw)<0:Number(raw)<=0))
        throw new Error(byReturn?'请填写非负的最高浮盈率':'请填写正数历史最高净值');
    }
    const payload={
      id:f.id||undefined,code:f.code.trim(),holding:true,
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
function deleteEditingPosition(){
  if(!form.value.id)return;
  const code=form.value.code,id=form.value.id;
  uni.showModal({
    title:'删除持仓',
    content:`确定删除 ${fundName(code)} (${code})？`,
    success:async r=>{
      if(r.confirm)await act(async()=>{
        state.value=await api('remove-position',{id});
        if(selected.value?.id===id){selected.value=null;page.value='dashboard';}
        formOpen.value=false;notice('持仓已删除');
      });
    }
  });
}

function openRule(r,scopeCode){
  const locked=Boolean(scopeCode);
  const type=r?.type||(locked?'TRAILING_STOP_NAV':'TRAILING_STOP_NAV');
  const preset=RULE_DEFAULTS[type];
  const baseName=r?(r.id?ruleName(r):ruleName(r).slice(0,30)+' 副本'):RULE_META[type].defaultRuleName;
  ruleHelpOpen.value=false;
  ruleForm.value={
    id:r?.id||'',
    originalName:baseName,
    originalCode:r?(r.code||''):'',
    saveMode:r?.id?'replace':'create_new',
    name:baseName,
    description:r?ruleDescription(r):RULE_META[type].summary,
    type,
    code:scopeCode||(r?.code||''),
    scopeLocked:locked,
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
function editDetailRule(r){
  if(!selected.value)return;
  const code=selected.value.code;
  if(r.code===code && appliedFundsForRule(r).length>1)openRule({...r,id:''},code);
  else openRule(r,code);
}
function onRuleTypeChange(newType){
  if(newType===ruleForm.value.type)return;
  const oldDefault=RULE_META[ruleForm.value.type].defaultRuleName;
  const oldSummary=RULE_META[ruleForm.value.type].summary;
  ruleForm.value.type=newType;
  ruleForm.value.basis='pct';
  if(newType==='PORTFOLIO_DD')ruleForm.value.code='';
  const preset=RULE_DEFAULTS[newType];
  if(ruleForm.value.name===oldDefault)ruleForm.value.name=RULE_META[newType].defaultRuleName;
  if(ruleForm.value.description===oldSummary)ruleForm.value.description=RULE_META[newType].summary;
  Object.assign(ruleForm.value,{
    threshold:String(preset.threshold),activation:String(preset.activation),
    stopLoss:newType.startsWith('TRAILING_')?String(DEFAULT_STOP_LOSS):'0',
    step:String(preset.step),buffer:String(preset.buffer),window:'252',historyYears:0
  });
}
function onBasisChange(newBasis){
  const draft=ruleForm.value;
  if(newBasis===draft.basis)return;
  const preset=RULE_DEFAULTS[draft.type];
  draft.basis=newBasis;
  for(const field of ['threshold','step','buffer'])draft[field]=newBasis==='amount'?'':String(preset[field]);
}
function onSaveModeChange(mode){
  ruleForm.value.saveMode=mode;
  if(mode==='create_new' && ruleForm.value.name===ruleForm.value.originalName){
    ruleForm.value.name=ruleForm.value.name.slice(0,30)+' 副本';
  }
}
async function saveRule(){
  await act(async()=>{
    const rf=ruleForm.value,dailyVol=rf.type==='FUND_DAILY_VOL',trailing=rf.type.startsWith('TRAILING_');
    if(trailing&&[rf.stopLoss,rf.activation].some(v=>!String(v??'').trim()))throw new Error('请填写开启门槛与本金止损线，填 0 关闭内置止损');
    if(rf.threshold===''||!Number.isFinite(Number(rf.threshold)))throw new Error('请填写有效的触发阈值');
    if(!dailyVol && (rf.step===''||!Number.isFinite(Number(rf.step))||rf.buffer===''||!Number.isFinite(Number(rf.buffer))))throw new Error('请填写有效的追报步长与复位缓冲');
    let effectiveId=rf.saveMode==='create_new'?undefined:(rf.id||undefined);
    if(rf.saveMode==='replace' && isCustomizingFromGlobal.value)effectiveId=undefined;
    state.value=await api('rules',{
      id:effectiveId,
      name:rf.name.trim()||RULE_META[rf.type].defaultRuleName,
      description:rf.description.trim(),
      code:rf.type==='PORTFOLIO_DD'?null:(rf.code||null),
      type:rf.type,
      threshold:Number(rf.threshold),
      activation:trailing?Number(rf.activation):0,
      stopLoss:trailing?Number(rf.stopLoss):undefined,
      step:dailyVol?RULE_DEFAULTS[rf.type].step:Number(rf.step),
      buffer:dailyVol?RULE_DEFAULTS[rf.type].buffer:Number(rf.buffer),
      window:rf.type==='FUND_STAGE_DD'?Number(rf.window):252,
      historyYears:rf.type==='FUND_HIST_MDD'?rf.historyYears:0,
      basis:rf.type.startsWith('FIXED_')?rf.basis:'pct',
      label:rf.label.trim(),
      paused:rf.saveMode==='create_new'?false:rf.paused
    });
    ruleOpen.value=false;
    notice(rf.saveMode==='create_new'?'新规则已创建':isCustomizingFromGlobal.value?'已生成单基金专属规则':'规则已更新');
  });
}
async function toggleRule(r){await act(async()=>{state.value=await api('rules',{...r,paused:!r.paused});notice(r.paused?'规则已恢复':'规则已暂停');});}
function deleteRule(r){
  uni.showModal({title:'删除规则',content:`确定删除规则「${ruleName(r)}」？`,success:async res=>{
    if(res.confirm)await act(async()=>{state.value=await api('remove-rule',{id:r.id});notice('规则已删除');});
  }});
}

async function markAllRead(){await act(async()=>{state.value=await api('read-alerts',{});notice('已全部标为已读');});}
async function openAlertTarget(a){
  if(a.code==='portfolio'){page.value='dashboard';return;}
  const p=state.value.positions.find(x=>x.code===a.code);
  if(p)await showDetail(p);else notice('该持仓已不在当前工作区');
}

async function subscribe(){
  const id=uni.getStorageSync('fundsentinel-template');
  if(!id)return notice('尚未配置订阅模板');
  uni.requestSubscribeMessage({
    tmplIds:[id],
    success:async result=>{
      if(result[id]==='accept')await act(async()=>{state.value=await api('wechat-subscribe',{});notice('本次订阅授权已记录');});
      else notice('未授予订阅权限');
    },
    fail:()=>notice('订阅授权失败')
  });
}
async function copyOfficialBindUrl(){
  await act(async()=>{
    const r=await api('wechat-official/start');
    uni.setClipboardData({data:r.url,success:()=>notice('绑定链接已复制，请在微信内打开（10 分钟有效）')});
  });
}
async function saveExternalChannel(){
  if(!channelForm.value.endpoint.trim())return notice('请填写官方推送地址');
  await act(async()=>{
    state.value=await api('channels',{kind:channelForm.value.kind,endpoint:channelForm.value.endpoint.trim(),enabled:true});
    channelForm.value.endpoint='';
    notice('通知通道已保存');
  });
}
async function testSavedChannel(c){
  await act(async()=>{
    await api('test-channel',{id:c.id});
    notice('测试通知已发送，请检查接收端');
  });
}
function removeSavedChannel(c){
  uni.showModal({
    title:'移除通知通道',
    content:`确定移除 ${channelLabel(c.kind)}？`,
    success:async res=>{
      if(res.confirm)await act(async()=>{state.value=await api('remove-channel',{id:c.id});notice('通道已移除');});
    }
  });
}

function copyWorkspaceBackup(){
  const payload=JSON.stringify({...state.value,channels:[],deliveries:[]},null,2);
  uni.setClipboardData({data:payload,success:()=>notice('工作区备份 JSON 已复制，请妥善保存')});
}
function openImportModal(){importText.value='';importOpen.value=true;}
function pickBackupFile(){
  if(!canPickWechatFile)return;
  wx.chooseMessageFile({
    count:1,type:'file',extension:['json'],
    success:res=>{
      const path=res.tempFiles?.[0]?.path;
      if(!path)return;
      wx.getFileSystemManager().readFile({
        filePath:path,encoding:'utf8',
        success:r=>{importText.value=String(r.data||'');notice('文件已读取，点击导入恢复');},
        fail:()=>notice('读取备份文件失败')
      });
    }
  });
}
function submitImportBackup(){
  let parsed;
  try{parsed=JSON.parse(importText.value);}catch{return notice('JSON 格式无效，请检查内容');}
  if(!parsed||typeof parsed!=='object'||!Array.isArray(parsed.positions)||!Array.isArray(parsed.rules)){
    return notice('无效的备份文件：缺少持仓或规则数组');
  }
  uni.showModal({
    title:'确认导入工作区备份',
    content:'将覆盖当前工作区的持仓、规则与提醒记录（现有通知通道与密钥会保留），确定继续？',
    success:async res=>{
      if(!res.confirm)return;
      await act(async()=>{
        const codes=Array.from(new Set(parsed.positions.map(p=>p?.code).filter(c=>typeof c==='string')));
        const rawFunds=parsed.funds&&typeof parsed.funds==='object'?parsed.funds:{};
        const trimmedFunds=Object.fromEntries(codes.filter(c=>rawFunds[c]).map(c=>[c,rawFunds[c]]));
        state.value=await api('import-workspace',{
          positions:parsed.positions,
          rules:parsed.rules,
          states:parsed.states&&typeof parsed.states==='object'?parsed.states:{},
          alerts:Array.isArray(parsed.alerts)?parsed.alerts:[],
          portfolioHwm:typeof parsed.portfolioHwm==='number'?parsed.portfolioHwm:0,
          portfolioSignature:typeof parsed.portfolioSignature==='string'?parsed.portfolioSignature:'',
          funds:trimmedFunds
        });
        importOpen.value=false;
        selected.value=null;
        page.value='dashboard';
        notice('工作区备份已导入，净值与规则已重新核算');
      });
    }
  });
}

async function scan(){
  await act(async()=>{
    const selection=await uni.chooseImage({count:1,sizeType:['original']});
    const source=selection.tempFilePaths[0];
    let output=source,size=Infinity;
    for(let quality=85;quality>=25;quality-=10){
      const compressed=await uni.compressImage({src:source,quality,compressedWidth:1280});
      output=compressed.tempFilePath;
      size=(await uni.getFileInfo({filePath:output})).size;
      if(size<500000)break;
    }
    if(size>=500000)throw new Error('图片过长，请分段截图');
    const image=await new Promise((resolve,reject)=>wx.getFileSystemManager().readFile({
      filePath:output,encoding:'base64',
      success:r=>resolve('data:image/jpeg;base64,'+r.data),fail:reject
    }));
    const result=await api('ocr-preview',{image});
    ocrRecords.value=result.records||[];
  });
}
function confirmOcr(r){
  let shares=r.holding_shares;
  if(!shares&&r.total_cost&&r.cost_unit)shares=r.total_cost/r.cost_unit;
  if(!shares&&r.cost_unit&&r.holding_amount&&r.holding_profit!==null&&r.holding_profit!==undefined)shares=(r.holding_amount-r.holding_profit)/r.cost_unit;
  if(!shares&&r.cost_unit&&r.holding_amount&&r.holding_return_pct!==null&&r.holding_return_pct!==undefined&&r.holding_return_pct>-100)shares=r.holding_amount/(1+r.holding_return_pct/100)/r.cost_unit;
  editingCalibration.value=false;
  form.value={id:'',code:r.fund_code||'',shares:shares?String(Number(shares.toFixed(2))):'',cost:r.cost_unit?String(r.cost_unit):'',peakMode:'today',manualBasis:'nav',manual:'',peakReturn:'',start:'',ruleId:''};
  ocrRecords.value=[];
  formOpen.value=true;
}

function editPosition(){
  const p=selected.value;
  if(!p)return;
  editingCalibration.value=Boolean(p.needsCalibration);
  form.value={id:p.id,code:p.code,shares:String(p.shares),cost:String(p.cost),peakMode:p.needsCalibration?'today':'keep',manualBasis:'nav',manual:'',peakReturn:'',start:'',ruleId:''};
  formOpen.value=true;
}
async function resetHwm(){
  if(!selected.value)return;
  uni.showModal({title:'重置水位线',content:'将最高水位线重置为最新确认净值，重新开始本轮监控？',success:async r=>{
    if(r.confirm)await act(async()=>{
      state.value=await api('reset-hwm',{id:selected.value.id});
      selected.value=state.value.positions.find(p=>p.id===selected.value.id)||null;
      await drawCharts();
      notice('水位线已重置');
    });
  }});
}
function deletePosition(){
  if(!selected.value)return;
  const p=selected.value;
  uni.showModal({title:'删除基金',content:`从工作区删除 ${fundName(p.code)}？其持仓记录与触发状态将一并移除。`,success:async r=>{
    if(r.confirm)await act(async()=>{
      state.value=await api('remove-position',{id:p.id});
      selected.value=null;page.value='dashboard';notice('持仓已删除');
    });
  }});
}

async function showDetail(p){
  if(!state.value.funds[p.code])return notice('该基金暂无净值缓存，请先同步净值');
  selected.value=p;page.value='detail';await drawCharts();
}
async function drawCharts(){
  await nextTick();
  if(!selected.value)return;
  const fund=state.value.funds[selected.value.code];
  const history=fund?.stats?.chart||fund?.history||[];
  if(!history.length)return;
  for(const [id,field] of [['unitChart','nav'],['adjChart','adj']]){
    const values=history.map(p=>p[field]).filter(v=>v!==null&&v!==undefined);
    if(!values.length)continue;
    const context=uni.createCanvasContext(id),width=300,height=130,min=Math.min(...values),max=Math.max(...values),range=max-min||1;
    context.setStrokeStyle(field==='nav'?'#3c8864':'#9a86bb');
    context.setLineWidth(2);
    context.beginPath();
    values.forEach((v,i)=>{
      const x=10+i/(values.length-1||1)*(width-20),y=10+(max-v)/range*(height-20);
      i?context.lineTo(x,y):context.moveTo(x,y);
    });
    context.stroke();
    context.draw();
  }
}

onPullDownRefresh(async()=>{await Promise.all([loadConfig(),refresh()]);});
if(token.value){loadConfig();refresh();}
</script>

<style scoped>
.page{padding:20px 16px 36px;font-size:14px;color:#29452e}
.mast{display:flex;justify-content:space-between;align-items:center;margin-bottom:18px}
.wordmark{display:block;font-size:23px;font-weight:600}
.version{font-size:11px;color:#7e9278;letter-spacing:1px}
.env-pill{font-size:11px;padding:4px 10px;border-radius:99px;background:#e8f0e4;color:#3d6632}
.tabs{display:flex;justify-content:space-between;margin-bottom:18px;font-size:14px;color:#7c8f73;border-bottom:1px solid #e3eadb}
.tab-item{display:flex;align-items:center;gap:4px;padding:10px 4px;border-bottom:2px solid transparent}
.tab-item.active{color:#305e3c;font-weight:600;border-bottom-color:#305e3c}
.badge{background:#c56853;color:white;font-size:10px;padding:1px 6px;border-radius:99px}
.hero{background:#244c33;color:#dce9d0;border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:12px}
.hero-label{font-size:12px;color:#b3c6a2}
.total{font-size:32px;font-weight:600;color:white}
.hero-grid{display:flex;flex-wrap:wrap;gap:10px;margin-top:4px}
.hero-cell{width:47%;display:flex;flex-direction:column;gap:3px}
.hero-sub{font-size:11px;color:#b3c6a2}
.hero-val{font-size:14px;font-weight:500}
.hero-up{color:#ffd2c7}
.hero-down{color:#b9f0d2}
.strip-bar{display:flex;justify-content:space-between;align-items:center;margin:12px 0 4px}
.mini-sync{margin:0;padding:0 12px;height:30px;line-height:30px;font-size:12px;background:#e8f0e4;color:#305e3c;border-radius:6px}
.actions{display:flex;gap:8px;margin:12px 0}
.actions button{flex:1;font-size:13px;background:white;color:#4f7242;border:1px solid #dce5d3}
.card{background:white;padding:18px;border-radius:12px;border:1px solid #e3eadb;margin:12px 0;display:flex;flex-direction:column;gap:10px}
.compact-card{padding:14px 16px}
.alert-read{opacity:0.72}
.row{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:13px}
.fund-title-wrap{display:flex;flex-direction:column;gap:2px;flex:1}
.fund{font-size:15px;font-weight:600;color:#213d27}
.strong-num{font-weight:600}
.tag{font-size:11px;padding:2px 8px;border-radius:4px;background:#eef4ea;color:#446d35;flex-shrink:0}
.type-pill{font-size:12px;padding:2px 8px;border-radius:4px;background:#f4f7f1;color:#4a6047}
.status-tag{font-size:11px;padding:2px 8px;border-radius:99px;flex-shrink:0}
.status-ok{background:#e9f4ed;color:#2f7349}
.status-warn{background:#fff5e0;color:#a87420}
.status-danger{background:#fdeceb;color:#c35a4b}
.rule-threshold{font-size:24px;font-weight:600;color:#244c33}
.rule-threshold-sm{font-size:16px;font-weight:600;color:#244c33}
.desc{font-size:13px;color:#435b41;line-height:1.6}
.muted{font-size:12px;line-height:1.65;color:#73846b}
.link-text{font-size:12px;color:#305e3c;font-weight:500}
.up{color:#c56853}
.down{color:#3c8864}
.bar{height:5px;background:#eef2e7;border-radius:5px;overflow:hidden}
.bar>view{height:100%;background:#96b67d}
.bar-danger{background:#c56853!important}
.purple>view{background:#b19cd0}
.title{font-size:17px;font-weight:600;line-height:1.45}
.sub-title{font-size:14px;font-weight:600;color:#29452e}
.pill-row{display:flex;flex-wrap:wrap;gap:8px}
.top-gap{margin-top:12px}
.filter-pill{font-size:12px;padding:5px 12px;border-radius:99px;background:#edf2e8;color:#556b4f}
.filter-pill.active{background:#305e3c;color:white}
.chip-grid{display:flex;flex-wrap:wrap;gap:6px}
.fund-chip{font-size:12px;padding:5px 10px;border-radius:6px;background:#f4f7f1;border:1px solid #dce5d3;color:#3e593a}
.fund-chip.selected{background:#305e3c;color:white;border-color:#305e3c}
.applied-box{background:#f7f9f4;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px}
.applied-title{font-size:12px;color:#4a6047;font-weight:500}
.applied-chip{font-size:11px;padding:3px 8px;border-radius:4px;background:white;border:1px solid #dce5d3;color:#3e593a}
.search-input{background:#f6f8f2;border:1px solid #dce5d3;border-radius:6px;padding:9px 12px;font-size:13px}
.handbook-item{padding:10px 0;border-top:1px solid #eef2e8;display:flex;flex-direction:column;gap:4px}
.handbook-title{font-size:14px;font-weight:600;color:#244c33}
.help-box{background:#f7f9f4;border:1px solid #e2e9d8;border-radius:6px;padding:10px;display:flex;flex-direction:column;gap:6px}
.channel-row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid #eef2e8}
.channel-info{display:flex;flex-direction:column;gap:2px}
.channel-btns{display:flex;gap:6px}
.mini-btn{margin:0;padding:0 10px;height:28px;line-height:28px;font-size:12px;background:#edf3e6;color:#4f7242}
.divider{height:1px;background:#eef2e8;margin:4px 0}
.detail-grid{display:flex;flex-wrap:wrap;gap:8px;background:#f7f9f4;padding:10px;border-radius:8px}
.detail-cell{width:48%;display:flex;flex-direction:column;gap:2px}
.detail-val{font-size:16px;font-weight:600}
.disclaimer{display:block;font-size:11px;line-height:1.85;color:#93a189;margin-top:20px}
.primary{background:#305e3c;color:white;width:100%}
.overlay{position:fixed;inset:0;background:#14251e99;display:flex;align-items:center;justify-content:center;padding:14px;z-index:20}
.sheet{max-height:88vh;overflow:auto;box-sizing:border-box;width:100%;background:white;border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:10px}
.field-label{font-size:12px;font-weight:600;color:#3d5839;margin-top:4px}
.sheet input,.picker,.textarea{background:#f6f8f2;border:1px solid #dbe4d0;border-radius:6px;padding:10px 12px;min-height:22px;font-size:14px;width:100%;box-sizing:border-box}
.textarea{min-height:70px}
.import-area{min-height:140px}
.warning{font-size:12px;color:#9e742d;background:#fff8e8;padding:10px 12px;line-height:1.65;border-radius:6px}
.preview{display:flex;flex-direction:column;gap:8px;border-bottom:1px solid #e2e9d8;padding-bottom:12px}
.chart{width:300px;height:130px;max-width:100%}
.login{padding:26px 20px}
.card button{font-size:13px;background:#edf3e6;color:#4c6e3d}
.card button.primary{background:#305e3c;color:white}
.row-actions{display:flex;gap:8px;margin-top:4px}
.row-actions button{flex:1}
.danger-btn{background:#fdf2f0!important;color:#c35a4b!important}
.strategy-item{padding:12px 0;border-bottom:1px solid #eef2e8;display:flex;flex-direction:column;gap:6px}
.strategy-item:last-child{border-bottom:0;padding-bottom:0}
</style>
