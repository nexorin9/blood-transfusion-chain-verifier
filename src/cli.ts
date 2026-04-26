/**
 * 输血闭环五签验证链回放系统 - CLI 主入口
 * 使用 commander 实现命令行接口
 */

import { Command } from 'commander';
import * as path from 'path';
import * as fs from 'fs';
import chalk from 'chalk';
import { UnifiedLoader } from './loaders/unifiedLoader';
import { ChainEngine } from './engine/chainEngine';
import { ResultBuilder } from './engine/resultBuilder';
import { HtmlReporter } from './reporters/htmlReporter';
import { CsvExporter } from './reporters/csvExporter';
import { VerificationConfig } from './config/verificationConfig';
import { ChainVerificationResult, RiskLevel } from './types';

// 版本信息
const VERSION = '1.0.0';

/**
 * CLI 主入口类
 */
export class BloodTransfusionCLI {
  private program: Command;
  private verbose: boolean = false;

  constructor() {
    this.program = new Command();
    this.configureProgram();
  }

  /**
   * 配置 commander 程序
   */
  private configureProgram(): void {
    this.program
      .name('blood-transfusion-verifier')
      .version(VERSION)
      .description('输血闭环五签验证链回放系统 - 从 HIS、护理、输血科记录还原验证轨迹，检测缺失节点并生成报告')
      .option('-i, --input <paths...>', '输入数据文件路径（支持 CSV/JSON/Excel，可多个）')
      .option('-o, --output <directory>', '输出目录路径', './output')
      .option('-f, --format <format>', '输出格式: html, csv, all', 'all')
      .option('-c, --config <file>', '自定义五签配置文件路径')
      .option('-v, --verbose', '详细输出模式')
      .option('--patient <id>', '指定患者ID（可选）')
      .option('--transfusion <id>', '指定输血ID（可选）')
      .parse(process.argv);

    // 获取选项
    const options = this.program.opts();
    this.verbose = options.verbose;
  }

  /**
   * 执行验证
   */
  async run(): Promise<void> {
    const options = this.program.opts();

    // 打印欢迎信息
    this.printWelcome();

    // 检查输入文件
    if (!options.input || options.input.length === 0) {
      this.printError('请提供输入数据文件路径，使用 -i 或 --input 参数');
      this.printHelp();
      process.exit(1);
    }

    try {
      // 1. 加载配置
      this.printStep('加载五签验证配置...');
      const config = this.loadConfig(options.config);

      // 2. 加载数据
      this.printStep('加载数据文件...');
      const loader = new UnifiedLoader();
      const events = await this.loadData(loader, options.input);
      this.printSuccess(`成功加载 ${events.length} 条输血记录`);

      // 3. 执行验证
      this.printStep('执行链式验证...');
      const engine = new ChainEngine(config);
      const results = engine.verify(events);
      this.printSuccess(`验证完成，共 ${results.length} 条验证链`);

      // 4. 输出结果
      await this.outputResults(results, options);

      // 5. 打印摘要
      this.printSummary(results);

    } catch (error) {
      this.printError(`执行失败: ${error instanceof Error ? error.message : String(error)}`);
      if (this.verbose) {
        console.error(error);
      }
      process.exit(1);
    }
  }

  /**
   * 加载配置文件
   */
  private loadConfig(configPath?: string): VerificationConfig {
    const config = new VerificationConfig();
    if (configPath) {
      if (!fs.existsSync(configPath)) {
        this.printError(`配置文件不存在: ${configPath}`);
        process.exit(1);
      }
      config.loadFromFile(configPath);
    }
    return config;
  }

  /**
   * 加载数据文件
   */
  private async loadData(loader: UnifiedLoader, filePaths: string[]): Promise<any[]> {
    const allEvents: any[] = [];

    for (const filePath of filePaths) {
      if (!fs.existsSync(filePath)) {
        this.printWarning(`文件不存在，跳过: ${filePath}`);
        continue;
      }

      const result = await loader.load(filePath);

      if (result.errors.length > 0) {
        this.printWarning(`加载 ${filePath} 时出现错误:`);
        result.errors.forEach(err => this.printWarning(`  - ${err}`));
      }

      if (this.verbose) {
        console.log(chalk.gray(`  - ${filePath}: ${result.events.length} 条记录 (${result.format})`));
      }

      allEvents.push(...result.events);
    }

    return allEvents;
  }

