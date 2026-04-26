/**
 * CSV 清单导出器
 * 将验证结果导出为 CSV 格式
 * 支持：缺失节点明细、可疑记录清单、完整结果
 */

import { ChainVerificationResult, MissingNode, AnomalyRecord, RiskLevel } from '../types';
import * as fs from 'fs';
import * as path from 'path';

/**
 * CSV 列定义接口
 */
export interface CsvColumn<T> {
  header: string;      // 列标题
  accessor: (item: T) => string;  // 数据访问器
}

/**
 * CSV 导出选项
 */
export interface CsvExporterOptions {
  outputDir?: string;           // 输出目录
  encoding?: BufferEncoding;    // 文件编码，默认 utf8
  includeBom?: boolean;         // 是否包含 BOM（Excel 兼容）
  dateFormat?: string;          // 日期格式
  delimiter?: string;            // 分隔符，默认逗号
}

/**
 * CSV 导出器类
 */
export class CsvExporter {
  private options: Required<CsvExporterOptions>;

  constructor(options?: CsvExporterOptions) {
    this.options = {
      outputDir: options?.outputDir || './output',
      encoding: options?.encoding || 'utf8',
      includeBom: options?.includeBom ?? true,
      dateFormat: options?.dateFormat || 'YYYY-MM-DD HH:mm:ss',
      delimiter: options?.delimiter || ','
    };
  }

  /**
   * 导出缺失节点 CSV
   * @param result 验证结果
   * @param fileName 文件名（不含路径）
   */
  exportMissingNodes(result: ChainVerificationResult, fileName?: string): string {
    const outputPath = this.resolveOutputPath(fileName || 'missing_nodes.csv');
    const columns = this.getMissingNodesColumns();

    let csv = this.generateCsvHeader(columns);

    if (result.missingNodes.length === 0) {
      // 无缺失节点时写入表头和提示行
      csv += this.formatRow(['无缺失节点', '', '', '', '', '']);
    } else {
      for (const node of result.missingNodes) {
        const row = columns.map(col => col.accessor(node));
        csv += this.formatRow(row);
      }
    }

    this.ensureDir(path.dirname(outputPath));
    this.writeFile(outputPath, csv);
    return outputPath;
  }

  /**
   * 导出完整结果 CSV
   * @param result 验证结果
   * @param fileName 文件名
   */
  exportFullResults(result: ChainVerificationResult, fileName?: string): string {
    const outputPath = this.resolveOutputPath(fileName || 'full_results.csv');
    const summaryColumns = this.getSummaryColumns();
    const nodeColumns = this.getChainNodesColumns();
    const missingColumns = this.getMissingNodesColumns();
    const anomalyColumns = this.getAnomalyColumns();

    // Section 1: 摘要信息
    let csv = '===== 输血闭环五签验证结果 =====\n';
    csv += this.generateSection('摘要信息', summaryColumns, [this.buildSummaryRow(result)]);
    csv += '\n';

    // Section 2: 验证链节点
    csv += this.generateSection('验证链节点', nodeColumns, result.chain.nodes.map(n => ({
      nodeId: n.nodeId,
      nodeName: n.nodeName,
      nodeType: n.nodeType,
      required: n.required ? '必需' : '可选',
      dataSource: n.dataSource,
      hasEvent: result.chain.events.some(e => e.eventType === n.nodeType) ? '有' : '无'
    })));
    csv += '\n';

    // Section 3: 缺失节点
    csv += this.generateSection('缺失节点明细', missingColumns, result.missingNodes);
    csv += '\n';

    // Section 4: 异常记录
    csv += this.generateSection('异常记录', anomalyColumns, result.anomalyRecords);
    csv += '\n';

    // Section 5: 整改建议
    csv += '===== 整改建议 =====\n';
    result.recommendations.forEach((rec, idx) => {
      csv += this.formatRow([`${idx + 1}`, rec]);
    });
    csv += '\n';

    // Section 6: 事件列表
    csv += '===== 关联事件列表 =====\n';
    csv += this.generateCsvHeader(this.getEventColumns());
    for (const event of result.chain.events) {
      csv += this.formatRow(this.getEventColumns().map(col => col.accessor(event)));
    }

    this.ensureDir(path.dirname(outputPath));
    this.writeFile(outputPath, csv);
    return outputPath;
  }

