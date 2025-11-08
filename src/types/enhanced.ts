// Enhanced types for the full 3-tier system

export interface EnhancedConversation {
  id: string;
  projectName: string;
  filePath: string;
  startedAt: string;
  endedAt?: string;

  // Layer 1: Lightning Index
  summary: string;           // AI-generated summary
  tags: string[];            // Auto-extracted tags
  languages: string[];       // Programming languages used
  tools: string[];           // Tools/commands used
  errorCount: number;        // Number of errors encountered
  successIndicator: boolean; // Was the issue resolved?

  // Layer 2: Relevant Excerpts
  keyInteractions: KeyInteraction[];
  errorMessages: string[];
  codeChanges: CodeChange[];
  commands: CommandExecution[];

  // Metadata
  messageCount: number;
  tokenCount: number;
  indexedAt: string;
  lastUpdated: string;
  aiModel?: string;          // Model used for summarization
  userRating?: number;       // User feedback
  userNote?: string;
}

export interface KeyInteraction {
  id: string;
  sequenceNumber: number;
  type: 'problem_statement' | 'solution' | 'error_encountered' | 'debugging_step' | 'resolution';
  userPrompt: string;
  assistantResponse: string;  // Truncated/summarized
  timestamp: string;
  relevanceScore: number;     // How important this interaction was
}

export interface CodeChange {
  file: string;
  operation: 'create' | 'edit' | 'delete';
  language: string;
  before?: string;  // For edits
  after?: string;   // For edits and creates
  linesChanged: number;
}

export interface CommandExecution {
  command: string;
  exitCode?: number;
  outputSnippet: string;  // First/last 50 lines
  hadError: boolean;
  timestamp: string;
}

export interface SearchOptions {
  query?: string;
  tags?: string[];
  languages?: string[];
  tools?: string[];
  projects?: string[];
  dateFrom?: string;
  dateTo?: string;
  hasErrors?: boolean;
  wasResolved?: boolean;
  limit?: number;
  offset?: number;
}

export interface ConversationPage {
  conversationId: string;
  pageNumber: number;
  totalPages: number;
  interactions: KeyInteraction[];
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface SummarizationConfig {
  provider: 'openai' | 'gemini' | 'deepseek';
  model: string;
  apiKey: string;
  maxTokens: number;
  temperature: number;

  // Cost optimization
  batchSize: number;           // Process multiple conversations at once
  cacheResults: boolean;       // Cache summaries
  maxRetries: number;
}