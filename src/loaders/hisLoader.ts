/**
 * HIS 计费数据加载器
 * 从 CSV/JSON/Excel 加载 HIS 输血计费记录
 */

import * as fs from 'fs';
import * as path from 'path';
import { BloodTransfusionEvent, DataSourceType, NodeType } from '../types';

// HIS 记录原始格式（根据常见HIS系统字段）
export interface HisRecord {
  patientId?: string;       // 患者ID
  patientName?: string;     // 患者姓名
  transfusionId?: string;   // 输血ID/医嘱号
  orderTime?: string;       // 医嘱下达时间
  chargeTime?: string;      // 计费时间
  bloodType?: string;       // 血型
  bloodUnitNo?: string;     // 血液编号
  amount?: string;          // 输血量
  nurseId?: string;         // 执行护士ID
  nurseName?: string;       // 执行护士姓名
  doctorId?: string;        // 开医嘱医生ID
  doctorName?: string;      // 开医嘱医生姓名
  department?: string;      // 科室
  remarks?: string;         // 备注
  [key: string]: any;       // 扩展字段
}

export class HisLoader {
  private records: HisRecord[] = [];

  /**
   * 从 CSV 文件加载
   */
  async loadFromCsv(filePath: string): Promise<HisRecord[]> {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.trim().split('\n');

    if (lines.length < 2) {
      throw new Error('CSV 文件内容为空或只有表头');
    }

    // 解析表头
    const headers = this.parseCsvLine(lines[0]);

    // 解析数据行
    const records: HisRecord[] = [];
    for (let i = 1; i < lines.length; i++) {
      const values = this.parseCsvLine(lines[i]);
      const record: HisRecord = {};
      headers.forEach((header, index) => {
        record[header.trim()] = values[index]?.trim() || '';
      });
      records.push(record);
    }

    this.records = records;
    return records;
  }

  /**
   * 从 JSON 文件加载
   */
  async loadFromJson(filePath: string): Promise<HisRecord[]> {
    const content = fs.readFileSync(filePath, 'utf-8');
    const data = JSON.parse(content);

    if (Array.isArray(data)) {
      this.records = data;
    } else if (data.records && Array.isArray(data.records)) {
      this.records = data.records;
    } else if (data.data && Array.isArray(data.data)) {
      this.records = data.data;
    } else {
      throw new Error('JSON 格式不正确：期望数组或包含 records/data 字段的对象');
    }

    return this.records;
  }

  /**
   * 从 Excel 文件加载
   */
  async loadFromExcel(filePath: string): Promise<HisRecord[]> {
    // 动态导入 xlsx（可选依赖）
    const xlsx = require('xlsx');
    const workbook = xlsx.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const jsonData = xlsx.utils.sheet_to_json(worksheet);

    this.records = jsonData as HisRecord[];
    return this.records;
  }

  /**
   * 解析 CSV 行（处理带引号的字段）
   */
  private parseCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      const nextChar = line[i + 1];

