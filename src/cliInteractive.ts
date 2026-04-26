/**
 * 输血闭环五签验证链回放系统 - CLI 交互模式
 * 使用 inquirer 实现交互式命令行界面
 */

import inquirer from 'inquirer';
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

const VERSION = '1.0.0';

export class InteractiveCLI {
  private config: VerificationConfig;
  private events: any[] = [];
  private results: ChainVerificationResult[] = [];
  private dataFiles: string[] = [];

  constructor() {
    this.config = new VerificationConfig();
  }

  /**
   * 显示主菜单
   */
  async showMenu(): Promise<void> {
    console.log(chalk.bold.blue('\n输血闭环五签验证链回放系统'));
    console.log(chalk.gray('Interactive Mode v' + VERSION));
    console.log();

    const choices = [
      {
        name: '📁 选择数据文件',
        value: 'selectData',
        description: '从本地文件系统选择 HIS/护理/输血科数据文件'
      },
      {
        name: '🔍 执行验证',
        value: 'runVerification',
        description: '对已加载的数据执行五签链式验证'
      },
      {
        name: '📊 查看结果',
        value: 'showResults',
        description: '查看验证结果摘要和详细信息'
      },
      {
        name: '📤 导出报告',
        value: 'exportReport',
        description: '将验证结果导出为 HTML/CSV 格式'
      },
      {
        name: '⚙️ 配置管理',
        value: 'configManagement',
        description: '查看或修改五签验证配置'
      },
      {
        name: '🚪 退出',
        value: 'exit',
        description: '退出交互模式'
      }
    ];

    const { action } = await inquirer.prompt({
      type: 'list',
      name: 'action',
      message: '请选择操作:',
      choices: choices
    });

    switch (action) {
      case 'selectData':
        await this.promptForDataSource();
        break;
      case 'runVerification':
        await this.promptForVerification();
        break;
      case 'showResults':
        await this.showResults();
        break;
      case 'exportReport':
        await this.promptForExport();
        break;
      case 'configManagement':
        await this.showConfigManagement();
        break;
      case 'exit':
        console.log(chalk.green('\n感谢使用！再见。\n'));
        process.exit(0);
    }

    // 循环显示主菜单
    await this.showMenu();
  }

  /**
   * 选择数据源
   */
  async promptForDataSource(): Promise<void> {
    console.log(chalk.cyan('\n► 选择数据源'));
    console.log(chalk.gray('支持 CSV、JSON、Excel 格式的文件\n'));

    const dataSourceOptions = [
      {
        name: '📄 HIS 计费数据 (CSV/JSON/Excel)',
        value: 'his',
        description: '医院信息系统输血计费记录'
      },
      {
        name: '📋 护理记录数据 (CSV/JSON/Excel)',
        value: 'nursing',
        description: '护理系统输血相关记录（输血前核对、巡视、输血后记录）'
      },
      {
        name: '🩸 输血科记录数据 (CSV/JSON/Excel)',
        value: 'bloodbank',
        description: '输血科配血、发放、回收记录'
      },
      {
        name: '📦 加载所有数据文件',
        value: 'all',
        description: '自动加载目录下所有支持的数据文件'
      }
    ];

    const { dataSource } = await inquirer.prompt({
      type: 'list',
      name: 'dataSource',
      message: '请选择数据源类型:',
      choices: dataSourceOptions
    });

    if (dataSource === 'all') {
      await this.loadAllDataFiles();
    } else {
      await this.promptForFilePath(dataSource);
    }

    // 询问是否继续添加更多数据
    const { addMore } = await inquirer.prompt({
      type: 'confirm',
      name: 'addMore',
      message: '是否继续添加更多数据文件?',
      default: true
    });

    if (addMore) {
      await this.promptForDataSource();
    }
  }

