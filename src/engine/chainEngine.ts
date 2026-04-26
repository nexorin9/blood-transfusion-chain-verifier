/**
 * 链式验证规则引擎
 * 核心验证引擎，根据五签节点配置和数据加载结果，
 * 构建筑证链，检测节点存在性、时序正确性、完整性
 */

import {
  BloodTransfusionEvent,
  VerificationNode,
  VerificationChain,
  ChainVerificationResult,
  MissingNode,
  AnomalyRecord,
  AnomalyType,
  NodeType,
  RiskLevel
} from '../types';
import { VerificationConfig } from '../config/verificationConfig';

export interface ChainEngineOptions {
  strictMode?: boolean;      // 严格模式：时间间隔必须完全符合配置
  allowMissingOptional?: boolean;  // 是否允许可选节点缺失
}

/**
 * 链式验证引擎类
 */
export class ChainEngine {
  private config: VerificationConfig;
  private options: ChainEngineOptions;

  constructor(config?: VerificationConfig, options?: ChainEngineOptions) {
    this.config = config || new VerificationConfig();
    this.options = {
      strictMode: false,
      allowMissingOptional: true,
      ...options
    };
  }

  /**
   * 根据患者ID和时间范围构建验证链
   * @param events 输血事件列表
   * @param patientId 患者ID（可选，不传则处理所有患者）
   * @param startTime 起始时间（可选）
   * @param endTime 结束时间（可选）
   */
  buildChain(
    events: BloodTransfusionEvent[],
    patientId?: string,
    startTime?: Date,
    endTime?: Date
  ): VerificationChain[] {
    // 按患者分组
    const patientGroups = this.groupEventsByPatient(events);

    const chains: VerificationChain[] = [];

    for (const [pid, patientEvents] of patientGroups) {
      // 如果指定了患者ID且不匹配，跳过
      if (patientId && pid !== patientId) {
        continue;
      }

      // 过滤时间范围
      const filteredEvents = this.filterByTimeRange(patientEvents, startTime, endTime);

      // 按输血ID分组
      const transfusionGroups = this.groupEventsByTransfusionId(filteredEvents);

      for (const [transfusionId, transfusionEvents] of transfusionGroups) {
        const chain = this.createVerificationChain(transfusionId, pid, transfusionEvents);
        chains.push(chain);
      }
    }

    return chains;
  }

  /**
   * 创建单条验证链
   */
  private createVerificationChain(
    transfusionId: string,
    patientId: string,
    events: BloodTransfusionEvent[]
  ): VerificationChain {
    const nodes = this.config.getAllNodes();
    const sortedEvents = this.sortEventsByTime(events);

    // 计算完整性分数
    const completenessScore = this.calculateCompleteness(nodes, events);

    // 确定起始和结束时间
    const startTime = sortedEvents.length > 0
      ? this.getEarliestEventTime(sortedEvents)
      : new Date();

    const endTime = sortedEvents.length > 0
      ? this.getLatestEventTime(sortedEvents)
      : undefined;

    return {
      transfusionId,
      patientId,
      nodes,
      events: sortedEvents,
      startTime,
      endTime,
      completenessScore
    };
  }

  /**
   * 检测缺失节点
   */
  detectMissingNodes(chain: VerificationChain): MissingNode[] {
    const missingNodes: MissingNode[] = [];
    const requiredNodes = this.config.getRequiredNodes();

    for (const node of requiredNodes) {
      const hasEvent = this.nodeHasEvent(chain.events, node);

      if (!hasEvent) {
        // 计算期望时间范围
        const expectedTimeRange = this.calculateExpectedTimeRange(node, chain);

        missingNodes.push({
          nodeId: node.nodeId,
          nodeName: node.nodeName,
          nodeType: node.nodeType,
          expectedTimeRange,
          severity: node.required ? 'ERROR' : 'WARNING',
          reason: this.generateMissingReason(node, chain)
        });
      }
    }

    return missingNodes;
  }

