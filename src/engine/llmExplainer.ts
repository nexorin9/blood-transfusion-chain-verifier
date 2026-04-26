/**
 * LLM 说明生成器（Mock）
 * 为每个缺失节点生成自然语言解释和整改建议文本
 * 使用模板 + 变量替换，不调用真实 API
 */

import {
  MissingNode,
  ExplanationItem,
  ChainVerificationResult,
  VerificationReport,
  NodeType,
  RiskLevel
} from '../types';
import { VerificationConfig } from '../config/verificationConfig';

// 输出格式类型
export type OutputFormat = 'plain' | 'markdown';

export interface LlmExplainerOptions {
  format?: OutputFormat;
  verbose?: boolean;
  includeTimestamp?: boolean;
  locale?: string;
}

// 五签节点说明模板
interface NodeTemplate {
  explanationTemplate: string;
  suggestionTemplate: string;
  riskContextTemplate: string;
}

// 模板库
const NODE_TEMPLATES: Record<NodeType, NodeTemplate> = {
  [NodeType.ORDER]: {
    explanationTemplate: `【医嘱下达】患者 {{patientId}} 的输血医嘱下达记录缺失。医嘱下达是输血闭环的起点，包含血型开具、血液品种、数量等关键信息。该节点通常由主治医生在HIS系统中开立。`,
    suggestionTemplate: `建议措施：联系开立医嘱的医生或信息科，从HIS系统补充导出医嘱下达记录，并确认是否因接口传输问题导致数据丢失。`,
    riskContextTemplate: `缺失医嘱下达记录可能导致整个输血流程无法追溯，属于高风险缺失。`
  },
  [NodeType.VERIFY]: {
    explanationTemplate: `【输血前核对】患者 {{patientId}} 的输血前核对（"三查八对"）记录缺失。根据《临床输血技术规范》，护士须在输血前严格核对患者血型、血液品种、血袋编号等信息，并双人签字确认。`,
    suggestionTemplate: `建议措施：联系护理部或相关护士，从护理系统补充核对记录；若记录已遗失，需由当时执行护士书面说明情况并存入病案。`,
    riskContextTemplate: `输血前核对是保障患者安全的关键环节，缺失该记录可能引发输血安全事故。`
  },
  [NodeType.PRE_TRANSFUSION]: {
    explanationTemplate: `【输血前准备】患者 {{patientId}} 的输血前准备工作记录缺失。输血前准备包括输血器选择、生理盐水预冲、患者身份再次确认等步骤，是安全输血的重要保障。`,
    suggestionTemplate: `建议措施：联系输血科或病区护士长，确认输血前准备的具体执行情况，必要时补充操作记录或说明。`,
    riskContextTemplate: `缺失输血前准备记录可能影响输血不良事件的归因分析。`
  },
  [NodeType.DURING_TRANSFUSION]: {
    explanationTemplate: `【输血中巡视】患者 {{patientId}} 的输血中巡视记录缺失。根据护理要求，护士须在输血开始后15分钟内进行首次巡视，之后每30分钟巡视一次，观察患者有无输血反应。`,
    suggestionTemplate: `建议措施：补充完善输血中巡视记录；若巡视确有执行但未记录，需由责任护士补记并注明"补录"及补录时间。`,
    riskContextTemplate: `输血中巡视记录是早期发现输血反应的关键依据，缺失会影响不良反应调查。`
  },
  [NodeType.POST_TRANSFUSION]: {
    explanationTemplate: `【输血后记录】患者 {{patientId}} 的输血后观察记录缺失。输血后须记录患者输血结束时间、输血量、滴速、有无不良反应等内容，并完成输血反应回报单。`,
    suggestionTemplate: `建议措施：联系责任护士补充输血后记录；如患者已出院，需查阅病案或联系患者确认输血后情况，并形成书面说明。`,
    riskContextTemplate: `输血后记录是闭环的最后环节，缺失将导致整个输血过程无法完整追溯。`
  }
};

// 全局报告模板
const FULL_REPORT_TEMPLATE = `# 输血闭环五签验证报告

## 基本信息
- **患者ID**: {{patientId}}
- **输血ID**: {{transfusionId}}
- **报告生成时间**: {{generatedAt}}
- **完整性评分**: {{completenessScore}}%
- **风险等级**: {{riskLevel}}

## 验证摘要
- 总节点数: {{totalNodes}}
- 已完成节点: {{presentNodes}}
- 缺失节点: {{missingNodes}}
- 异常记录: {{anomalyRecords}}

## 缺失节点详情
{{missingNodesDetail}}

## 整改建议
{{recommendations}}

## 节点说明
{{explanations}}
`;

/**
 * LLM 说明生成器类（Mock）
 */
export class LlmExplainer {
  private config: VerificationConfig;
  private options: LlmExplainerOptions;

  constructor(config?: VerificationConfig, options?: LlmExplainerOptions) {
    this.config = config || new VerificationConfig();
    this.options = {
      format: 'markdown',
      verbose: false,
      includeTimestamp: true,
      locale: 'zh-CN',
      ...options
    };
  }

