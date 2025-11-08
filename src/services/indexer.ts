import fs from 'fs/promises';
import path from 'path';
import { DatabaseManager } from '../core/database.js';
import crypto from 'crypto';

export class Indexer {
  private db: DatabaseManager;

  constructor(db: DatabaseManager) {
    this.db = db;
  }

  async indexProject(projectPath: string) {
    console.log(`Indexing project: ${projectPath}`);
    const files = await this.findJsonlFiles(projectPath);

    for (const file of files) {
      try {
        await this.indexFile(file);
      } catch (error) {
        console.error(`Failed to index ${file}:`, error);
      }
    }

    console.log(`Indexed ${files.length} conversations`);
  }

  private async findJsonlFiles(dir: string): Promise<string[]> {
    const files: string[] = [];

    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
          files.push(...await this.findJsonlFiles(fullPath));
        } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
          files.push(fullPath);
        }
      }
    } catch (error) {
      console.warn(`Could not read directory ${dir}:`, error);
    }

    return files;
  }

  private async indexFile(filePath: string) {
    const content = await fs.readFile(filePath, 'utf-8');
    const lines = content.trim().split('\n').filter(line => line.trim());

    // Generate conversation ID from file path
    const id = crypto.createHash('sha256').update(filePath).digest('hex').substring(0, 16);

    // Extract project name from path
    const projectName = this.extractProjectName(filePath);

    // Parse messages
    const messages: any[] = [];
    let startedAt = new Date().toISOString();
    let firstUserMessage: string | null = null;

    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);

        // Claude Code format: look for user and assistant messages
        if (parsed.type === 'user' || parsed.type === 'assistant') {
          if (parsed.message) {
            // Extract content from the message object
            const content = this.extractText(parsed.message.content);

            if (content) {
              messages.push({
                type: parsed.type,
                content: content,
                timestamp: parsed.timestamp || startedAt
              });

              // Capture first user message for summary
              if (parsed.type === 'user' && !firstUserMessage) {
                firstUserMessage = content;
              }

              // Update start time
              if (parsed.timestamp && (!startedAt || parsed.timestamp < startedAt)) {
                startedAt = parsed.timestamp;
              }
            }
          }
        }
      } catch (error) {
        // Skip invalid JSON lines
      }
    }

    if (messages.length === 0) {
      console.warn(`No messages found in ${filePath}`);
      return;
    }

    // Generate a simple summary
    const summary = firstUserMessage ?
      this.truncateText(firstUserMessage, 200) :
      'No summary available';

    // Save to database
    this.db.saveConversation(id, filePath, projectName, messages, summary, startedAt);

    // Save individual messages for full-text search
    let sequence = 0;
    for (const message of messages) {
      const role = message.type || 'unknown';
      const content = message.content;

      if (content) {
        this.db.saveMessage(id, sequence++, role, content, message.timestamp);
      }
    }
  }

  private extractProjectName(filePath: string): string {
    // Try to extract from Claude Code path structure
    const parts = filePath.split(path.sep);
    const projectsIndex = parts.indexOf('projects');

    if (projectsIndex !== -1 && projectsIndex < parts.length - 2) {
      const encoded = parts[projectsIndex + 1];

      // Claude Code uses dash-separated paths: absolute paths become dash-prefixed
      // Simply replace dashes with slashes to decode
      const decoded = encoded.replace(/^-/, '/').replace(/-/g, '/');

      // Return just the last part as the project name for readability
      const pathParts = decoded.split('/');
      return pathParts[pathParts.length - 1] || decoded;
    }

    // Fallback to parent directory name
    return path.basename(path.dirname(filePath));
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

  private truncateText(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
  }
}