  /**
   * 验证时序正确性
   */
  validateTimeSequence(chain: VerificationChain): AnomalyRecord[] {
    const anomalies: AnomalyRecord[] = [];
    const sortedEvents = this.sortEventsByTime(chain.events);

    // 检查时间逆序
    for (let i = 0; i < sortedEvents.length - 1; i++) {
      const current = sortedEvents[i];
      const next = sortedEvents[i + 1];

      if (current.eventTime > next.eventTime) {
        anomalies.push({
          event: current,
          anomalyType: 'TIME_REVERSAL',
          description: `事件时间逆序：${current.eventType} (${current.eventTime.toISOString()}) 晚于 ${next.eventType} (${next.eventTime.toISOString()})`
        });
      }
    }

    // 检查节点间时间间隔
    const nodes = this.config.getAllNodes();
    for (let i = 0; i < nodes.length - 1; i++) {
      const currentNode = nodes[i];
      const nextNode = nodes[i + 1];

      const currentEvents = sortedEvents.filter(e => e.eventType === currentNode.nodeType);
      const nextEvents = sortedEvents.filter(e => e.eventType === nextNode.nodeType);

      if (currentEvents.length > 0 && nextEvents.length > 0) {
        const latestCurrent = this.getLatestEventTime(currentEvents);
        const earliestNext = this.getEarliestEventTime(nextEvents);

        const intervalMinutes = (earliestNext.getTime() - latestCurrent.getTime()) / (1000 * 60);

        // 检查时间间隔是否合理
        const intervalKey = `${currentNode.nodeId}-${nextNode.nodeId}`;
        const constraint = this.config.getNodeInterval(currentNode.nodeId, nextNode.nodeId);

        if (constraint) {
          if (intervalMinutes < constraint.min) {
            // 时间间隔过短
            anomalies.push({
              event: nextEvents[0],
              anomalyType: 'INTERVAL_TOO_SHORT',
              description: `节点间隔过短：${nextNode.nodeName} 与 ${currentNode.nodeName} 间隔 ${intervalMinutes.toFixed(1)} 分钟（要求至少 ${constraint.min} 分钟）`
            });
          } else if (intervalMinutes > constraint.max) {
            // 时间间隔过长
            anomalies.push({
              event: nextEvents[0],
              anomalyType: 'INTERVAL_TOO_LONG',
              description: `节点间隔过长：${nextNode.nodeName} 与 ${currentNode.nodeName} 间隔 ${intervalMinutes.toFixed(1)} 分钟（要求最多 ${constraint.max} 分钟）`
            });
          }
        }
      }
    }

    return anomalies;
  }

  /**
   * 计算完整性分数
   */
  calculateCompleteness(nodes: VerificationNode[], events: BloodTransfusionEvent[]): number {
    if (nodes.length === 0) return 0;

    let presentCount = 0;

    for (const node of nodes) {
      if (this.nodeHasEvent(events, node)) {
        presentCount++;
      } else if (!node.required && this.options.allowMissingOptional) {
        // 可选节点缺失但允许，不扣分
        presentCount++;
      }
    }

    return Math.round((presentCount / nodes.length) * 100);
  }

  /**
   * 检测异常模式
   */
  detectAnomalies(chain: VerificationChain): AnomalyRecord[] {
    const anomalies: AnomalyRecord[] = [];

    // 检测重复事件
    const duplicateAnomalies = this.detectDuplicateEvents(chain.events);
    anomalies.push(...duplicateAnomalies);

    // 检测数据不匹配（如血型不一致）
    const mismatchAnomalies = this.detectDataMismatches(chain.events);
    anomalies.push(...mismatchAnomalies);

    return anomalies;
  }

  /**
   * 执行完整验证
   */
  verify(events: BloodTransfusionEvent[]): ChainVerificationResult[] {
    const chains = this.buildChain(events);
    const results: ChainVerificationResult[] = [];

    for (const chain of chains) {
      const missingNodes = this.detectMissingNodes(chain);
      const anomalies = [
        ...this.validateTimeSequence(chain),
        ...this.detectAnomalies(chain)
      ];

      // 计算风险等级
      const riskLevel = this.calculateRiskLevel(missingNodes, anomalies);

      // 生成整改建议
      const recommendations = this.generateRecommendations(missingNodes, anomalies);

      results.push({
        chain,
        missingNodes,
        completenessScore: chain.completenessScore,
        riskLevel,
        recommendations,
        anomalyRecords: anomalies
      });
    }

    return results;
  }

