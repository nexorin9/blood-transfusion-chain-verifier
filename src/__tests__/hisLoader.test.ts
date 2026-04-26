/**
 * HisLoader 单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import { HisLoader, HisRecord } from '../loaders/hisLoader';
import { DataSourceType, NodeType } from '../types';

describe('HisLoader', () => {
  const testDataDir = path.join(__dirname, '../../data/test');

  beforeAll(() => {
    // 创建测试用的临时数据目录
    if (!fs.existsSync(testDataDir)) {
      fs.mkdirSync(testDataDir, { recursive: true });
    }
  });

  afterAll(() => {
    // 清理测试数据目录
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true });
    }
  });

  describe('parseCsvLine', () => {
    it('应该正确解析简单的CSV行', () => {
      const loader = new HisLoader();
      const line = 'field1,field2,field3';
      const result = (loader as any).parseCsvLine(line);
      expect(result).toEqual(['field1', 'field2', 'field3']);
    });

    it('应该正确处理带引号的字段', () => {
      const loader = new HisLoader();
      const line = '"field1 with spaces","field2,with,commas",field3';
      const result = (loader as any).parseCsvLine(line);
      expect(result).toEqual(['field1 with spaces', 'field2,with,commas', 'field3']);
    });

    it('应该正确处理转义的引号', () => {
      const loader = new HisLoader();
      const line = '"field1 ""quoted""","normal field"';
      const result = (loader as any).parseCsvLine(line);
      expect(result).toEqual(['field1 "quoted"', 'normal field']);
    });
  });

  describe('parseRecords', () => {
    it('应该正确解析标准字段名', () => {
      const loader = new HisLoader();
      const records: HisRecord[] = [
        {
          patientId: 'P001',
          transfusionId: 'T001',
          orderTime: '2024-01-01 10:00:00',
          bloodType: 'A'
        }
      ];

      const parsed = loader.parseRecords(records);
      expect(parsed[0].patientId).toBe('P001');
      expect(parsed[0].transfusionId).toBe('T001');
    });

    it('应该正确映射多种可能的字段名变体', () => {
      const loader = new HisLoader();
      const records: HisRecord[] = [
        {
          PATIENT_ID: 'P002',
          TRANSFUSION_ID: 'T002',
          ORDER_TIME: '2024-01-01 11:00:00',
          BLOOD_TYPE: 'B'
        }
      ];

      const parsed = loader.parseRecords(records);
      expect(parsed[0].patientId).toBe('P002');
      expect(parsed[0].transfusionId).toBe('T002');
      expect(parsed[0].bloodType).toBe('B');
    });

    it('应该处理中文字段名', () => {
      const loader = new HisLoader();
      const records: HisRecord[] = [
        {
          '患者ID': 'P003',
          '输血ID': 'T003',
          '血型': 'O'
        }
      ];

      const parsed = loader.parseRecords(records);
      expect(parsed[0].patientId).toBe('P003');
      expect(parsed[0].transfusionId).toBe('T003');
      expect(parsed[0].bloodType).toBe('O');
    });
  });

  describe('toBloodTransfusionEvents', () => {
    it('应该正确转换有效记录', () => {
      const loader = new HisLoader();
      const records: HisRecord[] = [
        {
          patientId: 'P001',
          transfusionId: 'T001',
          orderTime: '2024-01-01 10:00:00',
          bloodType: 'A',
          bloodUnitNo: 'BU001'
        }
      ];

      const events = loader.toBloodTransfusionEvents(records);
      expect(events.length).toBe(1);
      expect(events[0].patientId).toBe('P001');
      expect(events[0].sourceSystem).toBe(DataSourceType.HIS);
      expect(events[0].eventType).toBe(NodeType.ORDER);
      expect(events[0].details.bloodType).toBe('A');
      expect(events[0].details.bloodUnitNo).toBe('BU001');
    });

    it('应该过滤掉缺少patientId的记录', () => {
      const loader = new HisLoader();
      const records: HisRecord[] = [
        {
          patientId: '',
          transfusionId: 'T001',
          orderTime: '2024-01-01 10:00:00'
        }
      ];

      const events = loader.toBloodTransfusionEvents(records);
      expect(events.length).toBe(0);
    });

    it('应该过滤掉缺少transfusionId的记录', () => {
      const loader = new HisLoader();
      const records: HisRecord[] = [
        {
          patientId: 'P001',
          transfusionId: '',
          orderTime: '2024-01-01 10:00:00'
        }
      ];

      const events = loader.toBloodTransfusionEvents(records);
      expect(events.length).toBe(0);
    });

    it('应该优先使用计费时间而非医嘱时间', () => {
      const loader = new HisLoader();
      const records: HisRecord[] = [
        {
          patientId: 'P001',
          transfusionId: 'T001',
          orderTime: '2024-01-01 10:00:00',
          chargeTime: '2024-01-01 12:00:00'
        }
      ];

      const events = loader.toBloodTransfusionEvents(records);
      expect(events[0].details.orderTime).toBe('2024-01-01 10:00:00');
      expect(events[0].details.chargeTime).toBe('2024-01-01 12:00:00');
    });
  });

  describe('validateRecords', () => {
    it('应该正确验证有效记录', () => {
      const loader = new HisLoader();
      const records: HisRecord[] = [
        { patientId: 'P001', transfusionId: 'T001' },
        { patientId: 'P002', transfusionId: 'T002' }
      ];

      const result = loader.validateRecords(records);
      expect(result.valid).toBe(true);
      expect(result.errors.length).toBe(0);
    });

    it('应该检测到缺少患者ID的记录', () => {
      const loader = new HisLoader();
      const records: HisRecord[] = [
        { patientId: '', transfusionId: 'T001' }
      ];

      const result = loader.validateRecords(records);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBe(1);
      expect(result.errors[0]).toContain('患者ID');
    });

    it('应该检测到缺少输血ID的记录', () => {
      const loader = new HisLoader();
      const records: HisRecord[] = [
        { patientId: 'P001', transfusionId: '' }
      ];

      const result = loader.validateRecords(records);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBe(1);
      expect(result.errors[0]).toContain('输血ID');
    });
  });

  describe('loadFromCsv', () => {
    it('应该正确加载CSV文件', async () => {
      const csvPath = path.join(testDataDir, 'test_his.csv');
      const csvContent = `patientId,transfusionId,orderTime,bloodType
P001,T001,2024-01-01 10:00:00,A
P002,T002,2024-01-01 11:00:00,B`;
      fs.writeFileSync(csvPath, csvContent, 'utf-8');

      const loader = new HisLoader();
      await loader.loadFromCsv(csvPath);
      const records = loader.getRecords();

      expect(records.length).toBe(2);
      expect(records[0].patientId).toBe('P001');
      expect(records[1].patientId).toBe('P002');
    });

    it('应该在CSV文件为空时抛出错误', async () => {
      const csvPath = path.join(testDataDir, 'empty.csv');
      fs.writeFileSync(csvPath, '', 'utf-8');

      const loader = new HisLoader();
      await expect(loader.loadFromCsv(csvPath)).rejects.toThrow('CSV 文件内容为空或只有表头');
    });
  });

  describe('loadFromJson', () => {
    it('应该正确加载JSON数组格式', async () => {
      const jsonPath = path.join(testDataDir, 'test_his.json');
      const jsonContent = JSON.stringify([
        { patientId: 'P001', transfusionId: 'T001', bloodType: 'A' },
        { patientId: 'P002', transfusionId: 'T002', bloodType: 'B' }
      ]);
      fs.writeFileSync(jsonPath, jsonContent, 'utf-8');

      const loader = new HisLoader();
      await loader.loadFromJson(jsonPath);
      const records = loader.getRecords();

      expect(records.length).toBe(2);
      expect(records[0].patientId).toBe('P001');
    });

    it('应该正确加载包含records字段的JSON', async () => {
      const jsonPath = path.join(testDataDir, 'test_his_records.json');
      const jsonContent = JSON.stringify({
        records: [
          { patientId: 'P001', transfusionId: 'T001' }
        ]
      });
      fs.writeFileSync(jsonPath, jsonContent, 'utf-8');

      const loader = new HisLoader();
      await loader.loadFromJson(jsonPath);
      const records = loader.getRecords();

      expect(records.length).toBe(1);
    });

    it('应该正确加载包含data字段的JSON', async () => {
      const jsonPath = path.join(testDataDir, 'test_his_data.json');
      const jsonContent = JSON.stringify({
        data: [
          { patientId: 'P001', transfusionId: 'T001' }
        ]
      });
      fs.writeFileSync(jsonPath, jsonContent, 'utf-8');

      const loader = new HisLoader();
      await loader.loadFromJson(jsonPath);
      const records = loader.getRecords();

      expect(records.length).toBe(1);
    });
  });
});