  /**
   * 加载所有数据文件
   */
  private async loadAllDataFiles(): Promise<void> {
    const { directory } = await inquirer.prompt({
      type: 'input',
      name: 'directory',
      message: '请输入数据目录路径:',
      default: './data',
      validate: (input) => {
        if (!fs.existsSync(input)) {
          return '目录不存在，请重新输入';
        }
        return true;
      }
    });

    try {
      const files = fs.readdirSync(directory);
      const supportedFiles = files.filter(file =>
        /\.(csv|json|xlsx?)$/i.test(file)
      );

      if (supportedFiles.length === 0) {
        console.log(chalk.yellow('⚠ 目录下没有找到支持的数据文件'));
        return;
      }

      const loader = new UnifiedLoader();
      const allEvents: any[] = [];

      for (const file of supportedFiles) {
        const filePath = path.join(directory, file);
        const result = await loader.load(filePath);
        allEvents.push(...result.events);
        console.log(chalk.green(`✓ 已加载: ${file} (${result.events.length} 条记录)`));
      }

      this.events = allEvents;
      this.dataFiles = supportedFiles;
      console.log(chalk.green(`\n✓ 共加载 ${allEvents.length} 条记录 from ${supportedFiles.length} 个文件`));
    } catch (error) {
      console.log(chalk.red(`✗ 加载失败: ${error instanceof Error ? error.message : String(error)}`));
    }
  }

  /**
   * 提示输入文件路径
   */
  private async promptForFilePath(dataSource: string): Promise<void> {
    const sourceLabels: Record<string, string> = {
      'his': 'HIS 计费数据',
      'nursing': '护理记录',
      'bloodbank': '输血科记录'
    };

    const { filePath } = await inquirer.prompt({
      type: 'input',
      name: 'filePath',
      message: `请输入${sourceLabels[dataSource]}文件路径:`,
      validate: (input) => {
        if (!fs.existsSync(input)) {
          return '文件不存在，请重新输入';
        }
        const ext = path.extname(input).toLowerCase();
        if (!['.csv', '.json', '.xlsx', '.xls'].includes(ext)) {
          return '不支持的文件格式，请使用 CSV、JSON 或 Excel 文件';
        }
        return true;
      }
    });

    try {
      const loader = new UnifiedLoader();
      const result = await loader.load(filePath);

      this.events.push(...result.events);
      this.dataFiles.push(filePath);

      console.log(chalk.green(`\n✓ 成功加载 ${result.events.length} 条记录`));
      console.log(chalk.gray(`  格式: ${result.format}`));
      if (result.errors.length > 0) {
        console.log(chalk.yellow(`  警告: ${result.errors.length} 条记录加载失败`));
      }
    } catch (error) {
      console.log(chalk.red(`\n✗ 加载失败: ${error instanceof Error ? error.message : String(error)}`));
    }
  }

  /**
   * 执行验证
   */
  async promptForVerification(): Promise<void> {
    if (this.events.length === 0) {
      console.log(chalk.yellow('\n⚠ 请先加载数据文件'));
      await inquirer.prompt({
        type: 'input',
        name: 'continue',
        message: '按 Enter 键返回主菜单...'
      });
      return;
    }

    console.log(chalk.cyan('\n► 执行验证'));
    console.log(chalk.gray('根据五签节点配置进行链式验证\n'));

    // 显示已加载数据摘要
    console.log(chalk.bold('已加载数据摘要:'));
    console.log(`  总记录数: ${chalk.bold(this.events.length.toString())}`);
    console.log(`  数据文件: ${this.dataFiles.length} 个`);

    // 获取唯一患者和输血ID
    const patientIds = [...new Set(this.events.map(e => e.patientId))];
    const transfusionIds = [...new Set(this.events.map(e => e.details?.transfusionId).filter(Boolean))];
    console.log(`  患者数: ${chalk.bold(patientIds.length.toString())}`);
    console.log(`  输血记录: ${chalk.bold(transfusionIds.length.toString())}`);
    console.log();

    const { verificationScope } = await inquirer.prompt({
      type: 'list',
      name: 'verificationScope',
      message: '选择验证范围:',
      choices: [
        { name: '验证所有输血记录', value: 'all' },
        { name: '按患者ID筛选', value: 'patient' },
        { name: '按输血ID筛选', value: 'transfusion' },
        { name: '返回主菜单', value: 'back' }
      ]
    });

    if (verificationScope === 'back') {
      return;
    }

    let filterPatientId: string | undefined;
    let filterTransfusionId: string | undefined;

    if (verificationScope === 'patient') {
      const { patientId } = await inquirer.prompt({
        type: 'list',
        name: 'patientId',
        message: '选择患者:',
        choices: patientIds.map(id => ({ name: id, value: id }))
      });
      filterPatientId = patientId;
    }

    if (verificationScope === 'transfusion') {
      const { transfusionId } = await inquirer.prompt({
        type: 'list',
        name: 'transfusionId',
        message: '选择输血记录:',
        choices: transfusionIds.map(id => ({ name: id as string, value: id as string }))
      });
      filterTransfusionId = transfusionId;
    }

    // 执行验证
    console.log(chalk.cyan('\n► 执行链式验证...\n'));

    try {
      const engine = new ChainEngine(this.config);

      // 过滤事件
      let filteredEvents = this.events;
      if (filterPatientId) {
        filteredEvents = filteredEvents.filter(e => e.patientId === filterPatientId);
      }
      if (filterTransfusionId) {
        filteredEvents = filteredEvents.filter(e => e.details?.transfusionId === filterTransfusionId);
      }

      this.results = engine.verify(filteredEvents);

      // 显示验证结果摘要
      this.displayResultsSummary();

      await inquirer.prompt({
        type: 'input',
        name: 'continue',
        message: '按 Enter 键返回主菜单...'
      });
    } catch (error) {
      console.log(chalk.red(`\n✗ 验证失败: ${error instanceof Error ? error.message : String(error)}`));
      await inquirer.prompt({
        type: 'input',
        name: 'continue',
        message: '按 Enter 键返回主菜单...'
      });
    }
  }

