/**
 * 通用多格式数据加载器
 * 统一接口加载任意格式（CSV/JSON/Excel），自动检测文件格式，
 * 返回标准化的 BloodTransfusionEvent[]
 */

import * as fs from 'fs';
import * as path from 'path';
import { BloodTransfusionEvent } from '../types';
import { HisLoader } from './hisLoader';
import { NursingLoader } from './nursingLoader';
import { BloodBankLoader } from './bloodBankLoader';

// 支持的文件格式
export type FileFormat = 'csv' | 'json' | 'xlsx' | 'xls' | 'unknown';

// 数据源类型
export type DataSource = 'his' | 'nursing' | 'bloodBank' | 'auto';

// 加载选项
export interface LoadOptions {
  dataSource?: DataSource;  // 数据源类型，auto 则自动检测
  format?: FileFormat;       // 文件格式，unknown 则自动检测
  mergeDuplicates?: boolean; // 是否合并重复事件
  sortByTime?: boolean;      // 是否按时间排序
}

// 加载结果
export interface LoadResult {
  events: BloodTransfusionEvent[];
  format: FileFormat;
  dataSource: DataSource;
  totalRecords: number;
  duplicatedRemoved: number;
  errors: string[];
}

export class UnifiedLoader {
  private hisLoader: HisLoader;
  private nursingLoader: NursingLoader;
  private bloodBankLoader: BloodBankLoader;

  constructor() {
    this.hisLoader = new HisLoader();
    this.nursingLoader = new NursingLoader();
    this.bloodBankLoader = new BloodBankLoader();
  }

