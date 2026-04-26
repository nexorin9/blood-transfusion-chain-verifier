/**
 * 验证结果构建器
 * 将验证引擎的输出构建为标准化的 ChainVerificationResult
 * 包含缺失节点列表、完整性评分、风险等级、整改建议
 */

import {
  ChainVerificationResult,
  MissingNode,
  AnomalyRecord,
  RiskLevel,
  VerificationChain,
  ExplanationItem
} from '../types';
import { VerificationConfig } from '../config/verificationConfig';

export interface ResultBuilderOptions {
  includeExplanations?: boolean;  // 是否包含LLM说明（mock）
  verbose?: boolean;              // 详细输出模式
}

/**
 * 验证结果构建器类
 */
export class ResultBuilder {
  private config: VerificationConfig;
  private options: ResultBuilderOptions;

  constructor(config?: VerificationConfig, options?: ResultBuilderOptions) {
    this.config = config || new VerificationConfig();
    this.options = {
      includeExplanations: false,
      verbose: false,
      ...options
    };
  }

  /**
   * 构建验证结果
   * @param chain 验证链
   * @param missingNodes 缺失节点列表
   * @param anomalyRecords 异常记录列表
   * @returns 标准化的验证结果
   */
  buildResult(
    chain: VerificationChain,
    missingNodes: MissingNode[],
    anomalyRecords: AnomalyRecord[]
  ): ChainVerificationResult {
    // 计算风险等级
    const riskLevel = this.calculateRiskLevel(missingNodes, anomalyRecords);

    // 生成整改建议
    const recommendations = this.generateRecommendations(missingNodes, anomalyRecords);

    return {
      chain,
      missingNodes,
      completenessScore: chain.completenessScore,
      riskLevel,
      recommendations,
      anomalyRecords
    };
  }

  /**
   * 从验证链和检测结果构建完整报告
   */
  buildFromChain(
    chain: VerificationChain,
    missingNodes: MissingNode[],
    timeAnomalies: AnomalyRecord[],
    dataAnomalies: AnomalyRecord[]
  ): ChainVerificationResult {
    const allAnomalies = [...timeAnomalies, ...dataAnomalies];
    return this.buildResult(chain, missingNodes, allAnomalies);
  }

  /**
   * 计算风险等级
   * 基于缺失节点数量、缺失节点类型和异常记录数量
   */
  calculateRiskLevel(missingNodes: MissingNode[], anomalies: AnomalyRecord[]): RiskLevel {
    const errorCount = missingNodes.filter(n => n.severity === 'ERROR').length;
    const warningCount = missingNodes.filter(n => n.severity === 'WARNING').length;

    // 根据缺失必需节点数量和异常数量计算风险
    if (errorCount >= 3) return 'CRITICAL';
    if (errorCount >= 2) return 'HIGH';
    if (errorCount >= 1 || anomalies.length >= 2) return 'MEDIUM';

    if (warningCount >= 2) return 'MEDIUM';
    if (warningCount >= 1 || anomalies.length >= 1) return 'LOW';

    return 'LOW';
  }