  /**
   * 按患者ID分组事件
   */
  private groupEventsByPatient(events: BloodTransfusionEvent[]): Map<string, BloodTransfusionEvent[]> {
    const groups = new Map<string, BloodTransfusionEvent[]>();

    for (const event of events) {
      const pid = event.patientId;
      if (!groups.has(pid)) {
        groups.set(pid, []);
      }
      groups.get(pid)!.push(event);
    }

    return groups;
  }

  /**
   * 按输血ID分组事件
   */
  private groupEventsByTransfusionId(events: BloodTransfusionEvent[]): Map<string, BloodTransfusionEvent[]> {
    const groups = new Map<string, BloodTransfusionEvent[]>();

    for (const event of events) {
      const tid = event.details?.transfusionId || 'DEFAULT';
      if (!groups.has(tid)) {
        groups.set(tid, []);
      }
      groups.get(tid)!.push(event);
    }

    return groups;
  }

  /**
   * 按时间范围过滤事件
   */
  private filterByTimeRange(
    events: BloodTransfusionEvent[],
    startTime?: Date,
    endTime?: Date
  ): BloodTransfusionEvent[] {
    return events.filter(event => {
      const eventTime = event.eventTime instanceof Date
        ? event.eventTime
        : new Date(event.eventTime);

      if (startTime && eventTime < startTime) return false;
      if (endTime && eventTime > endTime) return false;

      return true;
    });
  }

  /**
   * 按时间排序事件
   */
  private sortEventsByTime(events: BloodTransfusionEvent[]): BloodTransfusionEvent[] {
    return [...events].sort((a, b) => {
      const timeA = a.eventTime instanceof Date ? a.eventTime.getTime() : new Date(a.eventTime).getTime();
      const timeB = b.eventTime instanceof Date ? b.eventTime.getTime() : new Date(b.eventTime).getTime();
      return timeA - timeB;
    });
  }

  /**
   * 检查节点是否有对应事件
   */
  private nodeHasEvent(events: BloodTransfusionEvent[], node: VerificationNode): boolean {
    return events.some(event => event.eventType === node.nodeType);
  }

  /**
   * 获取最早事件时间
   */
  private getEarliestEventTime(events: BloodTransfusionEvent[]): Date {
    let earliest = events[0].eventTime;
    for (const event of events) {
      const time = event.eventTime instanceof Date ? event.eventTime : new Date(event.eventTime);
      if (time < earliest) {
        earliest = time;
      }
    }
    return earliest instanceof Date ? earliest : new Date(earliest);
  }

  /**
   * 获取最晚事件时间
   */
  private getLatestEventTime(events: BloodTransfusionEvent[]): Date {
    let latest = events[0].eventTime;
    for (const event of events) {
      const time = event.eventTime instanceof Date ? event.eventTime : new Date(event.eventTime);
      if (time > latest) {
        latest = time;
      }
    }
    return latest instanceof Date ? latest : new Date(latest);
  }

  /**
   * 计算期望时间范围
   */
  private calculateExpectedTimeRange(
    node: VerificationNode,
    chain: VerificationChain
  ): { earliest: Date; latest: Date } | undefined {
    const nodes = this.config.getAllNodes();
    const nodeIndex = nodes.findIndex(n => n.nodeId === node.nodeId);

    if (nodeIndex <= 0) {
      // 第一个节点，无前置节点
      return undefined;
    }

    // 找到前一节点的事件
    const prevNode = nodes[nodeIndex - 1];
    const prevEvents = chain.events.filter(e => e.eventType === prevNode.nodeType);

    if (prevEvents.length === 0) {
      return undefined;
    }

    const latestPrevTime = this.getLatestEventTime(prevEvents);
    const constraint = node.timeConstraint;

    if (!constraint) {
      return undefined;
    }

    const earliest = new Date(latestPrevTime.getTime() + (constraint.minIntervalMinutes || 0) * 60 * 1000);
    const latest = new Date(latestPrevTime.getTime() + (constraint.maxIntervalMinutes || 0) * 60 * 1000);

    return { earliest, latest };
  }

