/**
 * 输血闭环五签验证配置管理
 * 定义五签节点配置，支持 JSON 配置文件加载
 */

import { VerificationNode, NodeType, DataSourceType, VerificationConfigFile } from '../types';

// 默认五签节点配置
const DEFAULT_NODES: VerificationNode[] = [
  {
    nodeId: 'ORDER',
    nodeName: '医嘱下达',
    nodeType: NodeType.ORDER,
    required: true,
    dataSource: DataSourceType.HIS,
    description: '医生下达输血医嘱，包含血型、血液品种、输血量等信息',
    timeConstraint: {
      // 医嘱是链起点，无前置节点约束
      minIntervalMinutes: 0,
      maxIntervalMinutes: 0
    }
  },
  {
    nodeId: 'VERIFY',
    nodeName: '输血前核对',
    nodeType: NodeType.VERIFY,
    required: true,
    dataSource: DataSourceType.NURSING,
    description: '护理人员进行输血前"三查八对"核对，确认患者身份、血液信息',
    timeConstraint: {
      minIntervalMinutes: 0,
      maxIntervalMinutes: 30  // 医嘱下达后30分钟内完成核对
    }
  },
  {
    nodeId: 'PRE_TRANSFUSION',
    nodeName: '输血前准备',
    nodeType: NodeType.PRE_TRANSFUSION,
    required: true,
    dataSource: DataSourceType.BLOOD_BANK,
    description: '输血科配血完成，血液发放给病房',
    timeConstraint: {
      minIntervalMinutes: 0,
      maxIntervalMinutes: 60  // 核对后60分钟内应开始输血
    }
  },
  {
    nodeId: 'DURING_TRANSFUSION',
    nodeName: '输血中巡视',
    nodeType: NodeType.DURING_TRANSFUSION,
    required: true,
    dataSource: DataSourceType.NURSING,
    description: '输血过程中护理人员定期巡视，记录输血反应',
    timeConstraint: {
      minIntervalMinutes: 15,  // 每15分钟巡视一次
      maxIntervalMinutes: 30
    }
  },
  {
    nodeId: 'POST_TRANSFUSION',
    nodeName: '输血后记录',
    nodeType: NodeType.POST_TRANSFUSION,
    required: true,
    dataSource: DataSourceType.NURSING,
    description: '输血完成后记录输血结果、患者反应，填写输血记录单',
    timeConstraint: {
      minIntervalMinutes: 0,
      maxIntervalMinutes: 120  // 输血完成后2小时内应完成记录
    }
  }
];

// 默认时间约束配置
const DEFAULT_TIME_CONSTRAINTS = {
  maxTotalMinutes: 240,  // 全流程最大4小时
  nodeIntervals: {
    'ORDER-VERIFY': { min: 0, max: 30 },
    'VERIFY-PRE_TRANSFUSION': { min: 0, max: 60 },
    'PRE_TRANSFUSION-DURING_TRANSFUSION': { min: 0, max: 30 },
    'DURING_TRANSFUSION-POST_TRANSFUSION': { min: 0, max: 120 }
  }
};

/**
 * 五签节点配置管理类
 */
export class VerificationConfig {
  private nodes: VerificationNode[];
  private nodeMap: Map<string, VerificationNode>;
  private timeConstraints: {
    maxTotalMinutes: number;
    nodeIntervals: Record<string, { min: number; max: number }>;
  };

  constructor() {
    this.nodes = [...DEFAULT_NODES];
    this.nodeMap = new Map();
    this.timeConstraints = { ...DEFAULT_TIME_CONSTRAINTS };
    this.buildNodeMap();
  }

  /**
   * 构建节点ID映射
   */
  private buildNodeMap(): void {
    this.nodeMap.clear();
    for (const node of this.nodes) {
      this.nodeMap.set(node.nodeId, node);
    }
  }

  /**
   * 从文件加载配置
   */
  loadFromFile(configPath: string): void {
    const fs = require('fs');
    const path = require('path');

    if (!fs.existsSync(configPath)) {
      throw new Error(`配置文件不存在: ${configPath}`);
    }

    const configContent = fs.readFileSync(configPath, 'utf-8');
    const config: VerificationConfigFile = JSON.parse(configContent);

    // 验证配置版本
    if (!config.version) {
      throw new Error('配置文件缺少 version 字段');
    }

    // 加载节点配置
    if (config.nodes && Array.isArray(config.nodes)) {
      this.nodes = config.nodes;
      this.buildNodeMap();
    }

    // 加载时间约束配置
    if (config.timeConstraints) {
      if (config.timeConstraints.maxTotalMinutes) {
        this.timeConstraints.maxTotalMinutes = config.timeConstraints.maxTotalMinutes;
      }
      if (config.timeConstraints.nodeIntervals) {
        this.timeConstraints.nodeIntervals = {
          ...DEFAULT_TIME_CONSTRAINTS.nodeIntervals,
          ...config.timeConstraints.nodeIntervals
        };
      }
    }
  }

