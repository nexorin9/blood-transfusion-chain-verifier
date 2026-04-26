/**
 * 输血科记录数据加载器
 * 从 CSV/JSON/Excel 加载输血科配血记录（配血时间、发放时间、回收时间）
 */

import * as fs from 'fs';
import * as path from 'path';
import { BloodTransfusionEvent, DataSourceType, NodeType } from '../types';

// 输血科记录原始格式
export interface BloodBankRecord {
  patientId?: string;           // 患者ID
  patientName?: string;         // 患者姓名
  transfusionId?: string;       // 输血ID/医嘱号
  bloodType?: string;           // 血型
  bloodUnitNo?: string;         // 血液编号
  bloodProduct?: string;        // 血液品种（如红细胞、血浆、血小板）
  amount?: string;               // 血液量
  crossMatchTime?: string;      // 配血时间
  crossMatchResult?: string;    // 配血结果
  crossMatchBy?: string;        // 配血者
  releaseTime?: string;         // 发放时间
  releaseResult?: string;      // 发放结果
  releasedBy?: string;          // 发放者
  returnTime?: string;          // 回收时间
  returnResult?: string;       // 回收结果
  returnedBy?: string;          // 回收者
  department?: string;          // 科室
  ward?: string;                // 病区
  bedNo?: string;               // 床号
  doctorId?: string;            // 开医嘱医生ID
  doctorName?: string;          // 开医嘱医生姓名
  remarks?: string;             // 备注
  [key: string]: any;           // 扩展字段
}

// 输血科操作类型
export enum BloodBankOperationType {
  CROSS_MATCH = '配血',
  RELEASE = '发放',
  RETURN = '回收'
}

export class BloodBankLoader {
  private records: BloodBankRecord[] = [];