  /**
   * 生成单个节点的说明
   */
  generateExplanation(node: MissingNode, patientId: string): ExplanationItem {
    const nodeTemplate = NODE_TEMPLATES[node.nodeType];
    const template = nodeTemplate || this.getDefaultTemplate(node);

    return {
      nodeId: node.nodeId,
      nodeName: node.nodeName,
      explanation: this.fillTemplate(template.explanationTemplate, {
        patientId,
        nodeName: node.nodeName,
        nodeId: node.nodeId
      }),
      suggestion: this.fillTemplate(template.suggestionTemplate, {
        patientId,
        nodeName: node.nodeName,
        nodeId: node.nodeId
      }),
      templateUsed: node.nodeType
    };
  }

  /**
   * 生成完整报告文本
   */
  generateFullReport(result: ChainVerificationResult): string {
    const { chain, missingNodes, completenessScore, riskLevel, anomalyRecords } = result;
    const explanations = this.generateExplanations(missingNodes, chain.patientId);

    if (this.options.format === 'plain') {
      return this.generatePlainReport(result, explanations);
    }

    return this.generateMarkdownReport(result, explanations);
  }

  /**
   * 生成 Markdown 格式报告
   */
  private generateMarkdownReport(
    result: ChainVerificationResult,
    explanations: ExplanationItem[]
  ): string {
    const { chain, missingNodes, completenessScore, riskLevel, anomalyRecords, recommendations } = result;

    let report = FULL_REPORT_TEMPLATE;

    // 替换基本变量
    report = this.fillTemplate(report, {
      patientId: chain.patientId,
      transfusionId: chain.transfusionId,
      generatedAt: new Date().toLocaleString('zh-CN'),
      completenessScore: completenessScore.toString(),
      riskLevel: this.formatRiskLevel(riskLevel),
      totalNodes: chain.nodes.length.toString(),
      presentNodes: (chain.nodes.length - missingNodes.length).toString(),
      missingNodes: missingNodes.length.toString(),
      anomalyRecords: anomalyRecords.length.toString()
    });

    // 缺失节点详情
    const missingNodesDetail = missingNodes.map(node => {
      let detail = `### ${node.nodeName} (${node.nodeId})\n`;
      detail += `- **节点类型**: ${node.nodeType}\n`;
      detail += `- **严重程度**: ${node.severity}\n`;
      detail += `- **原因**: ${node.reason}\n`;
      if (node.expectedTimeRange) {
        detail += `- **期望时间**: ${node.expectedTimeRange.earliest.toLocaleString('zh-CN')} ~ ${node.expectedTimeRange.latest.toLocaleString('zh-CN')}\n`;
      }
      return detail;
    }).join('\n');

    report = report.replace('{{missingNodesDetail}}', missingNodesDetail || '无缺失节点');

    // 整改建议
    const recommendationsText = recommendations.map((rec, idx) => `${idx + 1}. ${rec}`).join('\n');
    report = report.replace('{{recommendations}}', recommendationsText || '无');

    // 节点说明
    const explanationsText = explanations.map(exp => {
      let text = `### ${exp.nodeName}\n`;
      text += `**说明**: ${exp.explanation}\n`;
      text += `**建议**: ${exp.suggestion}\n`;
      return text;
    }).join('\n\n');

    report = report.replace('{{explanations}}', explanationsText || '无');

    return report;
  }

  /**
   * 生成纯文本格式报告
   */
  private generatePlainReport(
    result: ChainVerificationResult,
    explanations: ExplanationItem[]
  ): string {
    const { chain, missingNodes, completenessScore, riskLevel, anomalyRecords, recommendations } = result;

    const lines: string[] = [];

    lines.push('='.repeat(60));
    lines.push('输血闭环五签验证报告');
    lines.push('='.repeat(60));
    lines.push('');

    lines.push('【基本信息】');
    lines.push(`  患者ID: ${chain.patientId}`);
    lines.push(`  输血ID: ${chain.transfusionId}`);
    lines.push(`  报告生成: ${new Date().toLocaleString('zh-CN')}`);
    lines.push(`  完整性评分: ${completenessScore}%`);
    lines.push(`  风险等级: ${this.formatRiskLevel(riskLevel)}`);
    lines.push('');

    lines.push('【验证摘要】');
    lines.push(`  总节点数: ${chain.nodes.length}`);
    lines.push(`  已完成节点: ${chain.nodes.length - missingNodes.length}`);
    lines.push(`  缺失节点: ${missingNodes.length}`);
    lines.push(`  异常记录: ${anomalyRecords.length}`);
    lines.push('');

    if (missingNodes.length > 0) {
      lines.push('【缺失节点详情】');
      for (const node of missingNodes) {
        lines.push(`  - ${node.nodeName} (${node.nodeType}) [${node.severity}]`);
        lines.push(`    原因: ${node.reason}`);
        if (node.expectedTimeRange) {
          lines.push(`    期望时间: ${node.expectedTimeRange.earliest.toLocaleString('zh-CN')} ~ ${node.expectedTimeRange.latest.toLocaleString('zh-CN')}`);
        }
      }
      lines.push('');
    }

    if (recommendations.length > 0) {
      lines.push('【整改建议】');
      recommendations.forEach((rec, idx) => {
        lines.push(`  ${idx + 1}. ${rec}`);
      });
      lines.push('');
    }

    if (explanations.length > 0) {
      lines.push('【节点说明】');
      for (const exp of explanations) {
        lines.push(`  ${exp.nodeName}:`);
        lines.push(`    说明: ${exp.explanation}`);
        lines.push(`    建议: ${exp.suggestion}`);
      }
      lines.push('');
    }

    lines.push('='.repeat(60));

    return lines.join('\n');
  }

