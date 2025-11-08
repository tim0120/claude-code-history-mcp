import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { EnhancedDatabaseManager } from '../core/enhanced-database.js';
import { AISummarizer } from './ai-summarizer.js';
import { EnhancedConversation, KeyInteraction, CodeChange, CommandExecution } from '../types/enhanced.js';

export class EnhancedIndexer {
  private db: EnhancedDatabaseManager;
  private summarizer: AISummarizer | null;
  private useAI: boolean;

  constructor(db: EnhancedDatabaseManager, apiKey?: string) {
    this.db = db;
    this.useAI = !!apiKey;
    this.summarizer = apiKey ? new AISummarizer(apiKey) : null;
  }

  async indexProject(projectPath: string, options: any = {}) {
    console.log(`🔍 Indexing project: ${projectPath}`);
    const files = await this.findJsonlFiles(projectPath);
    console.log(`📁 Found ${files.length} conversation files`);
    if (files.length > 0) {
      console.log(`📄 First few files:`, files.slice(0, 3));
    }

    const conversations: EnhancedConversation[] = [];
    let successCount = 0;
    let errorCount = 0;

    // Process files in batches for AI summarization
    const batchSize = options.batchSize || 10;
    for (let i = 0; i < files.length; i += batchSize) {
      const batch = files.slice(i, i + batchSize);
      console.log(`⚙️  Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(files.length / batchSize)}`);

      const batchPromises = batch.map(async file => {
        try {
          const conversation = await this.indexFile(file);
          if (conversation) {
            conversations.push(conversation);
            successCount++;
          }
        } catch (error) {
          console.error(`❌ Failed to index ${file}:`, error);
          errorCount++;
        }
      });

      await Promise.all(batchPromises);

      // Rate limiting for AI API
      if (this.useAI && i + batchSize < files.length) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    console.log(`✅ Indexed ${successCount} conversations successfully`);
    if (errorCount > 0) {
      console.log(`⚠️  Failed to index ${errorCount} conversations`);
    }

    // Estimate costs if using AI
    if (this.useAI && this.summarizer) {
      const totalMessages = conversations.reduce((sum, c) => sum + c.messageCount, 0);
      const estimatedCost = this.summarizer.estimateCost(totalMessages);
      console.log(`💰 Estimated AI summarization cost: $${estimatedCost.toFixed(4)}`);
    }

    return conversations;
  }

  async indexFile(filePath: string): Promise<EnhancedConversation | null> {
    const content = await fs.readFile(filePath, 'utf-8');
    const lines = content.trim().split('\n').filter(line => line.trim());

    const id = crypto.createHash('sha256').update(filePath).digest('hex').substring(0, 16);
    const projectName = this.extractProjectName(filePath);

    // Parse messages
    const messages: any[] = [];
    const errorMessages: any[] = [];
    const codeChanges: CodeChange[] = [];
    const commands: CommandExecution[] = [];
    let startedAt = new Date().toISOString();
    let endedAt: string | undefined;

    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);

        // Claude Code format
        if (parsed.type === 'user' || parsed.type === 'assistant') {
          if (parsed.message) {
            const content = this.extractText(parsed.message.content);

            if (content) {
              messages.push({
                type: parsed.type,
                content: content,
                timestamp: parsed.timestamp || startedAt
              });

              // Update timestamps
              if (parsed.timestamp) {
                if (!startedAt || parsed.timestamp < startedAt) {
                  startedAt = parsed.timestamp;
                }
                if (!endedAt || parsed.timestamp > endedAt) {
                  endedAt = parsed.timestamp;
                }
              }

              // Extract errors
              const errors = this.extractErrors(content);
              errorMessages.push(...errors);

              // Extract code changes
              if (parsed.type === 'assistant') {
                const changes = this.extractCodeChanges(content, parsed.timestamp);
                codeChanges.push(...changes);
              }

              // Extract commands
              const cmds = this.extractCommands(content, parsed.timestamp);
              commands.push(...cmds);
            }
          }
        }
      } catch (error) {
        // Skip invalid JSON lines
      }
    }

    if (messages.length === 0) {
      console.warn(`⚠️  No messages found in ${filePath}`);
      return null;
    }

    // Generate summary and extract metadata
    let summary = 'No summary available';
    let tags: string[] = [];
    let languages: string[] = [];
    let tools: string[] = [];
    let successIndicator = false;
    let keyInteractions: KeyInteraction[] = [];

    if (this.useAI && this.summarizer) {
      // Use AI for summarization
      const result = await this.summarizer.summarizeConversation(messages);
      summary = result.summary;
      tags = result.tags;
      languages = result.languages;
      tools = result.tools;
      successIndicator = result.wasResolved;

      // Extract key interactions
      keyInteractions = await this.summarizer.extractKeyInteractions(messages);
    } else {
      // Fallback to basic extraction
      summary = this.extractBasicSummary(messages);
      tags = this.extractTags(messages);
      languages = this.detectLanguages(codeChanges);
      tools = this.detectTools(commands);
      successIndicator = this.detectSuccess(messages);
      keyInteractions = this.extractBasicKeyInteractions(messages);
    }

    const conversation: EnhancedConversation = {
      id,
      projectName,
      filePath,
      startedAt,
      endedAt,
      summary,
      tags,
      languages,
      tools,
      errorCount: errorMessages.length,
      successIndicator,
      keyInteractions,
      errorMessages: errorMessages,
      codeChanges,
      commands,
      messageCount: messages.length,
      tokenCount: this.estimateTokenCount(messages),
      indexedAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      aiModel: this.useAI ? 'gpt-4o-mini' : undefined
    };

    // Save to database
    this.db.saveEnhancedConversation(conversation);

    return conversation;
  }

  private extractErrors(content: string): any[] {
    const errors: any[] = [];
    const errorPatterns = [
      /(?:Error|ERROR):\s*(.+?)(?:\n|$)/g,
      /(?:TypeError|SyntaxError|ReferenceError|RangeError):\s*(.+?)(?:\n|$)/g,
      /Traceback \(most recent call last\):[\s\S]+?(?=\n\n|$)/g,
      /at\s+.+?\(.*?:\d+:\d+\)/g
    ];

    for (const pattern of errorPatterns) {
      let match;
      while ((match = pattern.exec(content)) !== null) {
        errors.push({
          text: match[0],
          type: this.detectErrorType(match[0]),
          timestamp: new Date().toISOString()
        });
      }
    }

    return errors;
  }

  private detectErrorType(errorText: string): string {
    if (errorText.includes('TypeError')) return 'TypeError';
    if (errorText.includes('SyntaxError')) return 'SyntaxError';
    if (errorText.includes('ReferenceError')) return 'ReferenceError';
    if (errorText.includes('RangeError')) return 'RangeError';
    if (errorText.includes('Traceback')) return 'PythonError';
    if (errorText.includes('ENOENT')) return 'FileNotFound';
    if (errorText.includes('EACCES')) return 'PermissionError';
    return 'GenericError';
  }

  private extractCodeChanges(content: string, _timestamp: string): CodeChange[] {
    const changes: CodeChange[] = [];

    // Look for diff blocks
    const diffPattern = /```diff\n([\s\S]*?)```/g;
    let match;
    while ((match = diffPattern.exec(content)) !== null) {
      const diff = match[1];
      const language = this.detectLanguageFromDiff(diff);

      changes.push({
        file: 'unknown',
        operation: 'edit',
        language,
        before: this.extractBeforeFromDiff(diff),
        after: this.extractAfterFromDiff(diff),
        linesChanged: (diff.match(/^[+-]/gm) || []).length
      });
    }

    // Look for code blocks
    const codePattern = /```(\w+)?\n([\s\S]*?)```/g;
    while ((match = codePattern.exec(content)) !== null) {
      if (!match[0].includes('diff')) {
        const language = match[1] || 'unknown';
        changes.push({
          file: 'unknown',
          operation: 'create',
          language,
          after: match[2].substring(0, 500),
          linesChanged: (match[2].match(/\n/g) || []).length
        });
      }
    }

    return changes;
  }

  private extractCommands(content: string, timestamp: string): CommandExecution[] {
    const commands: CommandExecution[] = [];

    // Look for command patterns
    const cmdPatterns = [
      /\$\s+(.+?)(?:\n|$)/g,
      />\s+(.+?)(?:\n|$)/g,
      /```(?:bash|sh|shell)\n([\s\S]*?)```/g
    ];

    for (const pattern of cmdPatterns) {
      let match;
      while ((match = pattern.exec(content)) !== null) {
        const command = match[1] || match[0];
        commands.push({
          command: command.substring(0, 200),
          outputSnippet: '',
          hadError: false,
          timestamp
        });
      }
    }

    return commands;
  }

  private extractBasicSummary(messages: any[]): string {
    // Find first user message
    const firstUser = messages.find(m => m.type === 'user');
    if (firstUser) {
      return this.truncateText(firstUser.content, 200);
    }
    return 'No summary available';
  }

  private extractTags(messages: any[]): string[] {
    const tags = new Set<string>();
    const content = messages.map(m => m.content).join(' ').toLowerCase();

    // Common programming topics
    const tagPatterns = [
      { pattern: /docker/g, tag: 'docker' },
      { pattern: /kubernetes|k8s/g, tag: 'kubernetes' },
      { pattern: /react/g, tag: 'react' },
      { pattern: /typescript|ts/g, tag: 'typescript' },
      { pattern: /javascript|js/g, tag: 'javascript' },
      { pattern: /python|py/g, tag: 'python' },
      { pattern: /database|sql|postgres|mysql/g, tag: 'database' },
      { pattern: /api|rest|graphql/g, tag: 'api' },
      { pattern: /error|bug|fix/g, tag: 'debugging' },
      { pattern: /test|testing|jest|pytest/g, tag: 'testing' },
      { pattern: /git|github|gitlab/g, tag: 'git' },
      { pattern: /npm|yarn|pnpm/g, tag: 'package-manager' },
      { pattern: /aws|azure|gcp/g, tag: 'cloud' }
    ];

    for (const { pattern, tag } of tagPatterns) {
      if (pattern.test(content)) {
        tags.add(tag);
      }
    }

    return Array.from(tags);
  }

  private detectLanguages(codeChanges: CodeChange[]): string[] {
    const languages = new Set<string>();
    for (const change of codeChanges) {
      if (change.language && change.language !== 'unknown') {
        languages.add(change.language);
      }
    }
    return Array.from(languages);
  }

  private detectTools(commands: CommandExecution[]): string[] {
    const tools = new Set<string>();
    for (const cmd of commands) {
      const cmdLower = cmd.command.toLowerCase();

      if (cmdLower.includes('git')) tools.add('git');
      if (cmdLower.includes('docker')) tools.add('docker');
      if (cmdLower.includes('npm')) tools.add('npm');
      if (cmdLower.includes('yarn')) tools.add('yarn');
      if (cmdLower.includes('python')) tools.add('python');
      if (cmdLower.includes('node')) tools.add('node');
      if (cmdLower.includes('curl')) tools.add('curl');
      if (cmdLower.includes('wget')) tools.add('wget');
    }
    return Array.from(tools);
  }

  private detectSuccess(messages: any[]): boolean {
    const lastMessages = messages.slice(-5);
    const lastContent = lastMessages.map(m => m.content).join(' ').toLowerCase();

    const successPatterns = [
      /works now/,
      /fixed/,
      /thank you/,
      /perfect/,
      /that worked/,
      /successfully/,
      /resolved/
    ];

    return successPatterns.some(pattern => pattern.test(lastContent));
  }

  private extractBasicKeyInteractions(messages: any[]): KeyInteraction[] {
    const interactions: KeyInteraction[] = [];

    // Just take first and last few messages as key interactions
    const keyMessages = [
      ...messages.slice(0, 3),
      ...messages.slice(-3)
    ];

    for (let i = 0; i < keyMessages.length; i++) {
      const msg = keyMessages[i];
      interactions.push({
        id: crypto.createHash('md5').update(`${i}-${msg.content}`).digest('hex').substring(0, 16),
        sequenceNumber: i,
        type: i === 0 ? 'problem_statement' : 'debugging_step',
        userPrompt: msg.type === 'user' ? this.truncateText(msg.content, 500) : '',
        assistantResponse: msg.type === 'assistant' ? this.truncateText(msg.content, 500) : '',
        timestamp: msg.timestamp || new Date().toISOString(),
        relevanceScore: i === 0 ? 1.0 : 0.5
      });
    }

    return interactions;
  }

  private extractText(content: any): string {
    if (typeof content === 'string') {
      return content;
    }

    if (Array.isArray(content)) {
      return content
        .map(item => {
          if (typeof item === 'string') return item;
          if (item.text) return item.text;
          if (item.content) return this.extractText(item.content);
          return '';
        })
        .filter(text => text)
        .join('\n');
    }

    if (content && typeof content === 'object') {
      if (content.text) return content.text;
      if (content.content) return this.extractText(content.content);
    }

    return '';
  }

  private detectLanguageFromDiff(diff: string): string {
    // Simple heuristics
    if (diff.includes('.js') || diff.includes('.jsx')) return 'javascript';
    if (diff.includes('.ts') || diff.includes('.tsx')) return 'typescript';
    if (diff.includes('.py')) return 'python';
    if (diff.includes('.java')) return 'java';
    if (diff.includes('.cpp') || diff.includes('.cc')) return 'cpp';
    if (diff.includes('.go')) return 'go';
    if (diff.includes('.rs')) return 'rust';
    return 'unknown';
  }

  private extractBeforeFromDiff(diff: string): string {
    const lines = diff.split('\n').filter(l => l.startsWith('-'));
    return lines.map(l => l.substring(1)).join('\n').substring(0, 500);
  }

  private extractAfterFromDiff(diff: string): string {
    const lines = diff.split('\n').filter(l => l.startsWith('+'));
    return lines.map(l => l.substring(1)).join('\n').substring(0, 500);
  }

  private estimateTokenCount(messages: any[]): number {
    // Rough estimate: 1 token ≈ 4 characters
    const totalChars = messages.reduce((sum, m) => sum + m.content.length, 0);
    return Math.round(totalChars / 4);
  }

  private extractProjectName(filePath: string): string {
    const parts = filePath.split(path.sep);
    const projectsIndex = parts.indexOf('projects');

    if (projectsIndex !== -1 && projectsIndex < parts.length - 2) {
      const encoded = parts[projectsIndex + 1];
      const decoded = encoded.replace(/^-/, '/').replace(/-/g, '/');
      const pathParts = decoded.split('/');
      return pathParts[pathParts.length - 1] || decoded;
    }

    return path.basename(path.dirname(filePath));
  }

  private truncateText(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
  }

  private async findJsonlFiles(dir: string): Promise<string[]> {
    const files: string[] = [];
    console.log(`🔎 Scanning directory: ${dir}`);

    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      console.log(`  Found ${entries.length} entries in ${dir}`);

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
          console.log(`  📂 Recursing into: ${entry.name}`);
          files.push(...await this.findJsonlFiles(fullPath));
        } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
          console.log(`  ✅ Found JSONL file: ${entry.name}`);
          files.push(fullPath);
        }
      }
    } catch (error) {
      console.warn(`Could not read directory ${dir}:`, error);
    }

    console.log(`🔍 Total files found in ${dir}: ${files.length}`);
    return files;
  }
}