  /**
   * 显示验证结果
   */
  async showResults(): Promise<void> {
    if (this.results.length === 0) {
      console.log(chalk.yellow('\n⚠ 暂无验证结果，请先执行验证'));
      await inquirer.prompt({
        type: 'input',
        name: 'continue',
        message: '按 Enter 键返回主菜单...'
      });
      return;
    }

    console.log(chalk.cyan('\n► 验证结果'));

    const { viewMode } = await inquirer.prompt({
      type: 'list',
      name: 'viewMode',
      message: '选择查看方式:',
      choices: [
        { name: '📊 结果摘要', value: 'summary' },
        { name: '📋 详细列表', value: 'list' },
        { name: '🔍 查看单条记录', value: 'detail' },
        { name: '返回主菜单', value: 'back' }
      ]
    });

    switch (viewMode) {
      case 'summary':
        this.displayResultsSummary();
        break;
      case 'list':
        this.displayResultsList();
        break;
      case 'detail':
        await this.displaySingleResult();
        break;
      case 'back':
        return;
    }

    await inquirer.prompt({
      type: 'input',
      name: 'continue',
      message: '按 Enter 键返回主菜单...'
    });
  }

  /**
   * 显示结果摘要
   */
  private displayResultsSummary(): void {
    let totalMissing = 0;
    let totalAnomalies = 0;
    const riskCount: Record<RiskLevel, number> = {
      'LOW': 0,
      'MEDIUM': 0,
      'HIGH': 0,
      'CRITICAL': 0
    };

    for (const result of this.results) {
      totalMissing += result.missingNodes.length;
      totalAnomalies += result.anomalyRecords.length;
      riskCount[result.riskLevel]++;
    }

    const avgScore = this.results.length > 0
      ? Math.round(this.results.reduce((sum, r) => sum + r.completenessScore, 0) / this.results.length)
      : 0;

    console.log(chalk.bold('\n' + '='.repeat(50)));
    console.log(chalk.bold('验证结果摘要'));
    console.log(chalk.bold('='.repeat(50)));

    console.log(`\n总验证链数: ${chalk.bold(this.results.length.toString())}`);
    console.log(`平均完整性评分: ${this.colorScore(avgScore)} (${avgScore}%)`);
    console.log(`缺失节点总数: ${chalk.bold(totalMissing.toString())}`);
    console.log(`异常记录数: ${chalk.bold(totalAnomalies.toString())}`);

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

    console.log('\n' + '='.repeat(50));
  }