  /**
   * 检测文件格式
   * 根据扩展名和文件内容检测
   */
  detectFormat(filePath: string): FileFormat {
    const ext = path.extname(filePath).toLowerCase();

    switch (ext) {
      case '.csv':
        return 'csv';
      case '.json':
        return 'json';
      case '.xlsx':
      case '.xls':
        return 'xlsx';
      default:
        // 尝试验证文件内容
        try {
          const content = fs.readFileSync(filePath, 'utf-8');
          const trimmed = content.trim();

          if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
            return 'json';
          }
          // CSV 通常有逗号分隔的表头
          const firstLine = trimmed.split('\n')[0];
          if (firstLine && firstLine.includes(',')) {
            return 'csv';
          }
        } catch {
          // 忽略读取错误
        }
        return 'unknown';
    }
  }

  /**
   * 自动检测数据源类型
   * 根据文件路径或内容特征判断
   */
  detectDataSource(filePath: string, events?: BloodTransfusionEvent[]): DataSource {
    const fileName = path.basename(filePath).toLowerCase();

    // 根据文件名判断（使用单词边界匹配，避免 'nursing' 被误判为 'his'）
    // 检查是否是独立的单词，而非子字符串
    const nameWithoutExt = fileName.replace(/\.(csv|json|xlsx|xls)$/, '');

    // 检查是否以特定前缀开头（更精确的匹配）
    if (nameWithoutExt.startsWith('his_') || nameWithoutExt.startsWith('his') ||
        nameWithoutExt.includes('_his_') || nameWithoutExt === 'his') {
      return 'his';
    }
    if (nameWithoutExt.startsWith('nursing_') || nameWithoutExt.startsWith('nurse') ||
        nameWithoutExt.includes('_nursing_') || nameWithoutExt.includes('_nurse') ||
        nameWithoutExt.includes('护理') || nameWithoutExt.includes('巡视') || nameWithoutExt.includes('patrol')) {
      return 'nursing';
    }
    if (nameWithoutExt.startsWith('blood_') || nameWithoutExt.startsWith('blood') ||
        nameWithoutExt.includes('_blood_') || nameWithoutExt.includes('输血') ||
        nameWithoutExt.includes('配血') || nameWithoutExt.includes('cross')) {
      return 'bloodBank';
    }

    // 如果有事件数据，根据数据源类型判断
    if (events && events.length > 0) {
      const sourceSystems = new Set(events.map(e => e.sourceSystem));
      if (sourceSystems.size === 1) {
        const source = events[0].sourceSystem;
        if (source === 'HIS') return 'his';
        if (source === 'NURSING') return 'nursing';
        if (source === 'BLOOD_BANK') return 'bloodBank';
      }
    }

    return 'auto';
  }

  /**
   * 统一加载入口
   * @param filePath 文件路径（支持 CSV/JSON/Excel）
   * @param options 加载选项
   */
  async load(filePath: string, options: LoadOptions = {}): Promise<LoadResult> {
    const result: LoadResult = {
      events: [],
      format: 'unknown',
      dataSource: options.dataSource || 'auto',
      totalRecords: 0,
      duplicatedRemoved: 0,
      errors: []
    };

    // 检测格式
    const format = options.format || this.detectFormat(filePath);
    result.format = format;

    if (format === 'unknown') {
      result.errors.push(`无法识别文件格式: ${filePath}`);
      return result;
    }

    // 检测数据源
    const dataSource = options.dataSource || this.detectDataSource(filePath);

    try {
      let events: BloodTransfusionEvent[];

      // 根据数据源类型选择加载器
      switch (dataSource) {
        case 'his':
          events = await this.hisLoader.load(filePath);
          break;
        case 'nursing':
          events = await this.nursingLoader.load(filePath);
          break;
        case 'bloodBank':
          events = await this.bloodBankLoader.load(filePath);
          break;
        case 'auto':
        default:
          // 尝试自动检测：先加载所有事件，然后根据数据源分类
          events = await this.loadAuto(filePath, format);
          break;
      }

      result.totalRecords = events.length;

      // 合并重复事件
      if (options.mergeDuplicates !== false) {
        const beforeCount = events.length;
        events = this.deduplicate(events);
        result.duplicatedRemoved = beforeCount - events.length;
      }

      // 按时间排序
      if (options.sortByTime !== false) {
        events = this.sortByTime(events);
      }

      result.events = events;
      result.dataSource = this.detectDataSource(filePath, events);

    } catch (error) {
      result.errors.push(`加载失败: ${error instanceof Error ? error.message : String(error)}`);
    }

    return result;
  }

  /**
   * 自动检测数据源加载
   */
  private async loadAuto(filePath: string, format: FileFormat): Promise<BloodTransfusionEvent[]> {
    // 首先尝试 HIS 加载器
    try {
      const hisEvents = await this.hisLoader.load(filePath);
      if (hisEvents.length > 0) {
        return hisEvents;
      }
    } catch {
      // HIS 加载器失败，继续尝试其他
    }

    // 尝试护理记录加载器
    try {
      const nursingEvents = await this.nursingLoader.load(filePath);
      if (nursingEvents.length > 0) {
        return nursingEvents;
      }
    } catch {
      // 护理加载器失败，继续尝试其他
    }

    // 最后尝试输血科加载器
    try {
      const bloodBankEvents = await this.bloodBankLoader.load(filePath);
      if (bloodBankEvents.length > 0) {
        return bloodBankEvents;
      }
    } catch {
      // 输血科加载器也失败
    }

    return [];
  }

  /**
   * 合并多个数据源的事件
   * @param eventsList 多个事件数组
   */
  mergeEvents(...eventsList: BloodTransfusionEvent[][]): BloodTransfusionEvent[] {
    const allEvents: BloodTransfusionEvent[] = [];

    for (const events of eventsList) {
      if (events && Array.isArray(events)) {
        allEvents.push(...events);
      }
    }

    return allEvents;
  }

  /**
   * 合并多个文件的事件
   * @param filePaths 文件路径数组
   * @param options 加载选项
   */
  async mergeFiles(filePaths: string[], options: LoadOptions = {}): Promise<BloodTransfusionEvent[]> {
    const allEvents: BloodTransfusionEvent[] = [];
    const results: LoadResult[] = [];

    for (const filePath of filePaths) {
      const result = await this.load(filePath, { ...options, mergeDuplicates: false, sortByTime: false });
      allEvents.push(...result.events);
      results.push(result);
    }

    // 合并后去重和排序
    const deduplicated = this.deduplicate(allEvents);
    return this.sortByTime(deduplicated);
  }

  /**
   * 去除重复事件
   * 基于患者ID、事件时间、事件类型、数据源进行去重
   */
  deduplicate(events: BloodTransfusionEvent[]): BloodTransfusionEvent[] {
    const seen = new Set<string>();
    const unique: BloodTransfusionEvent[] = [];

    for (const event of events) {
      // 生成唯一键
      const key = this.generateEventKey(event);

      if (!seen.has(key)) {
        seen.add(key);
        unique.push(event);
      }
    }

    return unique;
  }

  /**
   * 生成事件唯一键
   */
  private generateEventKey(event: BloodTransfusionEvent): string {
    const timeStr = event.eventTime instanceof Date
      ? event.eventTime.toISOString()
      : String(event.eventTime);

    return `${event.patientId}|${event.sourceSystem}|${event.eventType}|${timeStr}`;
  }

  /**
   * 按时间排序
   * @param events 事件数组
   * @param ascending 是否升序（true 为从早到晚，false 为从晚到早）
   */
  sortByTime(events: BloodTransfusionEvent[], ascending: boolean = true): BloodTransfusionEvent[] {
    return [...events].sort((a, b) => {
      const timeA = a.eventTime instanceof Date ? a.eventTime.getTime() : new Date(a.eventTime).getTime();
      const timeB = b.eventTime instanceof Date ? b.eventTime.getTime() : new Date(b.eventTime).getTime();

      return ascending ? timeA - timeB : timeB - timeA;
    });
  }

  /**
   * 按患者ID分组
   */
  groupByPatient(events: BloodTransfusionEvent[]): Map<string, BloodTransfusionEvent[]> {
    const grouped = new Map<string, BloodTransfusionEvent[]>();

    for (const event of events) {
      const patientId = event.patientId;
      if (!grouped.has(patientId)) {
        grouped.set(patientId, []);
      }
      grouped.get(patientId)!.push(event);
    }

    return grouped;
  }

  /**
   * 验证事件完整性
   */
  validateEvents(events: BloodTransfusionEvent[]): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    for (let i = 0; i < events.length; i++) {
      const event = events[i];

      if (!event.patientId) {
        errors.push(`事件 ${i + 1}: 缺少患者ID`);
      }

      if (!event.eventTime) {
        errors.push(`事件 ${i + 1}: 缺少事件时间`);
      }

      if (!event.eventType) {
        errors.push(`事件 ${i + 1}: 缺少事件类型`);
      }

      if (!event.sourceSystem) {
        errors.push(`事件 ${i + 1}: 缺少数据源`);
      }
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * 统计事件概览
   */
  getEventStats(events: BloodTransfusionEvent[]): {
    total: number;
    bySource: Record<string, number>;
    byType: Record<string, number>;
    byPatient: number;
  } {
    const bySource: Record<string, number> = {};
    const byType: Record<string, number> = {};
    const patients = new Set<string>();

    for (const event of events) {
      // 按数据源统计
      bySource[event.sourceSystem] = (bySource[event.sourceSystem] || 0) + 1;

      // 按类型统计
      byType[event.eventType] = (byType[event.eventType] || 0) + 1;

      // 患者数
      patients.add(event.patientId);
    }

    return {
      total: events.length,
      bySource,
      byType,
      byPatient: patients.size
    };
  }
}

export default UnifiedLoader;
