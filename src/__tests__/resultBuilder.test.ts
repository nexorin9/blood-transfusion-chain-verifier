/**
 * ResultBuilder 单元测试
 */

import { ResultBuilder } from '../engine/resultBuilder';
import { VerificationConfig } from '../config/verificationConfig';
import {
  VerificationChain,
  MissingNode,
  AnomalyRecord,
  BloodTransfusionEvent,
  DataSourceType,
  NodeType,
  RiskLevel
} from '../types';

describe('ResultBuilder', () => {
  let builder: ResultBuilder;
  let config: VerificationConfig;

  beforeEach(() => {
    config = new VerificationConfig();
    builder = new ResultBuilder(config);
  });

  describe('calculateRiskLevel', () => {
    it('应该在无缺失节点时返回LOW', () => {
      const riskLevel = builder.calculateRiskLevel([], []);
      expect(riskLevel).toBe('LOW');
    });

    it('应该在有1个ERROR缺失节点时返回MEDIUM', () => {
      const missingNodes: MissingNode[] = [
        {
          nodeId: 'node1',
          nodeName: 'Test Node',
          nodeType: NodeType.ORDER,
          severity: 'ERROR',
          reason: 'Missing'
        }
      ];
      const riskLevel = builder.calculateRiskLevel(missingNodes, []);
      expect(riskLevel).toBe('MEDIUM');
    });

    it('应该在有2个ERROR缺失节点时返回HIGH', () => {
      const missingNodes: MissingNode[] = [
        {
          nodeId: 'node1',
          nodeName: 'Test Node 1',
          nodeType: NodeType.ORDER,
          severity: 'ERROR',
          reason: 'Missing'
        },
        {
          nodeId: 'node2',
          nodeName: 'Test Node 2',
          nodeType: NodeType.VERIFY,
          severity: 'ERROR',
          reason: 'Missing'
        }
      ];
      const riskLevel = builder.calculateRiskLevel(missingNodes, []);
      expect(riskLevel).toBe('HIGH');
    });

    it('应该在有3个或以上ERROR缺失节点时返回CRITICAL', () => {
      const missingNodes: MissingNode[] = [
        {
          nodeId: 'node1',
          nodeName: 'Test Node 1',
          nodeType: NodeType.ORDER,
          severity: 'ERROR',
          reason: 'Missing'
        },
        {
          nodeId: 'node2',
          nodeName: 'Test Node 2',
          nodeType: NodeType.VERIFY,
          severity: 'ERROR',
          reason: 'Missing'
        },
        {
          nodeId: 'node3',
          nodeName: 'Test Node 3',
          nodeType: NodeType.PRE_TRANSFUSION,
          severity: 'ERROR',
          reason: 'Missing'
        }
      ];
      const riskLevel = builder.calculateRiskLevel(missingNodes, []);
      expect(riskLevel).toBe('CRITICAL');
    });

    it('应该在有2个异常时返回MEDIUM', () => {
      const anomalies: AnomalyRecord[] = [
        {
          event: createMockEvent(),
          anomalyType: 'TIME_REVERSAL',
          description: 'Time reversed'
        },
        {
          event: createMockEvent(),
          anomalyType: 'INTERVAL_TOO_LONG',
          description: 'Interval too long'
        }
      ];
      const riskLevel = builder.calculateRiskLevel([], anomalies);
      expect(riskLevel).toBe('MEDIUM');
    });

    it('应该在有2个WARNING缺失节点时返回MEDIUM', () => {
      const missingNodes: MissingNode[] = [
        {
          nodeId: 'node1',
          nodeName: 'Test Node 1',
          nodeType: NodeType.ORDER,
          severity: 'WARNING',
          reason: 'Missing'
        },
        {
          nodeId: 'node2',
          nodeName: 'Test Node 2',
          nodeType: NodeType.VERIFY,
          severity: 'WARNING',
          reason: 'Missing'
        }
      ];
      const riskLevel = builder.calculateRiskLevel(missingNodes, []);
      expect(riskLevel).toBe('MEDIUM');
    });
  });

  describe('generateRecommendations', () => {
    it('应该为缺失节点生成建议', () => {
      const missingNodes: MissingNode[] = [
        {
          nodeId: 'node1',
          nodeName: '输血前核对',
          nodeType: NodeType.VERIFY,
          severity: 'ERROR',
          reason: 'Missing'
        }
      ];
      const recommendations = builder.generateRecommendations(missingNodes, []);

      expect(recommendations.length).toBeGreaterThan(0);
      expect(recommendations[0]).toContain('输血前核对');
    });

    it('应该为时间逆序生成建议', () => {
      const anomalies: AnomalyRecord[] = [
        {
          event: createMockEvent(),
          anomalyType: 'TIME_REVERSAL',
          description: 'Time reversed'
        }
      ];
      const recommendations = builder.generateRecommendations([], anomalies);

      expect(recommendations.some(r => r.includes('时间逆序'))).toBe(true);
    });

    it('应该为间隔过长生成建议', () => {
      const anomalies: AnomalyRecord[] = [
        {
          event: createMockEvent(),
          anomalyType: 'INTERVAL_TOO_LONG',
          description: 'Interval too long'
        }
      ];
      const recommendations = builder.generateRecommendations([], anomalies);

      expect(recommendations.some(r => r.includes('间隔时间过长'))).toBe(true);
    });

    it('应该为重复记录生成建议', () => {
      const anomalies: AnomalyRecord[] = [
        {
          event: createMockEvent(),
          anomalyType: 'DUPLICATE_EVENT',
          description: 'Duplicate'
        }
      ];
      const recommendations = builder.generateRecommendations([], anomalies);

      expect(recommendations.some(r => r.includes('重复记录'))).toBe(true);
    });

    it('应该为数据不匹配生成建议', () => {
      const anomalies: AnomalyRecord[] = [
        {
          event: createMockEvent(),
          anomalyType: 'DATA_MISMATCH',
          description: 'Data mismatch'
        }
      ];
      const recommendations = builder.generateRecommendations([], anomalies);

      expect(recommendations.some(r => r.includes('数据不一致'))).toBe(true);
    });

    it('应该在无问题时给出积极建议', () => {
      const recommendations = builder.generateRecommendations([], []);

      expect(recommendations.length).toBe(1);
      expect(recommendations[0]).toContain('完整');
    });
  });

  describe('formatMissingNodes', () => {
    it('应该正确格式化无缺失节点', () => {
      const result = builder.formatMissingNodes([]);
      expect(result).toBe('无缺失节点');
    });

    it('应该正确格式化缺失节点列表', () => {
      const missingNodes: MissingNode[] = [
        {
          nodeId: 'node1',
          nodeName: '输血前核对',
          nodeType: NodeType.VERIFY,
          severity: 'ERROR',
          reason: 'Missing'
        }
      ];
      const result = builder.formatMissingNodes(missingNodes);

      expect(result).toContain('缺失节点明细');
      expect(result).toContain('输血前核对');
      expect(result).toContain('[必需]');
    });

    it('应该显示期望时间范围', () => {
      const missingNodes: MissingNode[] = [
        {
          nodeId: 'node1',
          nodeName: '输血前核对',
          nodeType: NodeType.VERIFY,
          severity: 'ERROR',
          reason: 'Missing',
          expectedTimeRange: {
            earliest: new Date('2024-01-01 10:00:00'),
            latest: new Date('2024-01-01 11:00:00')
          }
        }
      ];
      const result = builder.formatMissingNodes(missingNodes);

      expect(result).toContain('期望时间范围');
    });
  });

  describe('formatAnomalies', () => {
    it('应该正确格式化无异常记录', () => {
      const result = builder.formatAnomalies([]);
      expect(result).toBe('无异常记录');
    });

    it('应该正确分组异常记录', () => {
      const anomalies: AnomalyRecord[] = [
        {
          event: createMockEvent(),
          anomalyType: 'TIME_REVERSAL',
          description: 'Time reversed 1'
        },
        {
          event: createMockEvent(),
          anomalyType: 'TIME_REVERSAL',
          description: 'Time reversed 2'
        }
      ];
      const result = builder.formatAnomalies(anomalies);

      expect(result).toContain('异常记录明细');
      expect(result).toContain('时间逆序');
      expect(result).toContain('2条');
    });
  });

  describe('buildResult', () => {
    it('应该正确构建验证结果', () => {
      const chain = createMockChain();
      const missingNodes: MissingNode[] = [];
      const anomalies: AnomalyRecord[] = [];

      const result = builder.buildResult(chain, missingNodes, anomalies);

      expect(result.chain).toBe(chain);
      expect(result.missingNodes).toEqual(missingNodes);
      expect(result.completenessScore).toBe(chain.completenessScore);
      expect(result.riskLevel).toBe('LOW');
      expect(result.recommendations.length).toBeGreaterThan(0);
    });
  });

  describe('buildFromChain', () => {
    it('应该正确从链和异常构建结果', () => {
      const chain = createMockChain();
      const missingNodes: MissingNode[] = [];
      const timeAnomalies: AnomalyRecord[] = [];
      const dataAnomalies: AnomalyRecord[] = [];

      const result = builder.buildFromChain(chain, missingNodes, timeAnomalies, dataAnomalies);

      expect(result.chain).toBe(chain);
      expect(result.anomalyRecords).toEqual([]);
    });
  });

  describe('buildEmptyResult', () => {
    it('应该在无数据时返回正确结果', () => {
      const result = builder.buildEmptyResult('P001', 'T001');

      expect(result.chain.patientId).toBe('P001');
      expect(result.chain.transfusionId).toBe('T001');
      expect(result.completenessScore).toBe(0);
      expect(result.riskLevel).toBe('CRITICAL');
      expect(result.missingNodes.length).toBeGreaterThan(0);
    });
  });

  describe('buildAllMissingResult', () => {
    it('应该正确处理所有节点缺失的情况', () => {
      const chain = createMockChain();
      const result = builder.buildAllMissingResult(chain);

      expect(result.completenessScore).toBe(0);
      expect(result.riskLevel).toBe('CRITICAL');
      expect(result.missingNodes.length).toBe(chain.nodes.length);
    });
  });

  describe('generateSummary', () => {
    it('应该生成正确的摘要信息', () => {
      const chain = createMockChain(5, 2); // 5 total nodes, 2 missing
      const missingNodes: MissingNode[] = [
        {
          nodeId: 'node1',
          nodeName: 'Test 1',
          nodeType: NodeType.ORDER,
          severity: 'ERROR',
          reason: 'Missing'
        },
        {
          nodeId: 'node2',
          nodeName: 'Test 2',
          nodeType: NodeType.VERIFY,
          severity: 'WARNING',
          reason: 'Missing'
        }
      ];
      const anomalies: AnomalyRecord[] = [];

      const result = builder.buildResult(chain, missingNodes, anomalies);
      const summary = builder.generateSummary(result);

      expect(summary.totalNodes).toBe(5);
      expect(summary.missingNodesCount).toBe(2);
      expect(summary.presentNodes).toBe(3);
      expect(summary.errorCount).toBe(1);
      expect(summary.warningCount).toBe(1);
      expect(summary.anomalyCount).toBe(0);
    });
  });

  describe('generateLocalExplanations', () => {
    it('应该为缺失节点生成说明项', () => {
      const missingNodes: MissingNode[] = [
        {
          nodeId: 'node1',
          nodeName: '输血前核对',
          nodeType: NodeType.VERIFY,
          severity: 'ERROR',
          reason: 'Missing'
        }
      ];

      const explanations = builder.generateLocalExplanations(missingNodes);

      expect(explanations.length).toBe(1);
      expect(explanations[0].nodeId).toBe('node1');
      expect(explanations[0].nodeName).toBe('输血前核对');
      expect(explanations[0].explanation).toContain('必需节点缺失');
      expect(explanations[0].suggestion).toContain('补录');
    });
  });
});

// Helper functions
function createMockEvent(): BloodTransfusionEvent {
  return {
    patientId: 'P001',
    eventTime: new Date('2024-01-01 10:00:00'),
    eventType: NodeType.ORDER,
    sourceSystem: DataSourceType.HIS,
    details: { transfusionId: 'T001' }
  };
}

function createMockChain(totalNodes: number = 5, missingCount: number = 0): VerificationChain {
  const testConfig = new VerificationConfig();
  const nodes = testConfig.getAllNodes().slice(0, totalNodes);
  return {
    transfusionId: 'T001',
    patientId: 'P001',
    nodes,
    events: [],
    startTime: new Date(),
    completenessScore: Math.round(((nodes.length - missingCount) / nodes.length) * 100)
  };
}