  /**
   * 显示结果列表
   */
  private displayResultsList(): void {
    console.log(chalk.bold('\n详细结果列表:'));
    console.log('-'.repeat(80));

    for (let i = 0; i < this.results.length; i++) {
      const result = this.results[i];
      const riskIcon = this.getRiskIcon(result.riskLevel);
      const scoreColor = this.getScoreColor(result.completenessScore);

      console.log(`\n[${i + 1}] ${riskIcon} 患者: ${chalk.bold(result.chain.patientId)}`);
      console.log(`    输血ID: ${result.chain.transfusionId}`);
      console.log(`    完整性: ${scoreColor(result.completenessScore.toString() + '%')}`);
      console.log(`    缺失节点: ${chalk.bold(result.missingNodes.length.toString())}`);
      console.log(`    异常记录: ${chalk.bold(result.anomalyRecords.length.toString())}`);

      if (result.missingNodes.length > 0) {
        const missingNames = result.missingNodes.map(n => n.nodeName).join(', ');
        console.log(chalk.yellow(`    缺失: ${missingNames}`));
      }
    }

    console.log('\n' + '-'.repeat(80));
  }

  /**
   * 显示单条记录详情
   */
  private async displaySingleResult(): Promise<void> {
    const choices = this.results.map((result, index) => ({
      name: `患者 ${result.chain.patientId} / 输血 ${result.chain.transfusionId} (${this.getRiskIcon(result.riskLevel)} ${result.completenessScore}%)`,
      value: index.toString()
    }));

    const { index } = await inquirer.prompt({
      type: 'list',
      name: 'index',
      message: '选择要查看的记录:',
      choices: choices
    });

    const result = this.results[parseInt(index)];

    console.log(chalk.bold('\n' + '='.repeat(50)));
    console.log(chalk.bold('验证详情'));
    console.log(chalk.bold('='.repeat(50)));

    console.log(`\n患者ID: ${chalk.bold(result.chain.patientId)}`);
    console.log(`输血ID: ${chalk.bold(result.chain.transfusionId)}`);
    console.log(`完整性评分: ${this.colorScore(result.completenessScore)} (${result.completenessScore}%)`);
    console.log(`风险等级: ${this.getRiskIcon(result.riskLevel)}`);

    console.log(chalk.bold('\n验证链节点:'));
    for (const node of result.chain.nodes) {
      const event = result.chain.events.find(e => e.eventType === node.nodeType);
      const status = event ? chalk.green('✓') : chalk.red('✗');
      const time = event ? new Date(event.eventTime).toLocaleString('zh-CN') : '-';
      console.log(`  ${status} ${node.nodeName} (${node.nodeType}) - ${time}`);
    }

    if (result.missingNodes.length > 0) {
      console.log(chalk.bold('\n缺失节点:'));
      for (const missing of result.missingNodes) {
        const severityColor = missing.severity === 'ERROR' ? chalk.red : chalk.yellow;
        console.log(`  ${severityColor(missing.severity)} ${missing.nodeName}`);
        console.log(chalk.gray(`    原因: ${missing.reason}`));
      }
    }

    if (result.anomalyRecords.length > 0) {
      console.log(chalk.bold('\n异常记录:'));
      for (const anomaly of result.anomalyRecords) {
        console.log(`  ${chalk.yellow(anomaly.anomalyType)}: ${anomaly.description}`);
      }
    }

    if (result.recommendations.length > 0) {
      console.log(chalk.bold('\n整改建议:'));
      for (const rec of result.recommendations) {
        console.log(`  • ${rec}`);
      }
    }

    console.log('\n' + '='.repeat(50));
  }