  /**
   * 输出结果
   */
  private async outputResults(results: ChainVerificationResult[], options: any): Promise<void> {
    const outputDir = options.output || './output';

    // 确保输出目录存在
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // 生成 HTML 报告
    if (options.format === 'html' || options.format === 'all') {
      this.printStep('生成 HTML 报告...');
      const htmlReporter = new HtmlReporter({
        title: '输血闭环五签验证报告'
      });
      const htmlPath = path.join(outputDir, 'verification_report.html');
      htmlReporter.saveReport(results, htmlPath);
      this.printSuccess(`HTML 报告已生成: ${htmlPath}`);
    }

    // 生成 CSV 导出
    if (options.format === 'csv' || options.format === 'all') {
      this.printStep('生成 CSV 导出...');
      const csvExporter = new CsvExporter({ outputDir });

      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        const prefix = results.length > 1 ? `transfusion_${result.chain.transfusionId}_` : '';

        csvExporter.exportMissingNodes(result, `${prefix}missing_nodes.csv`);
        csvExporter.exportSuspiciousRecords(result, `${prefix}suspicious_records.csv`);
        csvExporter.exportChainEvents(result, `${prefix}chain_events.csv`);
        csvExporter.exportFullResults(result, `${prefix}full_results.csv`);
      }

      this.printSuccess(`CSV 文件已导出至: ${outputDir}`);
    }
  }

  /**
   * 打印摘要
   */
  private printSummary(results: ChainVerificationResult[]): void {
    console.log('\n' + chalk.bold('='.repeat(50)));
    console.log(chalk.bold('验证结果摘要'));
    console.log(chalk.bold('='.repeat(50)));

    // 统计
    let totalMissing = 0;
    let totalAnomalies = 0;
    const riskCount: Record<RiskLevel, number> = {
      'LOW': 0,
      'MEDIUM': 0,
      'HIGH': 0,
      'CRITICAL': 0
    };

    for (const result of results) {
      totalMissing += result.missingNodes.length;
      totalAnomalies += result.anomalyRecords.length;
      riskCount[result.riskLevel]++;
    }

    const avgScore = results.length > 0
      ? Math.round(results.reduce((sum, r) => sum + r.completenessScore, 0) / results.length)
      : 0;

    // 打印统计
    console.log(`\n总验证链数: ${chalk.bold(results.length.toString())}`);
    console.log(`平均完整性评分: ${this.colorScore(avgScore)} (${avgScore}%)`);
    console.log(`缺失节点总数: ${chalk.bold(totalMissing.toString())}`);
    console.log(`异常记录数: ${chalk.bold(totalAnomalies.toString())}`);

    // 风险分布
    console.log('\n风险分布:');
    if (riskCount['CRITICAL'] > 0) {
      console.log(`  ${chalk.bgRed.white(' 严重 ')} ${riskCount['CRITICAL']} 条`);
    }
    if (riskCount['HIGH'] > 0) {
      console.log(`  ${chalk.red(' 高 ')} ${riskCount['HIGH']} 条`);
    }
    if (riskCount['MEDIUM'] > 0) {
      console.log(`  ${chalk.yellow(' 中 ')} ${riskCount['MEDIUM']} 条`);
    }
    if (riskCount['LOW'] > 0) {
      console.log(`  ${chalk.green(' 低 ')} ${riskCount['LOW']} 条`);
    }

    // 按患者/输血显示
    if (results.length <= 10) {
      console.log('\n详细结果:');
      for (const result of results) {
        const riskIcon = this.getRiskIcon(result.riskLevel);
        const scoreColor = this.getScoreColor(result.completenessScore);
        console.log(`  ${riskIcon} 患者 ${result.chain.patientId} / 输血 ${result.chain.transfusionId}`);
        console.log(`     评分: ${scoreColor(result.completenessScore.toString())}% | 缺失: ${chalk.bold(result.missingNodes.length.toString())} | 异常: ${chalk.bold(result.anomalyRecords.length.toString())}`);
      }
    }

    console.log();
  }

  /**
   * 打印欢迎信息
   */
  private printWelcome(): void {
    console.log(chalk.bold.blue('\n输血闭环五签验证链回放系统'));
    console.log(chalk.gray('Blood Transfusion Chain Verifier v' + VERSION));
    console.log();
  }

  /**
   * 打印步骤信息
   */
  private printStep(message: string): void {
    console.log(chalk.cyan('► ') + message);
  }

  /**
   * 打印成功信息
   */
  private printSuccess(message: string): void {
    console.log(chalk.green('✓ ') + message);
  }

  /**
   * 打印警告信息
   */
  private printWarning(message: string): void {
    console.log(chalk.yellow('⚠ ') + message);
  }

  /**
   * 打印错误信息
   */
  private printError(message: string): void {
    console.error(chalk.red('✗ ') + message);
  }

  /**
   * 打印帮助信息
   */
  private printHelp(): void {
    this.program.outputHelp();
  }

  /**
   * 根据评分获取颜色
   */
  private getScoreColor(score: number): (text: string) => string {
    if (score >= 80) return chalk.green;
    if (score >= 60) return chalk.yellow;
    return chalk.red;
  }

  /**
   * 颜色评分
   */
  private colorScore(score: number): string {
    const colorFn = this.getScoreColor(score);
    return colorFn(score.toString());
  }

  /**
   * 获取风险图标
   */
  private getRiskIcon(level: RiskLevel): string {
    switch (level) {
      case 'CRITICAL': return chalk.bgRed.white(' CRITICAL ');
      case 'HIGH': return chalk.red(' HIGH ');
      case 'MEDIUM': return chalk.yellow(' MEDIUM ');
      case 'LOW': return chalk.green(' LOW ');
    }
  }
}

// 主程序入口
async function main() {
  const cli = new BloodTransfusionCLI();
  await cli.run();
}

// 执行主程序
main().catch(error => {
  console.error(chalk.red('Fatal error:'), error);
  process.exit(1);
});