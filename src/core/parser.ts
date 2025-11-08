import fs from 'fs/promises';
import path from 'path';
import { ClaudeConversation, ClaudeMessage, InteractionUnit } from '../types/index.js';
import crypto from 'crypto';

export class ConversationParser {
  /**
   * Parse a JSONL file from Claude Code into a structured conversation
   */
  async parseJsonlFile(filePath: string): Promise<ClaudeConversation> {
    const content = await fs.readFile(filePath, 'utf-8');
    const lines = content.trim().split('\n').filter(line => line.trim());

    const messages: ClaudeMessage[] = [];
    let metadata: Record<string, any> = {};

    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);

        // Handle different types of JSONL entries
        if (parsed.type === 'message' || parsed.role) {
          messages.push(this.normalizeMessage(parsed));
        } else if (parsed.type === 'metadata' || parsed.project) {
          metadata = { ...metadata, ...parsed };
        }
      } catch (error) {
        console.warn(`Failed to parse line in ${filePath}:`, error);
      }
    }

    // Extract project path from file path or metadata
    const projectPath = this.extractProjectPath(filePath);

    // Generate conversation ID
    const id = this.generateConversationId(filePath);

    // Determine timestamps
    const startedAt = messages[0]?.timestamp || new Date().toISOString();
    const endedAt = messages[messages.length - 1]?.timestamp || undefined;

    return {
      id,
      projectPath,
      messages,
      startedAt,
      endedAt,
      metadata
    };
  }

  /**
   * Extract interaction units from a conversation
   * An interaction unit = user prompt + claude response + tool outputs
   */
  extractInteractionUnits(conversation: ClaudeConversation): InteractionUnit[] {
    const units: InteractionUnit[] = [];
    let currentUnit: Partial<InteractionUnit> | null = null;
    let sequenceNumber = 0;

    for (let i = 0; i < conversation.messages.length; i++) {
      const message = conversation.messages[i];

      if (message.type === 'human') {
        // Save previous unit if exists
        if (currentUnit && currentUnit.userPrompt) {
          units.push(this.finalizeUnit(currentUnit, conversation.id, sequenceNumber++));
        }

        // Start new unit
        currentUnit = {
          userPrompt: this.extractTextContent(message.content),
          timestamp: message.timestamp || conversation.startedAt,
          toolOutputs: [],
          errorMessages: [],
          codeChanges: []
        };
      } else if (message.type === 'assistant' && currentUnit) {
        currentUnit.claudeResponse = this.extractTextContent(message.content);

        // Extract tool uses from assistant message
        if (typeof message.content === 'object' && Array.isArray(message.content)) {
          for (const item of message.content) {
            if (item.type === 'tool_use') {
              currentUnit.toolOutputs = currentUnit.toolOutputs || [];
              currentUnit.toolOutputs.push({
                name: item.name,
                parameters: item.input || item.parameters
              });
            }
          }
        }

        // Look for error patterns in the response
        const errors = this.extractErrorMessages(currentUnit.claudeResponse || '');
        if (errors.length > 0) {
          currentUnit.errorMessages = errors;
        }

        // Look for code changes
        const codeChanges = this.extractCodeChanges(currentUnit.claudeResponse || '');
        if (codeChanges.length > 0) {
          currentUnit.codeChanges = codeChanges;
        }
      }
    }

    // Don't forget the last unit
    if (currentUnit && currentUnit.userPrompt) {
      units.push(this.finalizeUnit(currentUnit, conversation.id, sequenceNumber));
    }

    return units;
  }

  /**
   * Extract errors from text (looking for stack traces, error messages, etc.)
   */
  private extractErrorMessages(text: string): string[] {
    const errors: string[] = [];
    const errorPatterns = [
      /Error:.*$/gm,
      /ERROR:.*$/gm,
      /Exception:.*$/gm,
      /Failed.*$/gm,
      /TypeError:.*$/gm,
      /ReferenceError:.*$/gm,
      /SyntaxError:.*$/gm,
      /at\s+.*\(.*:\d+:\d+\)/g,  // Stack trace lines
      /Traceback \(most recent call last\):.*/gs,  // Python tracebacks
    ];

    for (const pattern of errorPatterns) {
      const matches = text.match(pattern);
      if (matches) {
        errors.push(...matches);
      }
    }

    // Deduplicate
    return [...new Set(errors)];
  }

  /**
   * Extract code changes from text (diffs, edits, etc.)
   */
  private extractCodeChanges(text: string): string[] {
    const changes: string[] = [];

    // Look for diff blocks
    const diffPattern = /```diff\n([\s\S]*?)```/g;
    let match;
    while ((match = diffPattern.exec(text)) !== null) {
      changes.push(match[1]);
    }

    // Look for edit descriptions
    const editPattern = /(?:Edit|Changed|Modified|Updated|Fixed|Added|Removed).*?(?:in|to|from)\s+[`']?([^\s`']+)[`']?/gi;
    while ((match = editPattern.exec(text)) !== null) {
      changes.push(match[0]);
    }

    return changes;
  }

  /**
   * Normalize different message formats
   */
  private normalizeMessage(parsed: any): ClaudeMessage {
    // Handle different Claude Code message formats
    if (parsed.type === 'message') {
      return {
        type: parsed.role || 'assistant',
        content: parsed.content,
        timestamp: parsed.timestamp || parsed.created_at
      };
    }

    // Handle chat format
    if (parsed.role) {
      return {
        type: parsed.role === 'user' ? 'human' : parsed.role,
        content: parsed.content,
        timestamp: parsed.timestamp
      };
    }

    // Default format
    return {
      type: parsed.type || 'assistant',
      content: parsed.content || parsed.text || '',
      timestamp: parsed.timestamp
    };
  }

  /**
   * Extract text content from various content formats
   */
  private extractTextContent(content: any): string {
    if (typeof content === 'string') {
      return content;
    }

    if (Array.isArray(content)) {
      return content
        .map(item => {
          if (typeof item === 'string') return item;
          if (item.type === 'text') return item.text || item.content || '';
          if (item.type === 'tool_result') return `Tool result: ${JSON.stringify(item.content)}`;
          return '';
        })
        .filter(text => text)
        .join('\n');
    }

    if (typeof content === 'object' && content.text) {
      return content.text;
    }

    return JSON.stringify(content);
  }

  /**
   * Extract project name from file path
   */
  private extractProjectPath(filePath: string): string {
    // Expected format: ~/.claude/projects/[encoded-project-path]/[timestamp].jsonl
    const parts = filePath.split(path.sep);
    const projectsIndex = parts.indexOf('projects');

    if (projectsIndex !== -1 && projectsIndex < parts.length - 2) {
      const encodedPath = parts[projectsIndex + 1];
      // Decode the path (Claude Code encodes project paths)
      return this.decodeProjectPath(encodedPath);
    }

    return path.dirname(filePath);
  }

  /**
   * Decode Claude Code's encoded project paths
   */
  private decodeProjectPath(encoded: string): string {
    // Claude Code uses base64 or URL encoding for paths
    try {
      // Try base64 first
      return Buffer.from(encoded, 'base64').toString('utf-8');
    } catch {
      // Fall back to URL decoding
      try {
        return decodeURIComponent(encoded);
      } catch {
        // Return as-is if can't decode
        return encoded;
      }
    }
  }

  /**
   * Generate a stable ID for a conversation
   */
  private generateConversationId(filePath: string): string {
    return crypto.createHash('sha256').update(filePath).digest('hex').substring(0, 16);
  }

  /**
   * Finalize an interaction unit
   */
  private finalizeUnit(unit: Partial<InteractionUnit>, conversationId: string, sequenceNumber: number): InteractionUnit {
    const id = crypto.createHash('sha256')
      .update(`${conversationId}-${sequenceNumber}`)
      .digest('hex')
      .substring(0, 16);

    return {
      id,
      conversationId,
      sequenceNumber,
      userPrompt: unit.userPrompt || '',
      claudeResponse: unit.claudeResponse || '',
      toolOutputs: unit.toolOutputs || [],
      errorMessages: unit.errorMessages || [],
      codeChanges: unit.codeChanges || [],
      timestamp: unit.timestamp || new Date().toISOString()
    };
  }
}