      if (char === '"' && inQuotes && nextChar === '"') {
        current += '"';
        i++; // 跳过下一个引号
      } else if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current);

    return result;
  }

  /**
   * 解析 HIS 记录，提取输血相关字段
   */
  parseRecords(records?: HisRecord[]): HisRecord[] {
    const recordsToParse = records || this.records;

    return recordsToParse.map(record => {
      // 尝试多种可能的字段名映射
      const normalized: HisRecord = {
        patientId: record.patientId || record.PATIENT_ID || record.patient_id || record['患者ID'] || '',
        patientName: record.patientName || record.PATIENT_NAME || record.patient_name || record['患者姓名'] || '',
        transfusionId: record.transfusionId || record.TRANSFUSION_ID || record.transfusion_id ||
                       record.orderId || record.ORDER_ID || record.order_id || record['输血ID'] || record['医嘱号'] || '',
        orderTime: record.orderTime || record.ORDER_TIME || record.order_time || record['医嘱时间'] || '',
        chargeTime: record.chargeTime || record.CHARGETIME || record.charge_time || record['计费时间'] || '',
        bloodType: record.bloodType || record.BLOOD_TYPE || record.blood_type || record['血型'] || '',
        bloodUnitNo: record.bloodUnitNo || record.BLOOD_UNIT_NO || record.blood_unit_no ||
                     record.bloodUnit || record['血液编号'] || '',
        amount: record.amount || record.AMOUNT || record['输血量'] || '',
        nurseId: record.nurseId || record.NURSE_ID || record.nurse_id || record['护士ID'] || '',
        nurseName: record.nurseName || record.NURSE_NAME || record.nurse_name || record['护士姓名'] || '',
        doctorId: record.doctorId || record.DOCTOR_ID || record.doctor_id || record['医生ID'] || '',
        doctorName: record.doctorName || record.DOCTOR_NAME || record.doctor_name || record['医生姓名'] || '',
        department: record.department || record.DEPARTMENT || record.dept || record['科室'] || '',
        remarks: record.remarks || record.REMARKS || record.remarks || record['备注'] || ''
      };

      return normalized;
    });
  }

  /**
   * 将 HIS 记录转换为标准 BloodTransfusionEvent 格式
   */
  toBloodTransfusionEvents(records?: HisRecord[]): BloodTransfusionEvent[] {
    const parsedRecords = this.parseRecords(records);

    return parsedRecords
      .filter(record => record.patientId && record.transfusionId)
      .map(record => {
        // 优先使用计费时间，其次使用医嘱时间
        const eventTimeStr = record.chargeTime || record.orderTime;
        const eventTime = eventTimeStr ? new Date(eventTimeStr) : new Date();

        // 判断事件类型
        let eventType = NodeType.ORDER;
        if (record.chargeTime && record.orderTime) {
          // 如果两者都有，说明是计费事件
          eventType = NodeType.ORDER;
        } else if (record.chargeTime) {
          eventType = NodeType.ORDER; // 计费即视为医嘱执行
        }

        const event: BloodTransfusionEvent = {
          patientId: record.patientId!,
          eventTime,
          eventType,
          sourceSystem: DataSourceType.HIS,
          details: {
            transfusionId: record.transfusionId,
            bloodType: record.bloodType,
            bloodUnitNo: record.bloodUnitNo,
            amount: record.amount,
            nurseId: record.nurseId,
            nurseName: record.nurseName,
            doctorId: record.doctorId,
            doctorName: record.doctorName,
            department: record.department,
            remarks: record.remarks,
            patientName: record.patientName,
            orderTime: record.orderTime,
            chargeTime: record.chargeTime
          }
        };

        return event;
      });
  }

  /**
   * 统一加载入口（自动检测格式）
   */
  async load(filePath: string): Promise<BloodTransfusionEvent[]> {
    const ext = path.extname(filePath).toLowerCase();

    switch (ext) {
      case '.csv':
        await this.loadFromCsv(filePath);
        break;
      case '.json':
        await this.loadFromJson(filePath);
        break;
      case '.xlsx':
      case '.xls':
        await this.loadFromExcel(filePath);
        break;
      default:
        throw new Error(`不支持的文件格式: ${ext}，支持的格式：.csv, .json, .xlsx, .xls`);
    }

    return this.toBloodTransfusionEvents();
  }

  /**
   * 获取加载的原始记录
   */
  getRecords(): HisRecord[] {
    return this.records;
  }

  /**
   * 验证记录完整性
   */
  validateRecords(records?: HisRecord[]): { valid: boolean; errors: string[] } {
    const recordsToValidate = records || this.records;
    const errors: string[] = [];

    recordsToValidate.forEach((record, index) => {
      if (!record.patientId && !record.PATIENT_ID && !record['患者ID']) {
        errors.push(`第 ${index + 1} 行：缺少患者ID字段`);
      }
      if (!record.transfusionId && !record.ORDER_ID && !record['输血ID'] && !record['医嘱号']) {
        errors.push(`第 ${index + 1} 行：缺少输血ID/医嘱号字段`);
      }
    });

    return {
      valid: errors.length === 0,
      errors
    };
  }
}

export default HisLoader;