  /**
   * 生成整改建议
   * 根据缺失节点和异常记录生成可操作的整改建议
   */
  generateRecommendations(missingNodes: MissingNode[], anomalies: AnomalyRecord[]): string[] {
    const recommendations: string[] = [];

    // 针对缺失节点的建议
    for (const node of missingNodes) {
      const dataSourceName = this.getDataSourceName(
        this.config.getNodeById(node.nodeId)?.dataSource || ''
      );
      recommendations.push(
        `补充完善 ${node.nodeName} 记录：联系${dataSourceName}补录相关记录`
      );
    }

    // 针对异常的建议
    const timeReversals = anomalies.filter(a => a.anomalyType === 'TIME_REVERSAL');
    if (timeReversals.length > 0) {
      recommendations.push(
        '存在时间逆序记录，请核实各事件实际发生时间，确保数据准确性'
      );
    }

    const intervalTooLong = anomalies.filter(a => a.anomalyType === 'INTERVAL_TOO_LONG');
    if (intervalTooLong.length > 0) {
      recommendations.push(
        '部分节点间隔时间过长，请确认是否存在延迟操作或数据录入滞后'
      );
    }

    const intervalTooShort = anomalies.filter(a => a.anomalyType === 'INTERVAL_TOO_SHORT');
    if (intervalTooShort.length > 0) {
      recommendations.push(
        '部分节点间隔时间过短，请确认是否存在数据录入错误'
      );
    }

    const duplicates = anomalies.filter(a => a.anomalyType === 'DUPLICATE_EVENT');
    if (duplicates.length > 0) {
      recommendations.push('存在重复记录，请去重处理');
    }

    const dataMismatches = anomalies.filter(a => a.anomalyType === 'DATA_MISMATCH');
    if (dataMismatches.length > 0) {
      recommendations.push('存在数据不一致问题，请核实原始数据');
    }

    // 如果没有发现问题，添加积极建议
    if (recommendations.length === 0) {
      recommendations.push('验证链完整，建议定期复核确保数据持续准确');
    }

    return recommendations;
  }

  /**
   * 格式化缺失节点描述
   * 将缺失节点列表转换为友好的文本描述
   */
  formatMissingNodes(missingNodes: MissingNode[]): string {
    if (missingNodes.length === 0) {
      return '无缺失节点';
    }

    const lines: string[] = [];
    lines.push('缺失节点明细：');

    for (const node of missingNodes) {
      const severityTag = node.severity === 'ERROR' ? '[必需]' : '[可选]';
      lines.push(`  ${severityTag} ${node.nodeName} (${node.nodeId})`);

      if (node.expectedTimeRange) {
        const { earliest, latest } = node.expectedTimeRange;
        lines.push(
          `    期望时间范围: ${this.formatTime(earliest)} ~ ${this.formatTime(latest)}`
        );
      }

      if (node.reason) {
        lines.push(`    原因: ${node.reason}`);
      }
    }

    return lines.join('\n');
  }

  /**
   * 格式化异常记录描述
   */
  formatAnomalies(anomalies: AnomalyRecord[]): string {
    if (anomalies.length === 0) {
      return '无异常记录';
    }

    const lines: string[] = [];
    lines.push('异常记录明细：');

    const grouped = this.groupAnomaliesByType(anomalies);
    for (const [type, records] of Object.entries(grouped)) {
      lines.push(`  ${type} (${records.length}条)`);
      for (const record of records) {
        lines.push(`    - ${record.description}`);
      }
    }

    return lines.join('\n');
  }

  /**
   * 生成本地化说明项（用于报告）
   */
  generateLocalExplanations(missingNodes: MissingNode[]): ExplanationItem[] {
    return missingNodes.map(node => ({
      nodeId: node.nodeId,
      nodeName: node.nodeName,
      explanation: this.generateNodeExplanation(node),
      suggestion: this.generateNodeSuggestion(node),
      templateUsed: 'local-template'
    }));
  }

  /**
   * 生成节点说明
   */
  private generateNodeExplanation(node: MissingNode): string {
    const nodeInfo = this.config.getNodeById(node.nodeId);
    const description = nodeInfo?.description || '';

    if (node.severity === 'ERROR') {
      return `【必需节点缺失】${node.nodeName}为输血闭环中的必需环节，缺失该记录会影响病历完整性和医疗质量评估。${description}`;
    } else {
      return `【可选节点缺失】${node.nodeName}为可选环节，建议补充完善以提高记录完整性。${description}`;
    }
  }

  /**
   * 生成节点整改建议
   */
  private generateNodeSuggestion(node: MissingNode): string {
    const dataSource = this.config.getNodeById(node.nodeId)?.dataSource || '';
    const dataSourceName = this.getDataSourceName(dataSource);

    if (node.severity === 'ERROR') {
      return `请联系${dataSourceName}补录${node.nodeName}记录，并确保后续流程中严格执行该环节。`;
    } else {
      return `建议联系${dataSourceName}补充${node.nodeName}记录，以提高输血记录的完整性。`;
    }
  }