  /**
   * 提示导出报告
   */
  async promptForExport(): Promise<void> {
    if (this.results.length === 0) {
      console.log(chalk.yellow('\n⚠ 暂无验证结果，请先执行验证'));
      await inquirer.prompt({
        type: 'input',
        name: 'continue',
        message: '按 Enter 键返回主菜单...'
      });
      return;
    }

    console.log(chalk.cyan('\n► 导出报告'));

    const { exportFormat } = await inquirer.prompt({
      type: 'list',
      name: 'exportFormat',
      message: '选择导出格式:',
      choices: [
        { name: '📄 HTML 报告', value: 'html' },
        { name: '📊 CSV 清单', value: 'csv' },
        { name: '📦 同时导出 HTML 和 CSV', value: 'all' },
        { name: '返回主菜单', value: 'back' }
      ]
    });

    if (exportFormat === 'back') {
      return;
    }

    const { outputDir } = await inquirer.prompt({
      type: 'input',
      name: 'outputDir',
      message: '输入输出目录:',
      default: './output'
    });

    // 确保输出目录存在
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    try {
      if (exportFormat === 'html' || exportFormat === 'all') {
        const htmlReporter = new HtmlReporter({ title: '输血闭环五签验证报告' });
        const htmlPath = path.join(outputDir, 'verification_report.html');
        htmlReporter.saveReport(this.results, htmlPath);
        console.log(chalk.green(`✓ HTML 报告已生成: ${htmlPath}`));
      }

      if (exportFormat === 'csv' || exportFormat === 'all') {
        const csvExporter = new CsvExporter({ outputDir });
        for (let i = 0; i < this.results.length; i++) {
          const result = this.results[i];
          const prefix = this.results.length > 1 ? `transfusion_${result.chain.transfusionId}_` : '';
          csvExporter.exportMissingNodes(result, `${prefix}missing_nodes.csv`);
          csvExporter.exportFullResults(result, `${prefix}full_results.csv`);
        }
        console.log(chalk.green(`✓ CSV 文件已导出至: ${outputDir}`));
      }

      console.log(chalk.green('\n✓ 导出完成!'));
    } catch (error) {
      console.log(chalk.red(`\n✗ 导出失败: ${error instanceof Error ? error.message : String(error)}`));
    }

    await inquirer.prompt({
      type: 'input',
      name: 'continue',
      message: '按 Enter 键返回主菜单...'
    });
  }

  /**
   * 配置管理
   */
  async showConfigManagement(): Promise<void> {
    console.log(chalk.cyan('\n► 配置管理'));

    const { configAction } = await inquirer.prompt({
      type: 'list',
      name: 'configAction',
      message: '选择配置操作:',
      choices: [
        { name: '🔍 查看当前配置', value: 'view' },
        { name: '📁 加载自定义配置', value: 'load' },
        { name: '返回主菜单', value: 'back' }
      ]
    });

    if (configAction === 'back') {
      return;
    }

    if (configAction === 'view') {
      console.log(chalk.bold('\n当前五签节点配置:'));
      console.log('-'.repeat(50));
      const nodes = this.config.getAllNodes();
      for (const node of nodes) {
        const required = node.required ? chalk.red('必需') : chalk.gray('可选');
        console.log(`\n[${node.nodeId}] ${chalk.bold(node.nodeName)} ${required}`);
        console.log(`  类型: ${node.nodeType}`);
        console.log(`  数据源: ${node.dataSource}`);
        if (node.timeConstraint?.maxIntervalMinutes) {
          console.log(`  最大时间间隔: ${node.timeConstraint.maxIntervalMinutes} 分钟`);
        }
        if (node.description) {
          console.log(`  描述: ${node.description}`);
        }
      }
      console.log('\n' + '-'.repeat(50));
    }

    if (configAction === 'load') {
      const { configPath } = await inquirer.prompt({
        type: 'input',
        name: 'configPath',
        message: '输入配置文件路径:',
        validate: (input) => {
          if (!fs.existsSync(input)) {
            return '文件不存在，请重新输入';
          }
          return true;
        }
      });

      try {
        this.config.loadFromFile(configPath);
        console.log(chalk.green('\n✓ 配置文件加载成功'));
      } catch (error) {
        console.log(chalk.red(`\n✗ 加载失败: ${error instanceof Error ? error.message : String(error)}`));
      }
    }

    await inquirer.prompt({
      type: 'input',
      name: 'continue',
      message: '按 Enter 键返回主菜单...'
    });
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

/**
 * 启动交互模式
 */
export async function startInteractiveMode(): Promise<void> {
  const cli = new InteractiveCLI();
  await cli.showMenu();
}

// 导出为模块入口
export default InteractiveCLI;