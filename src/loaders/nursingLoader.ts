/**
 * 护理记录数据加载器
 * 从 CSV/JSON/Excel 加载护理输血相关记录（输血前核对、输血中巡视、输血后记录）
 */

import * as fs from 'fs';
import * as path from 'path';
import { BloodTransfusionEvent, DataSourceType, NodeType } from '../types';

// 护理记录原始格式
export interface NursingRecord {
  patientId?: string;           // 患者ID
  patientName?: string;         // 患者姓名
  transfusionId?: string;       // 输血ID/医嘱号
  recordType?: string;          // 记录类型（输血前核对/输血中巡视/输血后记录）
  verifyTime?: string;          // 核对时间
  patrolTime?: string;          // 巡视时间（输血中可能多次）
  recordTime?: string;          // 记录时间
  bloodType?: string;           // 血型
  bloodUnitNo?: string;         // 血液编号
  amount?: string;              // 输血量
  nurseId?: string;             // 护士ID
  nurseName?: string;           // 护士姓名
  department?: string;          // 科室
  bedNo?: string;               // 床号
  preVerifyResult?: string;     // 输血前核对结果
  duringPatrolResult?: string;  // 巡视结果
  postRecordResult?: string;   // 输血后记录结果
  vitalSigns?: string;          // 生命体征
  remarks?: string;             // 备注
  [key: string]: any;           // 扩展字段
}

// 护理记录类型枚举（用于内部区分）
export enum NursingRecordType {
  PRE_VERIFY = '输血前核对',
  DURING_PATROL = '输血中巡视',
  POST_RECORD = '输血后记录'
}

export class NursingLoader {
  private records: NursingRecord[] = [];