  /**
   * 获取所有必需节点
   */
  getRequiredNodes(): VerificationNode[] {
    return this.nodes.filter(node => node.required);
  }

  /**
   * 获取所有节点
   */
  getAllNodes(): VerificationNode[] {
    return [...this.nodes];
  }

  /**
   * 根据节点ID获取节点
   */
  getNodeById(nodeId: string): VerificationNode | undefined {
    return this.nodeMap.get(nodeId);
  }

  /**
   * 根据节点类型获取节点
   */
  getNodeByType(nodeType: NodeType): VerificationNode | undefined {
    return this.nodes.find(node => node.nodeType === nodeType);
  }

  /**
   * 验证配置有效性
   */
  validateConfig(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // 检查节点列表是否为空
    if (this.nodes.length === 0) {
      errors.push('节点列表不能为空');
    }

    // 检查是否有重复节点ID
    const nodeIds = this.nodes.map(n => n.nodeId);
    const uniqueIds = new Set(nodeIds);
    if (nodeIds.length !== uniqueIds.size) {
      errors.push('存在重复的节点ID');
    }

    // 检查必需节点是否有数据源
    for (const node of this.nodes) {
      if (node.required && !node.dataSource) {
        errors.push(`必需节点 ${node.nodeId} 缺少数据源配置`);
      }
    }

    // 检查时间约束配置
    for (const node of this.nodes) {
      if (node.timeConstraint) {
        const tc = node.timeConstraint;
        if (tc.minIntervalMinutes !== undefined && tc.maxIntervalMinutes !== undefined) {
          if (tc.minIntervalMinutes > tc.maxIntervalMinutes) {
            errors.push(`节点 ${node.nodeId} 的时间约束配置错误：最小间隔大于最大间隔`);
          }
        }
      }
    }

    // 验证节点顺序的时间间隔配置
    for (let i = 0; i < this.nodes.length - 1; i++) {
      const currentNode = this.nodes[i];
      const nextNode = this.nodes[i + 1];
      const intervalKey = `${currentNode.nodeId}-${nextNode.nodeId}`;

      if (this.timeConstraints.nodeIntervals[intervalKey]) {
        const interval = this.timeConstraints.nodeIntervals[intervalKey];
        if (interval.min > interval.max) {
          errors.push(`节点间隔配置错误: ${intervalKey} 最小间隔大于最大间隔`);
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * 获取节点间时间约束
   */
  getNodeInterval(fromNodeId: string, toNodeId: string): { min: number; max: number } | undefined {
    const key = `${fromNodeId}-${toNodeId}`;
    return this.timeConstraints.nodeIntervals[key];
  }

  /**
   * 获取全流程最大时长
   */
  getMaxTotalMinutes(): number {
    return this.timeConstraints.maxTotalMinutes;
  }

  /**
   * 获取节点的默认时间约束
   */
  getNodeTimeConstraint(nodeId: string): { minIntervalMinutes?: number; maxIntervalMinutes?: number } | undefined {
    const node = this.nodeMap.get(nodeId);
    return node?.timeConstraint;
  }

  /**
   * 导出当前配置为 JSON 对象
   */
  toConfigFile(): VerificationConfigFile {
    return {
      version: '1.0',
      nodes: this.nodes,
      timeConstraints: this.timeConstraints
    };
  }

  /**
   * 导出配置到文件
   */
  saveToFile(configPath: string): void {
    const fs = require('fs');
    const path = require('path');

    const config = this.toConfigFile();
    const dir = path.dirname(configPath);

    // 确保目录存在
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
  }

  /**
   * 获取节点总数
   */
  getNodeCount(): number {
    return this.nodes.length;
  }

  /**
   * 获取必需节点数量
   */
  getRequiredNodeCount(): number {
    return this.getRequiredNodes().length;
  }
}

// 导出单例实例和工厂函数
let configInstance: VerificationConfig | null = null;

export function getVerificationConfig(): VerificationConfig {
  if (!configInstance) {
    configInstance = new VerificationConfig();
  }
  return configInstance;
}

export function createVerificationConfig(): VerificationConfig {
  configInstance = new VerificationConfig();
  return configInstance;
}

export { DEFAULT_NODES, DEFAULT_TIME_CONSTRAINTS };
