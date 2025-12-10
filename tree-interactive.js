if (process.platform === "win32") {
  // Включаем поддержку ANSI/VT последовательностей (для цветов и Unicode)
  const { execSync } = require('child_process');
  try {
    execSync('chcp 65001 >nul');
    execSync('reg add HKCU\\Console /v VirtualTerminalLevel /t REG_DWORD /d 1 /f >nul 2>&1'); // Включаем VT (один раз)
  } catch (e) {

  }
}

const fs = require('fs');
const path = require('path');
const readline = require('readline');


// Символы для дерева
const TREE_SYMBOLS = {
  BRANCH: '├── ',
  LAST_BRANCH: '└── ',
  VERTICAL: '│   ',
  EMPTY: '    '
};

/**
 * Основной класс приложения
 */
class TreeGenerator {
  constructor() {
    // Значения по умолчанию
    this.defaultConfig = {
      rootDir: null,
      excludes: ['bitrix', '.git', '.idea', 'node_modules', 'scss'],
      showFiles: false,
      maxDepth: Infinity,
      outputFile: 'tree_output.txt'
    };

    // Текущие настройки
    this.excludes = [...this.defaultConfig.excludes];
    this.showFiles = this.defaultConfig.showFiles;
    this.maxDepth = this.defaultConfig.maxDepth;
    this.outputFile = this.defaultConfig.outputFile;
    this.rootDir = this.defaultConfig.rootDir;

    this.configPath = path.join(process.cwd(), 'config.json');
    this.rl = null;

    // Загружаем конфиг при старте
    this.loadConfig();
  }

  /**
   * Загрузка конфигурации из config.json
   */
  loadConfig() {
    if (fs.existsSync(this.configPath)) {
      try {
        const data = fs.readFileSync(this.configPath, 'utf8');
        const config = JSON.parse(data);

        if (Array.isArray(config.excludes)) {
          this.excludes = config.excludes.map(s => s.trim()).filter(Boolean);
        }
        if (typeof config.showFiles === 'boolean') {
          this.showFiles = config.showFiles;
        }
        if (config.maxDepth !== undefined) {
          if (config.maxDepth === 'unlimited' || config.maxDepth === null || config.maxDepth === '') {
            this.maxDepth = Infinity;
          } else if (Number.isInteger(config.maxDepth) && config.maxDepth > 0) {
            this.maxDepth = config.maxDepth;
          }
        }
        if (config.outputFile !== undefined) {
          this.outputFile = config.outputFile || null;
        }
        if (config.rootDir && typeof config.rootDir === 'string' && config.rootDir.trim()) {
          const dir = config.rootDir.trim();
          this.rootDir = path.isAbsolute(dir) ? dir : path.resolve(dir);
        }

        console.log(`✅ Конфигурация загружена из config.json`);
      } catch (error) {
        console.log(`⚠️ Ошибка чтения config.json: ${error.message}`);
        console.log('Используются значения по умолчанию.');
      }
    } else {
      console.log('ℹ️ config.json не найден — используются значения по умолчанию.');
    }
  }

  /**
   * Сохранение текущей конфигурации
   */
  saveConfig() {
    const configToSave = {
      rootDir: this.rootDir || null,
      excludes: this.excludes,
      showFiles: this.showFiles,
      maxDepth: this.maxDepth === Infinity ? 'unlimited' : this.maxDepth,
      outputFile: this.outputFile || null
    };

    try {
      fs.writeFileSync(this.configPath, JSON.stringify(configToSave, null, 4), 'utf8');
      console.log(`✅ Настройки сохранены в config.json`);
    } catch (error) {
      console.log(`❌ Не удалось сохранить config.json: ${error.message}`);
    }
  }

  /**
   * Инициализация
   */
  async initialize() {
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    await this.askForDirectory();
  }

  async askForDirectory() {
    console.clear();
    console.log(`
████████╗██████╗ ███████╗███████╗
╚══██╔══╝██╔══██╗██╔════╝██╔════╝
   ██║ ██████╔╝█████╗ █████╗
   ██║ ██╔══██╗██╔══╝ ██╔══╝
   ██║ ██║ ██║███████╗███████╗
   ╚═╝ ╚═╝ ╚═╝╚══════╝╚══════╝
                                 
🌳 ИНТЕРАКТИВНЫЙ ГЕНЕРАТОР ДЕРЕВА КАТАЛОГОВ
   Поддержка config.json ✓
        `);

    // Если директория уже задана в конфиге — пропускаем вопрос
    if (this.rootDir) {
      console.log(`✅ Директория из конфига: ${this.rootDir}\n`);
      await this.showMainMenu();
      return;
    }

    while (!this.rootDir) {
      const answer = await this.question(
        `📂 Введите путь к директории (или Enter для текущей "${process.cwd()}"):\n> `
      );

      let targetDir = answer.trim() || process.cwd();

      if (!path.isAbsolute(targetDir)) {
        targetDir = path.join(process.cwd(), targetDir);
      }

      try {
        const stats = fs.statSync(targetDir);
        if (stats.isDirectory()) {
          this.rootDir = targetDir;
          console.log(`✅ Установлена директория: ${this.rootDir}\n`);
          await this.showMainMenu();
        } else {
          console.log(`❌ "${targetDir}" не является директорией.\n`);
        }
      } catch (error) {
        console.log(`❌ Директория не существует: "${targetDir}"\n`);
      }
    }
  }