  /**
   * 从 CSV 文件加载
   */
  async loadFromCsv(filePath: string): Promise<NursingRecord[]> {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.trim().split('\n');

    if (lines.length < 2) {
      throw new Error('CSV 文件内容为空或只有表头');
    }

    // 解析表头
    const headers = this.parseCsvLine(lines[0]);

    // 解析数据行
    const records: NursingRecord[] = [];
    for (let i = 1; i < lines.length; i++) {
      const values = this.parseCsvLine(lines[i]);
      const record: NursingRecord = {};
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
  async loadFromJson(filePath: string): Promise<NursingRecord[]> {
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
  async loadFromExcel(filePath: string): Promise<NursingRecord[]> {
    const xlsx = require('xlsx');
    const workbook = xlsx.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const jsonData = xlsx.utils.sheet_to_json(worksheet);

    this.records = jsonData as NursingRecord[];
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
   * 解析护理记录，提取输血相关字段
   * 支持多种字段命名方式（中英文、下划线、大小写）
   */
  parseNursingRecords(records?: NursingRecord[]): NursingRecord[] {
    const recordsToParse = records || this.records;

    return recordsToParse.map(record => {
      // 尝试多种可能的字段名映射
      const normalized: NursingRecord = {
        patientId: record.patientId || record.PATIENT_ID || record.patient_id ||
                    record['患者ID'] || record['patientid'] || '',
        patientName: record.patientName || record.PATIENT_NAME || record.patient_name ||
                      record['患者姓名'] || record['patientname'] || '',
        transfusionId: record.transfusionId || record.TRANSFUSION_ID || record.transfusion_id ||
                       record.orderId || record.ORDER_ID || record['输血ID'] || record['医嘱号'] || '',
        recordType: record.recordType || record.RECORD_TYPE || record.record_type ||
                    record['记录类型'] || '',
        verifyTime: record.verifyTime || record.VERIFY_TIME || record.verify_time ||
                     record['核对时间'] || '',
        patrolTime: record.patrolTime || record.PATROL_TIME || record.patrol_time ||
                     record['巡视时间'] || '',
        recordTime: record.recordTime || record.RECORD_TIME || record.record_time ||
                    record['记录时间'] || '',
        bloodType: record.bloodType || record.BLOOD_TYPE || record.blood_type ||
                   record['血型'] || '',
        bloodUnitNo: record.bloodUnitNo || record.BLOOD_UNIT_NO || record.blood_unit_no ||
                     record.bloodUnit || record['血液编号'] || '',
        amount: record.amount || record.AMOUNT || record['输血量'] || '',
        nurseId: record.nurseId || record.NURSE_ID || record.nurse_id ||
                 record['护士ID'] || '',
        nurseName: record.nurseName || record.NURSE_NAME || record.nurse_name ||
                   record['护士姓名'] || record.nurse || '',
        department: record.department || record.DEPARTMENT || record.dept ||
                    record['科室'] || '',
        bedNo: record.bedNo || record.BED_NO || record.bed_no ||
               record['床号'] || '',
        preVerifyResult: record.preVerifyResult || record.PRE_VERIFY_RESULT ||
                         record.pre_verify_result || record['核对结果'] || '',
        duringPatrolResult: record.duringPatrolResult || record.DURING_PATROL_RESULT ||
                            record['巡视结果'] || '',
        postRecordResult: record.postRecordResult || record.POST_RECORD_RESULT ||
                          record['输血后记录'] || '',
        vitalSigns: record.vitalSigns || record.VITAL_SIGNS || record.vital_signs ||
                    record['生命体征'] || '',
        remarks: record.remarks || record.REMARKS || record.remarks || record['备注'] || ''
      };

      return normalized;
    });
  }

  /**
   * 判断记录类型
   * 根据 recordType 字段或时间字段判断是哪种护理记录
   */
  private determineRecordType(record: NursingRecord): NodeType {
    const recordType = (record.recordType || '').toLowerCase();
    const verifyTime = record.verifyTime;
    const patrolTime = record.patrolTime;
    const recordTime = record.recordTime;

    // 根据记录类型字段判断
    if (recordType.includes('输血前') || recordType.includes('核对') || recordType.includes('verify')) {
      return NodeType.VERIFY;
    }
    if (recordType.includes('输血中') || recordType.includes('巡视') || recordType.includes('patrol')) {
      return NodeType.DURING_TRANSFUSION;
    }
    if (recordType.includes('输血后') || recordType.includes('后记录') || recordType.includes('post')) {
      return NodeType.POST_TRANSFUSION;
    }

    // 根据时间字段判断（如果只有特定时间字段）
    if (verifyTime && !patrolTime && !recordTime) {
      return NodeType.VERIFY;
    }
    if (patrolTime && !verifyTime) {
      return NodeType.DURING_TRANSFUSION;
    }
    if (recordTime && !verifyTime && !patrolTime) {
      return NodeType.POST_TRANSFUSION;
    }

    // 默认返回 VERIFY（输血前核对）
    return NodeType.VERIFY;
  }

  /**
   * 将护理记录转换为标准 BloodTransfusionEvent 格式
   * 特别注意处理输血中巡视的多次记录
   */
  toBloodTransfusionEvents(records?: NursingRecord[]): BloodTransfusionEvent[] {
    const parsedRecords = this.parseNursingRecords(records);
    const events: BloodTransfusionEvent[] = [];

    parsedRecords
      .filter(record => record.patientId)
      .forEach(record => {
        const recordType = this.determineRecordType(record);

        // 根据记录类型决定使用哪个时间字段
        let eventTimeStr = '';
        if (recordType === NodeType.VERIFY) {
          eventTimeStr = record.verifyTime || record.recordTime || '';
        } else if (recordType === NodeType.DURING_TRANSFUSION) {
          eventTimeStr = record.patrolTime || record.recordTime || '';
        } else {
          eventTimeStr = record.recordTime || record.verifyTime || '';
        }

        const eventTime = eventTimeStr ? new Date(eventTimeStr) : new Date();

        const event: BloodTransfusionEvent = {
          patientId: record.patientId!,
          eventTime,
          eventType: recordType,
          sourceSystem: DataSourceType.NURSING,
          details: {
            transfusionId: record.transfusionId,
            bloodType: record.bloodType,
            bloodUnitNo: record.bloodUnitNo,
            amount: record.amount,
            nurseId: record.nurseId,
            nurseName: record.nurseName,
            department: record.department,
            bedNo: record.bedNo,
            patientName: record.patientName,
            recordType: record.recordType,
            verifyTime: record.verifyTime,
            patrolTime: record.patrolTime,
            recordTime: record.recordTime,
            preVerifyResult: record.preVerifyResult,
            duringPatrolResult: record.duringPatrolResult,
            postRecordResult: record.postRecordResult,
            vitalSigns: record.vitalSigns,
            remarks: record.remarks
          }
        };

        events.push(event);
      });

    return events;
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
  getRecords(): NursingRecord[] {
    return this.records;
  }

  /**
   * 验证记录完整性
   */
  validateRecords(records?: NursingRecord[]): { valid: boolean; errors: string[] } {
    const recordsToValidate = records || this.records;
    const errors: string[] = [];

    recordsToValidate.forEach((record, index) => {
      if (!record.patientId && !record.PATIENT_ID && !record['患者ID']) {
        errors.push(`第 ${index + 1} 行：缺少患者ID字段`);
      }
      // 护理记录至少要有核对时间、巡视时间或记录时间之一
      if (!record.verifyTime && !record.patrolTime && !record.recordTime &&
          !record.VERIFY_TIME && !record['核对时间']) {
        errors.push(`第 ${index + 1} 行：缺少时间字段（verifyTime/patrolTime/recordTime）`);
      }
    });

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * 处理护理记录时间格式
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

export default NursingLoader;