  /**
   * 从 CSV 文件加载
   */
  async loadFromCsv(filePath: string): Promise<BloodBankRecord[]> {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.trim().split('\n');

    if (lines.length < 2) {
      throw new Error('CSV 文件内容为空或只有表头');
    }

    // 解析表头
    const headers = this.parseCsvLine(lines[0]);

    // 解析数据行
    const records: BloodBankRecord[] = [];
    for (let i = 1; i < lines.length; i++) {
      const values = this.parseCsvLine(lines[i]);
      const record: BloodBankRecord = {};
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
  async loadFromJson(filePath: string): Promise<BloodBankRecord[]> {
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
  async loadFromExcel(filePath: string): Promise<BloodBankRecord[]> {
    const xlsx = require('xlsx');
    const workbook = xlsx.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const jsonData = xlsx.utils.sheet_to_json(worksheet);

    this.records = jsonData as BloodBankRecord[];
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
   * 解析输血科记录，提取配血、发放、回收相关字段
   * 支持多种字段命名方式（中英文、下划线、大小写）
   */
  parseBloodBankRecords(records?: BloodBankRecord[]): BloodBankRecord[] {
    const recordsToParse = records || this.records;

    return recordsToParse.map(record => {
      // 尝试多种可能的字段名映射
      const normalized: BloodBankRecord = {
        patientId: record.patientId || record.PATIENT_ID || record.patient_id ||
                    record['患者ID'] || record['patientid'] || '',
        patientName: record.patientName || record.PATIENT_NAME || record.patient_name ||
                      record['患者姓名'] || record['patientname'] || '',
        transfusionId: record.transfusionId || record.TRANSFUSION_ID || record.transfusion_id ||
                       record.orderId || record.ORDER_ID || record['输血ID'] || record['医嘱号'] || '',
        bloodType: record.bloodType || record.BLOOD_TYPE || record.blood_type ||
                   record['血型'] || '',
        bloodUnitNo: record.bloodUnitNo || record.BLOOD_UNIT_NO || record.blood_unit_no ||
                     record.bloodUnit || record['血液编号'] || '',
        bloodProduct: record.bloodProduct || record.BLOOD_PRODUCT || record.blood_product ||
                      record.productType || record['血液品种'] || '',
        amount: record.amount || record.AMOUNT || record['血液量'] || '',
        crossMatchTime: record.crossMatchTime || record.CROSS_MATCH_TIME || record.cross_match_time ||
                        record.matchTime || record['配血时间'] || '',
        crossMatchResult: record.crossMatchResult || record.CROSS_MATCH_RESULT || record.cross_match_result ||
                          record.matchResult || record['配血结果'] || '',
        crossMatchBy: record.crossMatchBy || record.CROSS_MATCH_BY || record.cross_match_by ||
                      record['配血者'] || '',
        releaseTime: record.releaseTime || record.RELEASE_TIME || record.release_time ||
                     record['发放时间'] || '',
        releaseResult: record.releaseResult || record.RELEASE_RESULT || record.release_result ||
                       record['发放结果'] || '',
        releasedBy: record.releasedBy || record.RELEASED_BY || record.released_by ||
                    record['发放者'] || '',
        returnTime: record.returnTime || record.RETURN_TIME || record.return_time ||
                    record['回收时间'] || '',
        returnResult: record.returnResult || record.RETURN_RESULT || record.return_result ||
                      record['回收结果'] || '',
        returnedBy: record.returnedBy || record.RETURNED_BY || record.returned_by ||
                    record['回收者'] || '',
        department: record.department || record.DEPARTMENT || record.dept ||
                    record['科室'] || '',
        ward: record.ward || record.WARD || record['病区'] || '',
        bedNo: record.bedNo || record.BED_NO || record.bed_no ||
               record['床号'] || '',
        doctorId: record.doctorId || record.DOCTOR_ID || record.doctor_id ||
                  record['医生ID'] || '',
        doctorName: record.doctorName || record.DOCTOR_NAME || record.doctor_name ||
                     record['医生姓名'] || '',
        remarks: record.remarks || record.REMARKS || record['备注'] || ''
      };

      return normalized;
    });
  }

  /**
   * 将输血科记录转换为标准 BloodTransfusionEvent 格式
   * 每个记录可能生成多个事件（配血、发放、回收）
   */
  toBloodTransfusionEvents(records?: BloodBankRecord[]): BloodTransfusionEvent[] {
    const parsedRecords = this.parseBloodBankRecords(records);
    const events: BloodTransfusionEvent[] = [];

    parsedRecords
      .filter(record => record.patientId)
      .forEach(record => {
        // 配血事件
        if (record.crossMatchTime) {
          const crossMatchEvent = this.createBloodBankEvent(
            record,
            NodeType.PRE_TRANSFUSION,
            record.crossMatchTime,
            BloodBankOperationType.CROSS_MATCH
          );
          events.push(crossMatchEvent);
        }

        // 发放事件: 发放不是独立的验证节点，而是配血流程的一部分
        // 只记录到 details 中，不创建独立事件
        // (VERIFY 节点应由护理系统的输血前核对记录提供)

        // 回收事件
        if (record.returnTime) {
          const returnEvent = this.createBloodBankEvent(
            record,
            NodeType.POST_TRANSFUSION,
            record.returnTime,
            BloodBankOperationType.RETURN
          );
          events.push(returnEvent);
        }
      });

    return events;
  }

  /**
   * 创建输血科事件
   */
  private createBloodBankEvent(
    record: BloodBankRecord,
    nodeType: NodeType,
    timeStr: string,
    operationType: BloodBankOperationType
  ): BloodTransfusionEvent {
    const eventTime = timeStr ? new Date(timeStr) : new Date();

    return {
      patientId: record.patientId!,
      eventTime,
      eventType: nodeType,
      sourceSystem: DataSourceType.BLOOD_BANK,
      details: {
        transfusionId: record.transfusionId,
        bloodType: record.bloodType,
        bloodUnitNo: record.bloodUnitNo,
        bloodProduct: record.bloodProduct,
        amount: record.amount,
        department: record.department,
        ward: record.ward,
        bedNo: record.bedNo,
        doctorId: record.doctorId,
        doctorName: record.doctorName,
        patientName: record.patientName,
        remarks: record.remarks,
        operationType,
        crossMatchTime: record.crossMatchTime,
        crossMatchResult: record.crossMatchResult,
        crossMatchBy: record.crossMatchBy,
        releaseTime: record.releaseTime,
        releaseResult: record.releaseResult,
        releasedBy: record.releasedBy,
        returnTime: record.returnTime,
        returnResult: record.returnResult,
        returnedBy: record.returnedBy
      }
    };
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
  getRecords(): BloodBankRecord[] {
    return this.records;
  }

  /**
   * 验证记录完整性
   */
  validateRecords(records?: BloodBankRecord[]): { valid: boolean; errors: string[] } {
    const recordsToValidate = records || this.records;
    const errors: string[] = [];

    recordsToValidate.forEach((record, index) => {
      if (!record.patientId && !record.PATIENT_ID && !record['患者ID']) {
        errors.push(`第 ${index + 1} 行：缺少患者ID字段`);
      }
      // 输血科记录至少要有配血时间、发放时间或回收时间之一
      if (!record.crossMatchTime && !record.releaseTime && !record.returnTime &&
          !record.CROSS_MATCH_TIME && !record['配血时间']) {
        errors.push(`第 ${index + 1} 行：缺少时间字段（crossMatchTime/releaseTime/returnTime）`);
      }
    });

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * 处理输血科记录时间格式
   * 支持多种常见时间格式
   */
  parseTimeString(timeStr: string): Date | null {
    if (!timeStr) return null;

    // 尝试多种时间格式
    const formats = [
      // 标准格式
      /^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/,
      /^(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/,
      // 中文格式
      /^(\d{4})年(\d{1,2})月(\d{1,2})日\s+(\d{1,2}):(\d{2})$/,
      // 短格式
      /^(\d{4})-(\d{2})-(\d{2})$/,
      /^(\d{4})\/(\d{2})\/(\d{2})$/,
      // 带中文日期
      /^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})$/
    ];

    for (const format of formats) {
      const match = timeStr.match(format);
      if (match) {
        try {
          if (format === formats[2]) {
            // 中文格式：年 月 日 时:分
            return new Date(
              parseInt(match[1]),
              parseInt(match[2]) - 1,
              parseInt(match[3]),
              parseInt(match[4]),
              parseInt(match[5])
            );
          }
          return new Date(timeStr);
        } catch {
          continue;
        }
      }
    }

    // 最后尝试直接解析
    try {
      return new Date(timeStr);
    } catch {
      return null;
    }
  }
}

export default BloodBankLoader;