  async showMainMenu() {
    console.clear();
    console.log('═'.repeat(60));
    console.log('🎯 ГЛАВНОЕ МЕНЮ');
    console.log('═'.repeat(60));

    this.showCurrentSettings();

    console.log('\n📋 КОМАНДЫ:');
    console.log(' 1. ⚙️ Настроить параметры');
    console.log(' 2. 👁️ Предпросмотр дерева');
    console.log(' 3. 🚀 Сгенерировать дерево');
    console.log(' 4. 📂 Сменить директорию');
    console.log(' 5. 📖 Справка');
    console.log(' 6. 🚪 Выйти');
    console.log('═'.repeat(60));

    const choice = await this.question('\nВыберите (1-6): ');
    switch (choice.trim()) {
      case '1': await this.settingsMenu(); break;
      case '2': await this.previewTree(); break;
      case '3': await this.generateTree(); break;
      case '4': this.rootDir = null; await this.askForDirectory(); break;
      case '5': await this.showHelp(); break;
      case '6':
        console.log('👋 До свидания!');
        this.rl.close();
        process.exit(0);
        break;
      default:
        console.log('❌ Неверный выбор.');
        await this.showMainMenu();
    }
  }

  async settingsMenu() {
    console.clear();
    console.log('⚙️ НАСТРОЙКИ');
    console.log('═'.repeat(60));
    this.showCurrentSettings();

    console.log('\n📋 ОПЦИИ:');
    console.log(' 1. 🚫 Исключаемые папки');
    console.log(' 2. 📄 Показ файлов');
    console.log(' 3. 📏 Глубина рекурсии');
    console.log(' 4. 💾 Файл сохранения');
    console.log(' 5. 💾 Сохранить настройки в config.json');
    console.log(' 6. ↩️ Назад');
    console.log('═'.repeat(60));

    const choice = await this.question('\nВыберите (1-6): ');
    switch (choice.trim()) {
      case '1': await this.configureExcludes(); break;
      case '2': await this.toggleFiles(); break;
      case '3': await this.configureDepth(); break;
      case '4': await this.configureOutput(); break;
      case '5': this.saveConfig(); await this.continueToSettings(); break;
      case '6': console.clear(); await this.showMainMenu(); break;
      default:
        console.log('❌ Неверный выбор.');
        await this.settingsMenu();
    }
  }

  // === Методы настроек ===
  async configureExcludes() {
    console.clear();
    console.log('🚫 ИСКЛЮЧЕНИЯ');
    console.log('Текущие:', this.excludes.join(', ') || 'нет');
    const answer = await this.question('\nВведите через запятую (или "clear"): > ');
    if (answer.trim().toLowerCase() === 'clear') {
      this.excludes = [];
    } else if (answer.trim()) {
      this.excludes = answer.split(',').map(s => s.trim()).filter(Boolean);
    }
    await this.continueToSettings();
  }

  async toggleFiles() {
    console.clear();
    console.log('📄 ПОКАЗ ФАЙЛОВ');
    console.log(`Текущее: ${this.showFiles ? 'ВКЛ' : 'ВЫКЛ'}`);
    const answer = await this.question('\nВключить? (y/n): ');
    if (['y', 'yes', 'да', '1'].includes(answer.trim().toLowerCase())) this.showFiles = true;
    else if (['n', 'no', 'нет', '0'].includes(answer.trim().toLowerCase())) this.showFiles = false;
    await this.continueToSettings();
  }

  async configureDepth() {
    console.clear();
    console.log('📏 ГЛУБИНА');
    console.log(`Текущая: ${this.maxDepth === Infinity ? 'без ограничений' : this.maxDepth}`);
    const answer = await this.question('\nНовое значение (число или "unlimited"): ');
    if (answer.trim().toLowerCase() === 'unlimited' || !answer.trim()) {
      this.maxDepth = Infinity;
    } else {
      const num = parseInt(answer.trim());
      if (!isNaN(num) && num > 0) this.maxDepth = num;
    }
    await this.continueToSettings();
  }

  async configureOutput() {
    console.clear();
    console.log('💾 ФАЙЛ СОХРАНЕНИЯ');
    console.log(`Текущий: ${this.outputFile || 'не установлен'}`);
    const answer = await this.question('\nИмя файла (или "none"): ');
    this.outputFile = (answer.trim().toLowerCase() === 'none' || !answer.trim()) ? null : answer.trim();
    await this.continueToSettings();
  }

