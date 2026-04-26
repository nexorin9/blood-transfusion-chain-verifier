/**
 * HTML 报告生成器
 * 生成可视化的输血验证链HTML报告
 * 包含验证链时间线、缺失节点标记、完整性评分仪表盘
 */

import {
  ChainVerificationResult,
  VerificationChain,
  MissingNode,
  AnomalyRecord,
  RiskLevel,
  BloodTransfusionEvent,
  NodeType
} from '../types';
import * as fs from 'fs';
import * as path from 'path';

export interface HtmlReporterOptions {
  title?: string;
  includeCss?: boolean;
  includeTimeline?: boolean;
  includeCharts?: boolean;
  printFriendly?: boolean;
  locale?: string;
}

const RISK_COLORS: Record<RiskLevel, { bg: string; text: string; border: string }> = {
  'LOW': { bg: '#d4edda', text: '#155724', border: '#c3e6cb' },
  'MEDIUM': { bg: '#fff3cd', text: '#856404', border: '#ffeaa7' },
  'HIGH': { bg: '#f8d7da', text: '#721c24', border: '#f5c6cb' },
  'CRITICAL': { bg: '#d6d8d8', text: '#1b1b1b', border: '#bbb8b9' }
};

const NODE_COLORS: Record<NodeType, string> = {
  [NodeType.ORDER]: '#4361ee',
  [NodeType.VERIFY]: '#7209b7',
  [NodeType.PRE_TRANSFUSION]: '#3a0ca3',
  [NodeType.DURING_TRANSFUSION]: '#f72585',
  [NodeType.POST_TRANSFUSION]: '#4cc9f0'
};

export class HtmlReporter {
  private options: HtmlReporterOptions;

  constructor(options?: HtmlReporterOptions) {
    this.options = {
      title: '输血闭环五签验证报告',
      includeCss: true,
      includeTimeline: true,
      includeCharts: true,
      printFriendly: true,
      locale: 'zh-CN',
      ...options
    };
  }

  /**
   * 生成完整 HTML 报告
   */
  generateReport(results: ChainVerificationResult[]): string {
    const htmlParts: string[] = [];

    // HTML 头部
    htmlParts.push(this.renderHtmlHead());

    // 报告标题
    htmlParts.push(this.renderHeader(results));

    // 摘要卡片
    htmlParts.push(this.renderSummarySection(results));

    // 时间线
    if (this.options.includeTimeline) {
      htmlParts.push(this.renderTimelineSection(results));
    }

    // 缺失节点详情
    htmlParts.push(this.renderMissingNodesSection(results));

    // 异常记录
    htmlParts.push(this.renderAnomaliesSection(results));

    // 整改建议
    htmlParts.push(this.renderRecommendationsSection(results));

    // 页脚
    htmlParts.push(this.renderFooter());

    // 关闭 HTML
    htmlParts.push('</html>');

    return htmlParts.join('\n');
  }

  /**
   * 保存报告到文件
   */
  saveReport(results: ChainVerificationResult[], outputPath: string): void {
    const html = this.generateReport(results);
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(outputPath, html, 'utf-8');
  }

