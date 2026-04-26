# 输血闭环五签验证链回放系统

## 项目简介

输血闭环五签验证链回放系统 — 将输血「三查八对」五签验证节点建模为链式回放，从 HIS 计费、护理、输血科三方记录还原验证轨迹，检测缺失节点并生成溯源说明。

## 核心模块

- **多格式数据加载器**：支持 CSV/JSON/Excel 格式，从 HIS、护理记录、输血科三方加载输血相关数据
- **五签规则配置**：灵活配置五签节点（医嘱下达、血型核对、输血前核对、输血中巡视、输血后记录），支持自定义时效规则
- **链式验证引擎**：根据患者 ID 和时间范围构建筑证链，检测节点存在性、时序正确性、完整性
- **LLM 说明草稿（mock）**：为缺失节点生成自然语言解释和整改建议（模板 + 变量替换，不调用真实 API）
- **HTML 可视化报告**：生成包含验证链时间线、缺失节点标记、完整性评分仪表盘的可视化报告
- **CLI 交互工具**：支持命令行和交互式菜单两种模式，支持彩色输出

## 技术栈

- **运行时**：Node.js / TypeScript
- **CLI 框架**：commander
- **数据处理**：xlsx（Excel）、json2csv
- **终端美化**：chalk
- **语法解析**：jison（用于配置 DSL）
- **测试**：Jest

## 目录结构

```
blood-transfusion-chain-verifier/
├── src/
│   ├── loaders/          # 数据加载器（HIS、护理、输血科）
│   ├── config/           # 五签验证配置
│   ├── engine/           # 链式验证引擎
│   ├── reporters/        # 报告生成器（HTML、CSV）
│   ├── cli.ts           # CLI 主入口
│   └── cliInteractive.ts # 交互式 CLI
├── data/                 # 示例数据
├── templates/            # 报告模板
├── README.md
└── .gitignore
```

## 安装

```bash
# 安装依赖
npm install

# 构建项目
npm run build

# 运行 CLI
npx ts-node src/cli.ts --help
```

## 使用方法

### 命令行模式

```bash
# 查看帮助
npx ts-node src/cli.ts --help

# 验证输血记录
npx ts-node src/cli.ts --input data/ --output ./output

# 指定配置文件
npx ts-node src/cli.ts --input data/ --config data/sample_config.json

# 详细输出模式
npx ts-node src/cli.ts --input data/ --verbose
```

### 交互式模式

```bash
npx ts-node src/cliInteractive.ts
```

## 输出说明

- **HTML 报告**：`output/verification_report.html` — 可视化验证链时间线
- **CSV 清单**：`output/missing_nodes.csv` — 缺失节点明细
- **完整结果**：`output/full_results.csv` — 全部验证结果

## 五签节点说明

| 节点 | 名称 | 描述 |
|------|------|------|
| 1 | 医嘱下达 | HIS 系统中的输血医嘱记录 |
| 2 | 血型核对 | 输血科配血时的血型复核 |
| 3 | 输血前核对 | 护理执行前的三查八对 |
| 4 | 输血中巡视 | 输血过程中的定期巡视 |
| 5 | 输血后记录 | 输血完成后的记录与观察 |

## 配置说明

五签验证配置（`sample_config.json`）示例：

```json
{
  "nodes": [
    { "id": "order", "name": "医嘱下达", "required": true },
    { "id": "blood_type_check", "name": "血型核对", "required": true },
    { "id": "pre_transfusion", "name": "输血前核对", "required": true },
    { "id": "during_transfusion", "name": "输血中巡视", "required": true },
    { "id": "post_transfusion", "name": "输血后记录", "required": true }
  ],
  "timeRules": {
    "maxIntervalBetweenNodes": 3600
  }
}
```

## 命令行参数

| 参数 | 简写 | 说明 | 示例 |
|------|------|------|------|
| `--input` | `-i` | 输入数据文件或目录路径 | `--input data/` |
| `--output` | `-o` | 输出报告目录（默认 `./output`） | `--output ./reports` |
| `--format` | `-f` | 输入文件格式（csv/json/excel），auto 为自动检测 | `--format csv` |
| `--config` | `-c` | 自定义五签配置文件路径 | `--config data/config.json` |
| `--verbose` | `-v` | 详细输出模式 | `--verbose` |
| `--help` | `-h` | 显示帮助信息 | `--help` |

### 使用示例与输出

```bash
# 基本用法：验证 data/ 目录下的所有数据文件
npx ts-node src/cli.ts --input data/ --output ./output

# 指定输入格式并启用详细输出
npx ts-node src/cli.ts --input data/ --format csv --verbose

# 使用自定义配置进行验证
npx ts-node src/cli.ts --input data/ --config data/sample_config.json --verbose

# 交互式模式
npx ts-node src/cliInteractive.ts
```

**正常案例输出示例：**
```
✅ 加载 HIS 数据: 3 条记录
✅ 加载护理记录: 3 条记录
✅ 加载输血科记录: 3 条记录
🔗 构建验证链: 患者 P001
📊 完整性评分: 100%
✅ 验证通过 - 无缺失节点
```

**异常案例输出示例：**
```
⚠️  检测到缺失节点:
   - [节点2] 血型核对: 缺失
   - [节点4] 输血中巡视: 缺失
📊 完整性评分: 60%
⚠️  风险等级: 中风险
📋 整改建议: 请补充血型核对记录和输血中巡视记录
```

## 常见问题

**Q: 输入数据支持哪些格式？**
A: 支持 CSV、JSON、Excel（.xlsx/.xls）三种格式，系统会自动根据文件扩展名和内容检测格式。

**Q: 如何处理跨多个患者的批量验证？**
A: 系统会根据患者 ID 自动分组，分别验证每个患者的输血闭环。输出报告包含汇总统计。

**Q: 五签节点可以配置为可选吗？**
A: 可以。在配置文件中将节点的 `required` 设为 `false` 即可将其标记为可选节点。

**Q: 时效规则如何配置？**
A: 在配置文件的 `timeRules.maxIntervalBetweenNodes` 中设置节点间最大时间间隔（秒）。

**Q: HTML 报告支持打印吗？**
A: 是的，HTML 报告已内置打印样式，可以通过浏览器打印为 PDF。

## 示例数据

示例数据位于 `data/` 目录：
- `his_blood_transfusion.csv` — HIS 计费记录（正常）
- `his_blood_transfusion_partial.csv` — HIS 计费记录（部分缺失）
- `nursing_records.csv` — 护理核对记录
- `nursing_records_partial.csv` — 护理核对记录（部分缺失）
- `blood_bank_records.csv` — 输血科配血记录
- `blood_bank_records_partial.csv` — 输血科配血记录（部分缺失）
- `sample_config.json` — 五签验证配置示例

## License

MIT

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
