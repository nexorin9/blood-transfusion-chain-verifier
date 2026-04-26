# Blood Transfusion Chain Verifier - Five-Signature Verification Trace Playback System

## Project Overview

The Blood Transfusion Chain Verifier models the five-signature ("三查八对") verification nodes of blood transfusion as a chain-based playback system. It reconstructs verification traces from HIS billing, nursing, and blood bank records across three parties, detects missing nodes, and generates traceability reports.

## Core Modules

- **Multi-format Data Loader**: Supports CSV/JSON/Excel formats, loading blood transfusion data from HIS, nursing records, and blood bank
- **Five-Signature Rule Configuration**: Flexible configuration of five-signature nodes (order placement, blood type verification, pre-transfusion check, intra-transfusion inspection, post-transfusion record), with customizable time rules
- **Chain Verification Engine**: Constructs verification chains by patient ID and time range, checking node existence, temporal correctness, and completeness
- **LLM Explanation Draft (mock)**: Generates natural language explanations and correction suggestions for missing nodes (template + variable substitution, no real API calls)
- **HTML Visualization Report**: Generates visual reports with verification chain timeline, missing node markers, and completeness score dashboard
- **CLI Interactive Tool**: Supports both command-line and interactive menu modes with colored output

## Tech Stack

- **Runtime**: Node.js / TypeScript
- **CLI Framework**: commander
- **Data Processing**: xlsx (Excel), json2csv
- **Terminal Beautification**: chalk
- **Syntax Parsing**: jison (for configuration DSL)
- **Testing**: Jest

## Directory Structure

```
blood-transfusion-chain-verifier/
├── src/
│   ├── loaders/          # Data loaders (HIS, nursing, blood bank)
│   ├── config/           # Five-signature verification configuration
│   ├── engine/           # Chain verification engine
│   ├── reporters/        # Report generators (HTML, CSV)
│   ├── cli.ts           # CLI main entry
│   └── cliInteractive.ts # Interactive CLI
├── data/                 # Sample data
├── templates/            # Report templates
├── README.md
└── .gitignore
```

## Installation

```bash
# Install dependencies
npm install

# Build project
npm run build

# Run CLI
npx ts-node src/cli.ts --help
```

## Usage

### Command Line Mode

```bash
# View help
npx ts-node src/cli.ts --help

# Verify blood transfusion records
npx ts-node src/cli.ts --input data/ --output ./output

# Specify config file
npx ts-node src/cli.ts --input data/ --config data/sample_config.json

# Verbose output mode
npx ts-node src/cli.ts --input data/ --verbose
```

### Interactive Mode

```bash
npx ts-node src/cliInteractive.ts
```

## Output Description

- **HTML Report**: `output/verification_report.html` — Visualized verification chain timeline
- **CSV List**: `output/missing_nodes.csv` — Missing node details
- **Full Results**: `output/full_results.csv` — Complete verification results

## Five-Signature Node Description

| Node | Name | Description |
|------|------|-------------|
| 1 | Order Placement | Blood transfusion order record in HIS system |
| 2 | Blood Type Verification | Blood type recheck during blood bank crossmatching |
| 3 | Pre-transfusion Check | Three-check-eight-verify before nursing execution |
| 4 | Intra-transfusion Inspection | Regular inspection during transfusion |
| 5 | Post-transfusion Record | Record and observation after transfusion completion |

## Configuration Description

Five-signature verification configuration (`sample_config.json`) example:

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

## Command Line Arguments

| Argument | Short | Description | Example |
|------|------|------|------|
| `--input` | `-i` | Input data file or directory path | `--input data/` |
| `--output` | `-o` | Output report directory (default `./output`) | `--output ./reports` |
| `--format` | `-f` | Input file format (csv/json/excel), auto for auto-detection | `--format csv` |
| `--config` | `-c` | Custom five-signature config file path | `--config data/config.json` |
| `--verbose` | `-v` | Verbose output mode | `--verbose` |
| `--help` | `-h` | Show help information | `--help` |

### Usage Examples and Output

```bash
# Basic usage: verify all data files in data/ directory
npx ts-node src/cli.ts --input data/ --output ./output

# Specify input format and enable verbose output
npx ts-node src/cli.ts --input data/ --format csv --verbose

# Verify using custom configuration
npx ts-node src/cli.ts --input data/ --config data/sample_config.json --verbose

# Interactive mode
npx ts-node src/cliInteractive.ts
```

**Normal case output example:**
```
✅ 加载 HIS 数据: 3 条记录
✅ 加载护理记录: 3 条记录
✅ 加载输血科记录: 3 条记录
🔗 构建验证链: 患者 P001
📊 完整性评分: 100%
✅ 验证通过 - 无缺失节点
```

**Abnormal case output example:**
```
⚠️  检测到缺失节点:
   - [节点2] 血型核对: 缺失
   - [节点4] 输血中巡视: 缺失
📊 完整性评分: 60%
⚠️  风险等级: 中风险
📋 整改建议: 请补充血型核对记录和输血中巡视记录
```

## FAQ

**Q: What data formats are supported?**
A: Supports CSV, JSON, and Excel (.xlsx/.xls) formats. The system automatically detects format based on file extension and content.

**Q: How to handle batch verification across multiple patients?**
A: The system automatically groups by patient ID and verifies each patient's blood transfusion chain separately. The output report includes aggregated statistics.

**Q: Can five-signature nodes be configured as optional?**
A: Yes. Set the node's `required` to `false` in the configuration file to mark it as optional.

**Q: How to configure time rules?**
A: Set the maximum time interval between nodes (in seconds) in `timeRules.maxIntervalBetweenNodes` in the configuration file.

**Q: Does the HTML report support printing?**
A: Yes, the HTML report has built-in print styles and can be printed to PDF via browser.

## Sample Data

Sample data is located in the `data/` directory:
- `his_blood_transfusion.csv` — HIS billing records (normal)
- `his_blood_transfusion_partial.csv` — HIS billing records (partially missing)
- `nursing_records.csv` — Nursing check records
- `nursing_records_partial.csv` — Nursing check records (partially missing)
- `blood_bank_records.csv` — Blood bank crossmatch records
- `blood_bank_records_partial.csv` — Blood bank crossmatch records (partially missing)
- `sample_config.json` — Five-signature verification configuration example

## License

MIT

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