  /**
   * 导出可疑记录 CSV（异常记录）
   * @param result 验证结果
   * @param fileName 文件名
   */
  exportSuspiciousRecords(result: ChainVerificationResult, fileName?: string): string {
    const outputPath = this.resolveOutputPath(fileName || 'suspicious_records.csv');
    const columns = this.getAnomalyColumns();

    let csv = this.generateCsvHeader(columns);

    if (result.anomalyRecords.length === 0) {
      csv += this.formatRow(['无异常记录', '', '', '']);
    } else {
      for (const record of result.anomalyRecords) {
        const row = columns.map(col => col.accessor(record));
        csv += this.formatRow(row);
      }
    }

    this.ensureDir(path.dirname(outputPath));
    this.writeFile(outputPath, csv);
    return outputPath;
  }

  /**
   * 导出链事件 CSV
   * @param result 验证结果
   * @param fileName 文件名
   */
  exportChainEvents(result: ChainVerificationResult, fileName?: string): string {
    const outputPath = this.resolveOutputPath(fileName || 'chain_events.csv');
    const columns = this.getEventColumns();

    let csv = this.generateCsvHeader(columns);
    for (const event of result.chain.events) {
      const row = columns.map(col => col.accessor(event));
      csv += this.formatRow(row);
    }

    this.ensureDir(path.dirname(outputPath));
    this.writeFile(outputPath, csv);
    return outputPath;
  }

  /**
   * 生成 CSV 头行
   */
  private generateCsvHeader(columns: CsvColumn<any>[]): string {
    return this.formatRow(columns.map(col => col.header));
  }

  /**
   * 生成 CSV 分节
   */
  private generateSection(title: string, columns: CsvColumn<any>[], data: any[]): string {
    let section = `--- ${title} ---\n`;
    section += this.generateCsvHeader(columns);
    for (const item of data) {
      const row = columns.map(col => col.accessor(item));
      section += this.formatRow(row);
    }
    return section;
  }

  /**
   * 获取缺失节点列定义
   */
  private getMissingNodesColumns(): CsvColumn<MissingNode>[] {
    return [
      { header: '节点ID', accessor: n => n.nodeId },
      { header: '节点名称', accessor: n => n.nodeName },
      { header: '节点类型', accessor: n => n.nodeType },
      { header: '严重程度', accessor: n => n.severity === 'ERROR' ? '必需缺失' : '可选缺失' },
      {
        header: '期望时间范围',
        accessor: n => {
          if (!n.expectedTimeRange) return '未知';
          return `${this.formatDate(n.expectedTimeRange.earliest)} ~ ${this.formatDate(n.expectedTimeRange.latest)}`;
        }
      },
      { header: '缺失原因', accessor: n => n.reason }
    ];
  }

  /**
   * 获取异常记录列定义
   */
  private getAnomalyColumns(): CsvColumn<AnomalyRecord>[] {
    return [
      { header: '患者ID', accessor: r => r.event.patientId },
      { header: '事件类型', accessor: r => r.event.eventType },
      { header: '异常类型', accessor: r => this.getAnomalyTypeName(r.anomalyType) },
      { header: '事件时间', accessor: r => this.formatDate(r.event.eventTime) },
      { header: '异常描述', accessor: r => r.description },
      { header: '血液编号', accessor: r => r.event.details?.bloodUnitNo || '' },
      { header: '护士', accessor: r => r.event.details?.nurseName || '' },
      { header: '科室', accessor: r => r.event.details?.department || '' }
    ];
  }

  /**
   * 获取摘要列定义
   */
  private getSummaryColumns(): CsvColumn<any>[] {
    return [
      { header: '输血ID', accessor: r => r.chain.transfusionId },
      { header: '患者ID', accessor: r => r.chain.patientId },
      { header: '完整性评分', accessor: r => `${r.completenessScore}%` },
      { header: '风险等级', accessor: r => this.getRiskLevelName(r.riskLevel) },
      { header: '总节点数', accessor: r => r.chain.nodes.length.toString() },
      { header: '缺失节点数', accessor: r => r.missingNodes.length.toString() },
      { header: '异常记录数', accessor: r => r.anomalyRecords.length.toString() },
      { header: '开始时间', accessor: r => this.formatDate(r.chain.startTime) },
      { header: '结束时间', accessor: r => r.chain.endTime ? this.formatDate(r.chain.endTime) : '' }
    ];
  }