  /**
   * 渲染 HTML 头部
   */
  private renderHtmlHead(): string {
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${this.options.title}</title>
  ${this.options.includeCss ? this.renderCss() : ''}
</head>
<body>
  <div class="container">`;
  }

  /**
   * 渲染 CSS 样式
   */
  private renderCss(): string {
    return `<style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      background: #f5f7fa;
      color: #333;
      line-height: 1.6;
    }
    .container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 20px;
    }
    .header {
      background: linear-gradient(135deg, #4361ee 0%, #3a0ca3 100%);
      color: white;
      padding: 30px;
      border-radius: 12px;
      margin-bottom: 24px;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
    }
    .header h1 {
      font-size: 28px;
      margin-bottom: 8px;
    }
    .header .subtitle {
      opacity: 0.9;
      font-size: 14px;
    }
    .card {
      background: white;
      border-radius: 12px;
      padding: 24px;
      margin-bottom: 24px;
      box-shadow: 0 2px 4px rgba(0,0,0,0.05);
    }
    .card-title {
      font-size: 18px;
      font-weight: 600;
      color: #1a1a2e;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 2px solid #f0f0f0;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
    }
    .summary-card {
      padding: 20px;
      border-radius: 10px;
      text-align: center;
    }
    .summary-card .value {
      font-size: 36px;
      font-weight: 700;
      margin-bottom: 4px;
    }
    .summary-card .label {
      font-size: 14px;
      color: #666;
    }
    .score-card {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
    }
    .score-card .value {
      color: white;
    }
    .risk-card {
      color: white;
    }
    .risk-LOW { background: linear-gradient(135deg, #56ab2f 0%, #a8e063 100%); }
    .risk-MEDIUM { background: linear-gradient(135deg, #f7971e 0%, #ffd200 100%); }
    .risk-HIGH { background: linear-gradient(135deg, #eb3349 0%, #f45c43 100%); }
    .risk-CRITICAL { background: linear-gradient(135deg, #434343 0%, #000000 100%); }
    .timeline {
      position: relative;
      padding: 20px 0;
    }
    .timeline::before {
      content: '';
      position: absolute;
      left: 20px;
      top: 0;
      bottom: 0;
      width: 4px;
      background: #e0e0e0;
      border-radius: 2px;
    }
    .timeline-item {
      position: relative;
      padding-left: 60px;
      padding-bottom: 30px;
    }
    .timeline-item:last-child {
      padding-bottom: 0;
    }
    .timeline-dot {
      position: absolute;
      left: 8px;
      top: 0;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-size: 12px;
      font-weight: bold;
      box-shadow: 0 2px 4px rgba(0,0,0,0.2);
    }
    .timeline-dot.present {
      background: #28a745;
    }
    .timeline-dot.missing {
      background: #dc3545;
    }
    .timeline-content {
      background: #f8f9fa;
      padding: 16px;
      border-radius: 8px;
      border-left: 4px solid #ccc;
    }
    .timeline-content.present {
      border-left-color: #28a745;
    }
    .timeline-content.missing {
      border-left-color: #dc3545;
      background: #fff5f5;
    }
    .timeline-title {
      font-weight: 600;
      margin-bottom: 4px;
    }
    .timeline-time {
      font-size: 12px;
      color: #666;
      margin-bottom: 8px;
    }
    .timeline-detail {
      font-size: 13px;
      color: #555;
    }
    .missing-list {
      list-style: none;
    }
    .missing-item {
      padding: 16px;
      margin-bottom: 12px;
      border-radius: 8px;
      border-left: 4px solid;
    }
    .missing-item.ERROR {
      background: #fff5f5;
      border-left-color: #dc3545;
    }
    .missing-item.WARNING {
      background: #fffbf0;
      border-left-color: #ffc107;
    }
    .missing-item-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }
    .missing-item-title {
      font-weight: 600;
    }
    .severity-badge {
      padding: 4px 10px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 500;
    }
    .severity-badge.ERROR {
      background: #dc3545;
      color: white;
    }
    .severity-badge.WARNING {
      background: #ffc107;
      color: #333;
    }
    .missing-item-reason {
      font-size: 14px;
      color: #666;
    }
    .recommendation-list {
      list-style: none;
      counter-reset: rec-counter;
    }
    .recommendation-item {
      padding: 12px 16px;
      margin-bottom: 10px;
      background: #f8f9fa;
      border-radius: 8px;
      position: relative;
      padding-left: 44px;
    }
    .recommendation-item::before {
      counter-increment: rec-counter;
      content: counter(rec-counter);
      position: absolute;
      left: 12px;
      top: 50%;
      transform: translateY(-50%);
      width: 24px;
      height: 24px;
      background: #4361ee;
      color: white;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: bold;
    }
    .anomaly-item {
      padding: 12px 16px;
      margin-bottom: 10px;
      background: #fff5f5;
      border-radius: 8px;
      border-left: 4px solid #eb3349;
    }
    .anomaly-type {
      font-weight: 600;
      color: #eb3349;
      margin-bottom: 4px;
    }
    .patient-section {
      background: white;
      border-radius: 12px;
      padding: 24px;
      margin-bottom: 24px;
      box-shadow: 0 2px 4px rgba(0,0,0,0.05);
    }
    .patient-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 20px;
    }
    .patient-id {
      font-size: 20px;
      font-weight: 600;
    }
    .transfusion-id {
      font-size: 14px;
      color: #666;
    }
    .empty-state {
      text-align: center;
      padding: 60px 20px;
      color: #666;
    }
    .empty-state-icon {
      font-size: 48px;
      margin-bottom: 16px;
    }
    ${this.options.printFriendly ? `
    @media print {
      body { background: white; }
      .card { box-shadow: none; border: 1px solid #ddd; }
      .header { background: #4361ee !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
    ` : ''}
  </style>`;
  }

  /**
   * 渲染页头
   */
  private renderHeader(results: ChainVerificationResult[]): string {
    const generatedAt = new Date().toLocaleString('zh-CN');
    return `
    <div class="header">
      <h1>${this.options.title}</h1>
      <div class="subtitle">生成时间: ${generatedAt} | 共 ${results.length} 条输血记录</div>
    </div>`;
  }

  /**
   * 渲染摘要区域
   */
  private renderSummarySection(results: ChainVerificationResult[]): string {
    let totalNodes = 0;
    let totalMissing = 0;
    let totalAnomalies = 0;
    let criticalCount = 0;
    let highCount = 0;
    let mediumCount = 0;
    let lowCount = 0;

    for (const result of results) {
      totalNodes += result.chain.nodes.length;
      totalMissing += result.missingNodes.length;
      totalAnomalies += result.anomalyRecords.length;

      switch (result.riskLevel) {
        case 'CRITICAL': criticalCount++; break;
        case 'HIGH': highCount++; break;
        case 'MEDIUM': mediumCount++; break;
        case 'LOW': lowCount++; break;
      }
    }

    const avgScore = results.length > 0
      ? Math.round(results.reduce((sum, r) => sum + r.completenessScore, 0) / results.length)
      : 0;

    const overallRisk = this.getOverallRisk(results);

    return `
    <div class="card">
      <div class="card-title">验证摘要</div>
      <div class="summary-grid">
        <div class="summary-card score-card">
          <div class="value">${avgScore}%</div>
          <div class="label">平均完整性评分</div>
        </div>
        <div class="summary-card">
          <div class="value">${totalMissing}</div>
          <div class="label">缺失节点总数</div>
        </div>
        <div class="summary-card">
          <div class="value">${totalAnomalies}</div>
          <div class="label">异常记录数</div>
        </div>
        <div class="summary-card risk-card risk-${overallRisk}">
          <div class="value">${this.formatRiskLevel(overallRisk)}</div>
          <div class="label">总体风险等级</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">风险分布</div>
      <div class="summary-grid">
        ${criticalCount > 0 ? `
        <div class="summary-card risk-CRITICAL">
          <div class="value">${criticalCount}</div>
          <div class="label">严重风险</div>
        </div>` : ''}
        ${highCount > 0 ? `
        <div class="summary-card risk-HIGH">
          <div class="value">${highCount}</div>
          <div class="label">高风险</div>
        </div>` : ''}
        ${mediumCount > 0 ? `
        <div class="summary-card risk-MEDIUM">
          <div class="value">${mediumCount}</div>
          <div class="label">中等风险</div>
        </div>` : ''}
        ${lowCount > 0 ? `
        <div class="summary-card risk-LOW">
          <div class="value">${lowCount}</div>
          <div class="label">低风险</div>
        </div>` : ''}
      </div>
    </div>`;
  }

  /**
   * 渲染时间线区域
   */
  private renderTimelineSection(results: ChainVerificationResult[]): string {
    const timelineHtml = results.map((result, index) => {
      return this.renderPatientTimeline(result, index);
    }).join('<hr style="border: none; border-top: 1px dashed #ddd; margin: 30px 0;">');

    return `
    <div class="card">
      <div class="card-title">验证链时间线</div>
      <div class="timeline">
        ${timelineHtml}
      </div>
    </div>`;
  }

  /**
   * 渲染单个患者的时间线
   */
  private renderPatientTimeline(result: ChainVerificationResult, index: number): string {
    const { chain, missingNodes } = result;
    const missingNodeIds = new Set(missingNodes.map(n => n.nodeId));

    const nodeItems = chain.nodes.map((node, nodeIndex) => {
      const hasEvent = chain.events.some(e => e.eventType === node.nodeType);
      const isMissing = missingNodeIds.has(node.nodeId);
      const status = hasEvent && !isMissing ? 'present' : 'missing';
      const events = chain.events.filter(e => e.eventType === node.nodeType);

      let timeStr = '-';
      let detailStr = '-';

      if (events.length > 0) {
        const event = events[0];
        timeStr = this.formatTime(event.eventTime);
        detailStr = this.formatEventDetails(event);
      } else if (isMissing) {
        const missingNode = missingNodes.find(n => n.nodeId === node.nodeId);
        if (missingNode?.expectedTimeRange) {
          timeStr = `${this.formatTime(missingNode.expectedTimeRange.earliest)} ~ ${this.formatTime(missingNode.expectedTimeRange.latest)}`;
        }
      }

      const bgColor = NODE_COLORS[node.nodeType] || '#666';

      return `
      <div class="timeline-item">
        <div class="timeline-dot ${status}" style="background: ${status === 'present' ? bgColor : '#dc3545'}">
          ${nodeIndex + 1}
        </div>
        <div class="timeline-content ${status}">
          <div class="timeline-title">${node.nodeName}</div>
          <div class="timeline-time">${timeStr}</div>
          <div class="timeline-detail">${status === 'present' ? detailStr : (isMissing ? `<span style="color:#dc3545">缺失 - ${missingNodes.find(n => n.nodeId === node.nodeId)?.reason || ''}</span>` : detailStr)}</div>
        </div>
      </div>`;
    }).join('');

    return `
    <div class="patient-section" id="patient-${index}">
      <div class="patient-header">
        <div>
          <div class="patient-id">患者 ID: ${chain.patientId}</div>
          <div class="transfusion-id">输血 ID: ${chain.transfusionId}</div>
        </div>
        <div>
          <span class="severity-badge ${result.riskLevel === 'CRITICAL' || result.riskLevel === 'HIGH' ? 'ERROR' : result.riskLevel === 'MEDIUM' ? 'WARNING' : ''}" style="background:${RISK_COLORS[result.riskLevel].bg};color:${RISK_COLORS[result.riskLevel].text}">
            ${this.formatRiskLevel(result.riskLevel)}
          </span>
        </div>
      </div>
      <div class="timeline">
        ${nodeItems}
      </div>
    </div>`;
  }

  /**
   * 渲染缺失节点区域
   */
  private renderMissingNodesSection(results: ChainVerificationResult[]): string {
    const hasMissing = results.some(r => r.missingNodes.length > 0);

    if (!hasMissing) {
      return `
    <div class="card">
      <div class="card-title">缺失节点</div>
      <div class="empty-state">
        <div class="empty-state-icon">&#10004;</div>
        <div>所有节点验证通过，无缺失节点</div>
      </div>
    </div>`;
    }

    const missingHtml = results.map(result => {
      const { chain, missingNodes } = result;
      if (missingNodes.length === 0) return '';

      return `
      <div style="margin-bottom: 20px;">
        <div style="font-weight: 600; margin-bottom: 12px; color: #333;">
          患者 ${chain.patientId} / 输血 ${chain.transfusionId}
        </div>
        <ul class="missing-list">
          ${missingNodes.map(node => `
          <li class="missing-item ${node.severity}">
            <div class="missing-item-header">
              <span class="missing-item-title">${node.nodeName}</span>
              <span class="severity-badge ${node.severity}">${node.severity === 'ERROR' ? '必需' : '可选'}</span>
            </div>
            <div class="missing-item-reason">${node.reason}</div>
            ${node.expectedTimeRange ? `<div class="missing-item-reason">期望时间: ${this.formatTime(node.expectedTimeRange.earliest)} ~ ${this.formatTime(node.expectedTimeRange.latest)}</div>` : ''}
          </li>`).join('')}
        </ul>
      </div>`;
    }).join('');

    return `
    <div class="card">
      <div class="card-title">缺失节点详情</div>
      ${missingHtml}
    </div>`;
  }

  /**
   * 渲染异常记录区域
   */
  private renderAnomaliesSection(results: ChainVerificationResult[]): string {
    const hasAnomalies = results.some(r => r.anomalyRecords.length > 0);

    if (!hasAnomalies) {
      return `
    <div class="card">
      <div class="card-title">异常记录</div>
      <div class="empty-state">
        <div class="empty-state-icon">&#10004;</div>
        <div>未检测到异常记录</div>
      </div>
    </div>`;
    }

    const anomalyHtml = results.map(result => {
      const { chain, anomalyRecords } = result;
      if (anomalyRecords.length === 0) return '';

      return `
      <div style="margin-bottom: 20px;">
        <div style="font-weight: 600; margin-bottom: 12px; color: #333;">
          患者 ${chain.patientId} / 输血 ${chain.transfusionId}
        </div>
        ${anomalyRecords.map(anomaly => `
        <div class="anomaly-item">
          <div class="anomaly-type">${this.getAnomalyTypeName(anomaly.anomalyType)}</div>
          <div>${anomaly.description}</div>
        </div>`).join('')}
      </div>`;
    }).join('');

    return `
    <div class="card">
      <div class="card-title">异常记录</div>
      ${anomalyHtml}
    </div>`;
  }

  /**
   * 渲染整改建议区域
   */
  private renderRecommendationsSection(results: ChainVerificationResult[]): string {
    const allRecommendations = results.flatMap(r => r.recommendations);
    const uniqueRecommendations = [...new Set(allRecommendations)];

    return `
    <div class="card">
      <div class="card-title">整改建议</div>
      <ul class="recommendation-list">
        ${uniqueRecommendations.map(rec => `
        <li class="recommendation-item">${rec}</li>`).join('')}
      </ul>
    </div>`;
  }

  /**
   * 渲染页脚
   */
  private renderFooter(): string {
    const generatedAt = new Date().toLocaleString('zh-CN');
    return `
    <div style="text-align: center; padding: 20px; color: #999; font-size: 12px;">
      <div>输血闭环五签验证链回放系统 | Generated at ${generatedAt}</div>
      <div style="margin-top: 4px;">本报告由系统自动生成，仅供内部质量管控使用</div>
    </div>`;
  }

  /**
   * 格式化时间
   */
  private formatTime(date: Date): string {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
      return '-';
    }
    return date.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  /**
   * 格式化事件详情
   */
  private formatEventDetails(event: BloodTransfusionEvent): string {
    const parts: string[] = [];

    if (event.details?.nurseName) {
      parts.push(`护士: ${event.details.nurseName}`);
    }
    if (event.details?.doctorName) {
      parts.push(`医生: ${event.details.doctorName}`);
    }
    if (event.details?.bloodUnitNo) {
      parts.push(`血袋号: ${event.details.bloodUnitNo}`);
    }
    if (event.details?.amount) {
      parts.push(`输血量: ${event.details.amount}`);
    }
    if (event.details?.department) {
      parts.push(`科室: ${event.details.department}`);
    }

    return parts.length > 0 ? parts.join(' | ') : `来源: ${event.sourceSystem}`;
  }

  /**
   * 获取异常类型名称
   */
  private getAnomalyTypeName(type: string): string {
    const typeNames: Record<string, string> = {
      'TIME_REVERSAL': '时间逆序',
      'MISSING_NODE': '节点缺失',
      'INTERVAL_TOO_LONG': '间隔过长',
      'INTERVAL_TOO_SHORT': '间隔过短',
      'DATA_MISMATCH': '数据不匹配',
      'DUPLICATE_EVENT': '重复事件'
    };
    return typeNames[type] || type;
  }

  /**
   * 格式化风险等级
   */
  private formatRiskLevel(level: RiskLevel): string {
    const levelNames: Record<RiskLevel, string> = {
      'LOW': '低',
      'MEDIUM': '中',
      'HIGH': '高',
      'CRITICAL': '严重'
    };
    return levelNames[level] || level;
  }

  /**
   * 获取总体风险等级
   */
  private getOverallRisk(results: ChainVerificationResult[]): RiskLevel {
    if (results.some(r => r.riskLevel === 'CRITICAL')) return 'CRITICAL';
    if (results.some(r => r.riskLevel === 'HIGH')) return 'HIGH';
    if (results.some(r => r.riskLevel === 'MEDIUM')) return 'MEDIUM';
    return 'LOW';
  }
}

export default HtmlReporter;
