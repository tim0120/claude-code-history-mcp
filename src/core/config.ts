import { Config } from '../types/index.js';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

export class ConfigManager {
  private static instance: ConfigManager;
  private config: Config | null = null;
  private configPath: string;

  private constructor() {
    this.configPath = path.join(os.homedir(), '.claude-code-mcp', 'config.json');
  }

  static getInstance(): ConfigManager {
    if (!ConfigManager.instance) {
      ConfigManager.instance = new ConfigManager();
    }
    return ConfigManager.instance;
  }

  async load(): Promise<Config> {
    if (this.config) return this.config;

    try {
      const configData = await fs.readFile(this.configPath, 'utf-8');
      this.config = JSON.parse(configData);
      return this.config!;
    } catch (error) {
      // Return default config if file doesn't exist
      return this.getDefaultConfig();
    }
  }

  async save(config: Config): Promise<void> {
    const configDir = path.dirname(this.configPath);
    await fs.mkdir(configDir, { recursive: true });
    await fs.writeFile(this.configPath, JSON.stringify(config, null, 2));
    this.config = config;
  }

  getDefaultConfig(): Config {
    return {
      claudeCodePath: path.join(os.homedir(), '.claude', 'projects'),
      embedding: {
        provider: 'local',
        localModel: 'all-MiniLM-L6-v2'
      },
      summarization: {
        provider: 'openai',
        apiKey: '',
        model: 'gpt-4o-mini',
        maxTokens: 500
      },
      indexing: {
        autoIndex: false,
        watchForChanges: true,
        batchSize: 10
      },
      search: {
        maxResults: 10,
        semanticWeight: 0.7,
        includeContext: true
      }
    };
  }

  async ensureConfigured(): Promise<boolean> {
    const config = await this.load();

    // Check if API key is configured
    if (config.summarization.apiKey === '') {
      return false;
    }

    return true;
  }

  expandPath(inputPath: string): string {
    if (inputPath.startsWith('~/')) {
      return path.join(os.homedir(), inputPath.slice(2));
    }
    return inputPath;
  }
}