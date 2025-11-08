// Core types for Claude Code History MCP

export interface Config {
  // Data sources
  claudeCodePath: string;

  // Embedding configuration
  embedding: {
    provider: 'local' | 'openai' | 'none';
    localModel?: string;
    openaiApiKey?: string;
    openaiModel?: string;
  };

  // Summarization configuration
  summarization: {
    provider: 'openai';
    apiKey: string;
    model: string;
    maxTokens: number;
  };

  // Indexing behavior
  indexing: {
    autoIndex: boolean;
    watchForChanges: boolean;
    batchSize: number;
  };

  // Search behavior
  search: {
    maxResults: number;
    semanticWeight: number;
    includeContext: boolean;
  };
}

export interface ClaudeMessage {
  type: 'human' | 'assistant' | 'system';
  content: string | any[];
  timestamp?: string;
}

export interface ToolUse {
  name: string;
  parameters?: any;
  result?: any;
}

export interface ClaudeConversation {
  id: string;
  projectPath: string;
  messages: ClaudeMessage[];
  startedAt: string;
  endedAt?: string;
  metadata?: Record<string, any>;
}

export interface InteractionUnit {
  id: string;
  conversationId: string;
  sequenceNumber: number;
  userPrompt: string;
  claudeResponse: string;
  toolOutputs?: ToolUse[];
  errorMessages?: string[];
  codeChanges?: string[];
  timestamp: string;
}

export interface SearchResult {
  conversationId: string;
  projectName: string;
  timestamp: string;
  summary: string;
  relevanceScore: number;
  snippet: string;
  tags: string[];
  userRating?: number;
}

export interface ConversationDetail {
  id: string;
  projectName: string;
  startedAt: string;
  endedAt: string;
  summary: string;
  tags: string[];
  interactions: InteractionUnit[];
  rawJsonl?: string;
}

export interface ProjectSummary {
  name: string;
  conversationCount: number;
  lastActivity: string;
  mostCommonTags: string[];
}

export interface SummarizationResult {
  summary: string;
  tags: string[];
  keyErrors: string[];
}