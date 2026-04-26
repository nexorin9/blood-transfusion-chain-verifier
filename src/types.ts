/**
 * 输血闭环五签验证链回放系统 - 类型定义
 */

// 数据源类型枚举
export enum DataSourceType {
  HIS = 'HIS',           // 医院信息系统（计费、医嘱）
  NURSING = 'NURSING',   // 护理系统（输血前核对、输血中巡视、输血后记录）
  BLOOD_BANK = 'BLOOD_BANK'  // 输血科（配血、发放、回收）
}

// 五签节点类型枚举
export enum NodeType {
  ORDER = 'ORDER',                     // 医嘱下达
  VERIFY = 'VERIFY',                   // 输血前核对
  PRE_TRANSFUSION = 'PRE_TRANSFUSION', // 输血前准备
  DURING_TRANSFUSION = 'DURING_TRANSFUSION', // 输血中巡视
  POST_TRANSFUSION = 'POST_TRANSFUSION'  // 输血后记录
}

// 输血事件接口
export interface BloodTransfusionEvent {
  patientId: string;           // 患者ID
  eventTime: Date;             // 事件时间
  eventType: NodeType;         // 事件类型
  sourceSystem: DataSourceType; // 数据来源系统
  details: {
    transfusionId?: string;    // 输血ID
    bloodType?: string;        // 血型
    bloodUnitNo?: string;      // 血液编号
    amount?: string;           // 输血量
    nurseId?: string;          // 护士ID
    nurseName?: string;        // 护士姓名
    doctorId?: string;         // 医生ID
    doctorName?: string;       // 医生姓名
    department?: string;       // 科室
    remarks?: string;         // 备注
    [key: string]: any;        // 扩展字段
  };
}

// 五签节点接口
export interface VerificationNode {
  nodeId: string;              // 节点ID
  nodeName: string;            // 节点名称
  nodeType: NodeType;          // 节点类型
  required: boolean;           // 是否必需
  dataSource: DataSourceType;  // 对应数据源
  timeConstraint?: {
    maxIntervalMinutes?: number;  // 与前一节点最大时间间隔（分钟）
    minIntervalMinutes?: number;  // 与前一节点最小时间间隔（分钟）
  };
  description?: string;        // 节点描述
}

// 验证链接口
export interface VerificationChain {
  transfusionId: string;       // 输血ID
  patientId: string;           // 患者ID
  nodes: VerificationNode[];   // 节点列表
  events: BloodTransfusionEvent[];  // 关联事件列表
  startTime: Date;             // 链开始时间（医嘱下达时间）
  endTime?: Date;              // 链结束时间（最后节点时间）
  completenessScore: number;    // 完整性评分（0-100）
}

// 风险等级
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

// 验证结果接口
export interface ChainVerificationResult {
  chain: VerificationChain;    // 验证链
  missingNodes: MissingNode[]; // 缺失节点列表
  completenessScore: number;    // 完整性评分（0-100）
  riskLevel: RiskLevel;        // 风险等级
  recommendations: string[];   // 整改建议
  anomalyRecords: AnomalyRecord[];  // 异常记录
}

// 缺失节点
export interface MissingNode {
  nodeId: string;
  nodeName: string;
  nodeType: NodeType;
  expectedTimeRange?: {
    earliest: Date;
    latest: Date;
  };
  severity: 'WARNING' | 'ERROR';
  reason: string;
}

// 异常记录
export interface AnomalyRecord {
  event: BloodTransfusionEvent;
  anomalyType: AnomalyType;
  description: string;
}

// 异常类型
export type AnomalyType =
  | 'TIME_REVERSAL'        // 时间逆序
  | 'MISSING_NODE'        // 缺失节点
  | 'INTERVAL_TOO_LONG'   // 时间间隔过长
  | 'INTERVAL_TOO_SHORT'   // 时间间隔过短
  | 'DATA_MISMATCH'        // 数据不匹配
  | 'DUPLICATE_EVENT';     // 重复事件

// LLM说明项
export interface ExplanationItem {
  nodeId: string;
  nodeName: string;
  explanation: string;
  suggestion: string;
  templateUsed: string;
}

// 验证报告接口
export interface VerificationReport {
  transfusionId: string;
  patientId: string;
  generatedAt: Date;
  summary: {
    totalNodes: number;
    presentNodes: number;
    missingNodes: number;
    completenessScore: number;
    riskLevel: RiskLevel;
  };
  chainDetails: ChainVerificationResult;
  explanations: ExplanationItem[];
}

// 配置文件结构
export interface VerificationConfigFile {
  version: string;
  nodes: VerificationNode[];
  timeConstraints: {
    maxTotalMinutes: number;  // 总流程最大时长
    nodeIntervals: Record<string, { min: number; max: number }>;
  };
}