  /**
   * 生成缺失原因
   */
  private generateMissingReason(node: VerificationNode, chain: VerificationChain): string {
    const dataSourceName = this.getDataSourceName(node.dataSource);
    return `缺少 ${node.nodeName} 记录（${dataSourceName}），该节点为${node.required ? '必需' : '可选'}节点`;
  }

  /**
   * 获取数据源名称
   */
  private getDataSourceName(dataSource: string): string {
    switch (dataSource) {
      case 'HIS': return 'HIS系统';
      case 'NURSING': return '护理系统';
      case 'BLOOD_BANK': return '输血科系统';
      default: return dataSource;
    }
  }

  /**
   * 检测重复事件
   */
  private detectDuplicateEvents(events: BloodTransfusionEvent[]): AnomalyRecord[] {
    const anomalies: AnomalyRecord[] = [];
    const seen = new Map<string, BloodTransfusionEvent[]>();

    for (const event of events) {
      const key = `${event.eventType}|${event.eventTime.toISOString()}`;
      if (!seen.has(key)) {
        seen.set(key, []);
      }
      seen.get(key)!.push(event);
    }

    for (const [key, dupEvents] of seen) {
      if (dupEvents.length > 1) {
        const [eventType] = key.split('|');
        anomalies.push({
          event: dupEvents[0],
          anomalyType: 'DUPLICATE_EVENT',
          description: `检测到 ${dupEvents.length} 条重复的 ${eventType} 事件（时间: ${dupEvents[0].eventTime.toISOString()}）`
        });
      }
    }

    return anomalies;
  }

  /**
   * 检测数据不匹配
   */
  private detectDataMismatches(events: BloodTransfusionEvent[]): AnomalyRecord[] {
    const anomalies: AnomalyRecord[] = [];

    // 检查血型一致性
    const bloodTypes = new Set<string>();
    for (const event of events) {
      if (event.details?.bloodType) {
        bloodTypes.add(event.details.bloodType);
      }
    }

    if (bloodTypes.size > 1) {
      anomalies.push({
        event: events[0],
        anomalyType: 'DATA_MISMATCH',
        description: `血型不一致：检测到多种血型 [${[...bloodTypes].join(', ')}]`
      });
    }

    return anomalies;
  }

  /**
   * 计算风险等级
   */
  private calculateRiskLevel(missingNodes: MissingNode[], anomalies: AnomalyRecord[]): RiskLevel {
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
   */
  private generateRecommendations(
    missingNodes: MissingNode[],
    anomalies: AnomalyRecord[]
  ): string[] {
    const recommendations: string[] = [];

    // 针对缺失节点的建议
    for (const node of missingNodes) {
      recommendations.push(`补充完善 ${node.nodeName} 记录：联系${this.getDataSourceName(this.config.getNodeById(node.nodeId)?.dataSource || '')}补录相关记录`);
    }

    // 针对异常的建议
    const timeReversals = anomalies.filter(a => a.anomalyType === 'TIME_REVERSAL');
    if (timeReversals.length > 0) {
      recommendations.push('存在时间逆序记录，请核实各事件实际发生时间，确保数据准确性');
    }

    const intervalTooLong = anomalies.filter(a => a.anomalyType === 'INTERVAL_TOO_LONG');
    if (intervalTooLong.length > 0) {
      recommendations.push('部分节点间隔时间过长，请确认是否存在延迟操作或数据录入滞后');
    }

    const duplicates = anomalies.filter(a => a.anomalyType === 'DUPLICATE_EVENT');
    if (duplicates.length > 0) {
      recommendations.push('存在重复记录，请去重处理');
    }

    const dataMismatches = anomalies.filter(a => a.anomalyType === 'DATA_MISMATCH');
    if (dataMismatches.length > 0) {
      recommendations.push('存在数据不一致问题，请核实原始数据');
    }

    if (recommendations.length === 0) {
      recommendations.push('验证链完整，建议定期复核确保数据持续准确');
    }

    return recommendations;
  }
}

export default ChainEngine;