  async continueToSettings() {
    await this.question('\nНажмите Enter...');
    await this.settingsMenu();
  }

  showCurrentSettings() {
    const source = fs.existsSync(this.configPath) ? 'config.json + изменения' : 'по умолчанию';
    console.log('\n📊 НАСТРОЙКИ (' + source + '):');
    console.log('├─ 📁 Директория:', this.rootDir || 'текущая');
    console.log('├─ 🚫 Исключения:', this.excludes.length ? this.excludes.join(', ') : 'нет');
    console.log('├─ 📄 Файлы:', this.showFiles ? 'ВКЛ' : 'ВЫКЛ');
    console.log('├─ 📏 Глубина:', this.maxDepth === Infinity ? 'без ограничений' : this.maxDepth);
    console.log('└─ 💾 Вывод:', this.outputFile || 'только консоль');
  }

  // === Генерация дерева ===
  buildTree(dir, depth = 0, prefix = '') {
    if (depth > this.maxDepth) return '';

    let result = '';
    const dirName = path.basename(dir);

    if (depth === 0) {
      result += `${dirName}\n`;
    }

    try {
      let items = fs.readdirSync(dir, { withFileTypes: true });

      // Фильтрация исключений (с поддержкой *)
      items = items.filter(item => !this.excludes.some(ex => {
        if (ex.includes('*')) {
          const regex = new RegExp('^' + ex.replace(/\*/g, '.*').replace(/\./g, '\\.') + '$');
          return regex.test(item.name);
        }
        return item.name === ex;
      }));

      if (!this.showFiles) {
        items = items.filter(item => item.isDirectory());
      }

      items.sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name);
      });

      items.forEach((item, i) => {
        const isLast = i === items.length - 1;
        const connector = isLast ? TREE_SYMBOLS.LAST_BRANCH : TREE_SYMBOLS.BRANCH;
        const nextPrefix = prefix + (isLast ? TREE_SYMBOLS.EMPTY : TREE_SYMBOLS.VERTICAL);
        const icon = item.isDirectory() ? '📁' : '📄';

        result += `${prefix}${connector}${icon} ${item.name}\n`;

        if (item.isDirectory()) {
          result += this.buildTree(path.join(dir, item.name), depth + 1, nextPrefix);
        }
      });
    } catch (err) {
      result += `${prefix}${TREE_SYMBOLS.LAST_BRANCH}🔒 [ошибка доступа]\n`;
    }

    return result;
  }

  async previewTree() {
    console.clear();
    if (!this.rootDir) { console.log('❌ Директория не выбрана'); await this.continueToMain(); return; }
    console.log('👁️ ПРЕДПРОСМОТР');
    console.log('═'.repeat(60));
    const tree = this.buildTree(this.rootDir);
    const lines = tree.split('\n').filter(Boolean);
    lines.slice(0, 40).forEach(l => console.log(l));
    if (lines.length > 40) console.log(`... и ещё ${lines.length - 40} строк`);
    console.log('═'.repeat(60));
    await this.continueToMain();
  }

  async generateTree() {
    console.clear();
    if (!this.rootDir) { console.log('❌ Директория не выбрана'); await this.continueToMain(); return; }
    console.log('🚀 ГЕНЕРАЦИЯ');
    console.log('═'.repeat(60));
    this.showCurrentSettings();
    console.log('\nГенерация...\n');
    const tree = this.buildTree(this.rootDir);
    const lines = tree.split('\n').filter(Boolean);

    if (this.outputFile) {
      fs.writeFileSync(this.outputFile, tree, 'utf8');
      console.log(`✅ Сохранено в ${this.outputFile}`);
    }

    console.log('═'.repeat(60));
    console.log(`📁 ${this.rootDir}`);
    console.log(`📏 Строк: ${lines.length}`);
    console.log('═'.repeat(60));
    lines.slice(0, 30).forEach(l => console.log(l));
    if (lines.length > 30) console.log(`... и ещё ${lines.length - 30} строк`);
    await this.continueToMain();
  }

  async showHelp() {
    console.clear();
    console.log('📖 СПРАВКА');
    console.log('═'.repeat(60));
    console.log(`Мощный генератор структуры каталогов с поддержкой config.json`);
    console.log(`Исключайте тяжёлые папки (bitrix, node_modules и т.д.)`);
    console.log(`Сохраняйте настройки для быстрого запуска`);
    console.log('═'.repeat(60));
    await this.continueToMain();
  }

  async continueToMain() {
    await this.question('\nНажмите Enter для возврата...');
    console.clear();
    await this.showMainMenu();
  }

  question(prompt) {
    return new Promise(resolve => this.rl.question(prompt, resolve));
  }

  async start() {
    await this.initialize();
  }
}

// Запуск
if (require.main === module) {
  const app = new TreeGenerator();
  app.start().catch(err => {
    console.error('❌ Ошибка:', err);
    process.exit(1);
  });
}

module.exports = { TreeGenerator };