  /**
   * 为缺失节点列表生成说明
   */
  generateExplanations(missingNodes: MissingNode[], patientId: string): ExplanationItem[] {
    return missingNodes.map(node => this.generateExplanation(node, patientId));
  }

  /**
   * 生成验证报告（包含说明项）
   */
  generateVerificationReport(result: ChainVerificationResult): VerificationReport {
    const { chain, missingNodes, completenessScore, riskLevel, anomalyRecords } = result;
    const explanations = this.generateExplanations(missingNodes, chain.patientId);

    return {
      transfusionId: chain.transfusionId,
      patientId: chain.patientId,
      generatedAt: new Date(),
      summary: {
        totalNodes: chain.nodes.length,
        presentNodes: chain.nodes.length - missingNodes.length,
        missingNodes: missingNodes.length,
        completenessScore,
        riskLevel
      },
      chainDetails: result,
      explanations
    };
  }

  /**
   * 模板变量替换
   */
  fillTemplate(template: string, variables: Record<string, string>): string {
    let result = template;
    for (const [key, value] of Object.entries(variables)) {
      result = result.replace(new RegExp(`{{${key}}}`, 'g'), value);
    }
    return result;
  }

  /**
   * 获取默认模板（当节点类型不匹配时使用）
   */
  private getDefaultTemplate(node: MissingNode): NodeTemplate {
    return {
      explanationTemplate: `【${node.nodeName}】患者 {{patientId}} 的${node.nodeName}记录缺失。`,
      suggestionTemplate: `建议措施：联系相关系统或责任人补充${node.nodeName}记录，并排查数据接口问题。`,
      riskContextTemplate: `缺失${node.nodeName}记录可能影响输血流程的完整性和可追溯性。`
    };
  }

  /**
   * 格式化风险等级（中文）
   */
  private formatRiskLevel(level: RiskLevel): string {
    const levelNames: Record<RiskLevel, string> = {
      'LOW': '低风险',
      'MEDIUM': '中等风险',
      'HIGH': '高风险',
      'CRITICAL': '严重风险'
    };
    return levelNames[level] || level;
  }

  /**
   * 生成风险上下文说明
   */
  generateRiskContext(missingNodes: MissingNode[]): string {
    if (missingNodes.length === 0) {
      return '所有节点均已完整记录，输血闭环验证通过。';
    }

    const criticalNodes = missingNodes.filter(n => n.severity === 'ERROR');
    const warningNodes = missingNodes.filter(n => n.severity === 'WARNING');

    const contexts: string[] = [];

    if (criticalNodes.length > 0) {
      contexts.push(`存在 ${criticalNodes.length} 个必需节点缺失，包括：${criticalNodes.map(n => n.nodeName).join('、')}。`);
    }

    if (warningNodes.length > 0) {
      contexts.push(`存在 ${warningNodes.length} 个可选节点缺失，包括：${warningNodes.map(n => n.nodeName).join('、')}。`);
    }

    // 总体风险描述
    if (criticalNodes.length >= 3) {
      contexts.push('整体风险评估为严重，建议立即补充缺失记录并进行质量分析。');
    } else if (criticalNodes.length >= 1) {
      contexts.push('整体风险评估为中等偏高，建议尽快完善缺失记录。');
    } else if (warningNodes.length >= 1) {
      contexts.push('整体风险评估为低，建议关注并逐步完善可选节点记录。');
    }

    return contexts.join(' ');
  }

  /**
   * 生成差异归因说明（mock）
   * 针对同一输血事件在不同系统中的记录差异进行解释
   */
  generateDataDiscrepancyExplanation(
    nodeName: string,
    systemRecords: string[],
    discrepancy: string
  ): string {
    return `【数据差异说明】${nodeName}在多系统间存在记录差异：\n` +
      `涉及系统：${systemRecords.join('、')}\n` +
      `差异描述：${discrepancy}\n` +
      `可能原因：\n` +
      `1. 不同系统数据同步存在时间差；\n` +
      `2. 各系统对同一操作的数据采集口径不同；\n` +
      `3. 手工录入与自动采集混合导致的数据不一致。\n` +
      `建议：以病历记录为准，联系信息科核实接口数据。`;
  }
}

export default LlmExplainer;