  /**
   * 按类型分组异常记录
   */
  private groupAnomaliesByType(anomalies: AnomalyRecord[]): Record<string, AnomalyRecord[]> {
    const grouped: Record<string, AnomalyRecord[]> = {};

    for (const anomaly of anomalies) {
      const typeName = this.getAnomalyTypeName(anomaly.anomalyType);
      if (!grouped[typeName]) {
        grouped[typeName] = [];
      }
      grouped[typeName].push(anomaly);
    }

    return grouped;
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
   * 获取数据源名称
   */
  private getDataSourceName(dataSource: string): string {
    const names: Record<string, string> = {
      'HIS': 'HIS系统',
      'NURSING': '护理系统',
      'BLOOD_BANK': '输血科系统'
    };
    return names[dataSource] || dataSource;
  }

  /**
   * 格式化时间
   */
  private formatTime(date: Date): string {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
      return '未知时间';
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
   * 构建空结果（无数据时）
   */
  buildEmptyResult(patientId?: string, transfusionId?: string): ChainVerificationResult {
    const emptyChain: VerificationChain = {
      transfusionId: transfusionId || 'UNKNOWN',
      patientId: patientId || 'UNKNOWN',
      nodes: this.config.getAllNodes(),
      events: [],
      startTime: new Date(),
      endTime: undefined,
      completenessScore: 0
    };

    return {
      chain: emptyChain,
      missingNodes: this.config.getRequiredNodes().map(node => ({
        nodeId: node.nodeId,
        nodeName: node.nodeName,
        nodeType: node.nodeType,
        severity: 'ERROR' as const,
        reason: '无相关事件记录'
      })),
      completenessScore: 0,
      riskLevel: 'CRITICAL',
      recommendations: [
        '未检测到任何输血记录，请确认数据来源是否正确',
        '如数据来源正确，请联系信息科检查数据采集接口'
      ],
      anomalyRecords: []
    };
  }

  /**
   * 构建全部缺失结果
   */
  buildAllMissingResult(chain: VerificationChain): ChainVerificationResult {
    const allNodes = this.config.getAllNodes();
    const missingNodes: MissingNode[] = allNodes.map(node => ({
      nodeId: node.nodeId,
      nodeName: node.nodeName,
      nodeType: node.nodeType,
      severity: node.required ? 'ERROR' : 'WARNING',
      reason: '该节点事件在验证链中全部缺失'
    }));

    return {
      chain,
      missingNodes,
      completenessScore: 0,
      riskLevel: 'CRITICAL',
      recommendations: [
        '验证链所有节点均缺失，这可能是数据导入问题或系统对接问题',
        '请检查数据加载过程和数据源连接'
      ],
      anomalyRecords: []
    };
  }

  /**
   * 生成摘要信息
   */
  generateSummary(result: ChainVerificationResult): {
    totalNodes: number;
    presentNodes: number;
    missingNodesCount: number;
    completenessScore: number;
    riskLevel: RiskLevel;
    errorCount: number;
    warningCount: number;
    anomalyCount: number;
  } {
    const totalNodes = result.chain.nodes.length;
    const missingNodesCount = result.missingNodes.length;
    const presentNodes = totalNodes - missingNodesCount;
    const errorCount = result.missingNodes.filter(n => n.severity === 'ERROR').length;
    const warningCount = result.missingNodes.filter(n => n.severity === 'WARNING').length;

    return {
      totalNodes,
      presentNodes,
      missingNodesCount,
      completenessScore: result.completenessScore,
      riskLevel: result.riskLevel,
      errorCount,
      warningCount,
      anomalyCount: result.anomalyRecords.length
    };
  }
}

export default ResultBuilder;