  /**
   * 获取验证链节点列定义
   */
  private getChainNodesColumns(): CsvColumn<any>[] {
    return [
      { header: '节点ID', accessor: n => n.nodeId },
      { header: '节点名称', accessor: n => n.nodeName },
      { header: '节点类型', accessor: n => n.nodeType },
      { header: '是否必需', accessor: n => n.required },
      { header: '数据源', accessor: n => n.dataSource },
      { header: '是否有事件', accessor: n => n.hasEvent }
    ];
  }

  /**
   * 获取事件列定义
   */
  private getEventColumns(): CsvColumn<any>[] {
    return [
      { header: '患者ID', accessor: e => e.patientId },
      { header: '事件时间', accessor: e => this.formatDate(e.eventTime) },
      { header: '事件类型', accessor: e => e.eventType },
      { header: '数据来源', accessor: e => e.sourceSystem },
      { header: '输血ID', accessor: e => e.details?.transfusionId || '' },
      { header: '血型', accessor: e => e.details?.bloodType || '' },
      { header: '血液编号', accessor: e => e.details?.bloodUnitNo || '' },
      { header: '输血量', accessor: e => e.details?.amount || '' },
      { header: '护士', accessor: e => e.details?.nurseName || '' },
      { header: '科室', accessor: e => e.details?.department || '' }
    ];
  }

  /**
   * 格式化行（处理 CSV 特殊字符）
   */
  private formatRow(values: string[]): string {
    return values.map(v => this.escapeCsvValue(v)).join(this.options.delimiter) + '\n';
  }

  /**
   * 转义 CSV 值
   */
  private escapeCsvValue(value: string | undefined | null): string {
    if (value === undefined || value === null) {
      return '';
    }

    const str = String(value);

    // 如果包含分隔符、引号或换行符，需要用引号包裹
    if (str.includes(this.options.delimiter) ||
      str.includes('"') ||
      str.includes('\n') ||
      str.includes('\r')) {
      // 双引号转义为两个双引号
      return `"${str.replace(/"/g, '""')}"`;
    }

    return str;
  }

  /**
   * 格式化日期
   */
  private formatDate(date: Date): string {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
      return '';
    }

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');

    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  }

  /**
   * 获取异常类型中文名称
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
   * 获取风险等级中文名称
   */
  private getRiskLevelName(level: RiskLevel): string {
    const names: Record<RiskLevel, string> = {
      'LOW': '低风险',
      'MEDIUM': '中风险',
      'HIGH': '高风险',
      'CRITICAL': '严重风险'
    };
    return names[level] || level;
  }

  /**
   * 构建摘要行
   */
  private buildSummaryRow(result: ChainVerificationResult): any {
    return {
      chain: result.chain,
      completenessScore: result.completenessScore,
      riskLevel: result.riskLevel,
      missingNodes: result.missingNodes,
      anomalyRecords: result.anomalyRecords
    };
  }

  /**
   * 解析输出路径
   */
  private resolveOutputPath(fileName: string): string {
    if (path.isAbsolute(fileName)) {
      return fileName;
    }
    return path.join(this.options.outputDir, fileName);
  }

  /**
   * 确保目录存在
   */
  private ensureDir(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  /**
   * 写入文件
   */
  private writeFile(filePath: string, content: string): void {
    // 如果包含中文，添加 BOM 以确保 Excel 正确识别
    const finalContent = this.options.includeBom && this.containsChinese(content)
      ? '\uFEFF' + content
      : content;
    fs.writeFileSync(filePath, finalContent, { encoding: this.options.encoding });
  }

  /**
   * 检查是否包含中文
   */
  private containsChinese(str: string): boolean {
    return /[\u4e00-\u9fa5]/.test(str);
  }
}

export default CsvExporter;
