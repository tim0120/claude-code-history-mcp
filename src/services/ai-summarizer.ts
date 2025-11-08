import fetch from 'node-fetch';
import crypto from 'crypto';

export interface SummarizationResult {
  summary: string;
  tags: string[];
  languages: string[];
  tools: string[];
  keyProblems: string[];
  keySolutions: string[];
  wasResolved: boolean;
  errorTypes: string[];
}

export class AISummarizer {
  private apiKey: string;
  private model: string;
  private baseUrl: string;

  constructor(apiKey: string, model: string = 'gpt-4o-mini') {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = 'https://api.openai.com/v1/chat/completions';
  }

  async summarizeConversation(messages: any[]): Promise<SummarizationResult> {
    // Prepare conversation text (limit to prevent token overflow)
    const conversationText = this.prepareConversationText(messages);

    const prompt = `Analyze this Claude Code conversation and extract key information.

Conversation:
${conversationText}

Provide a JSON response with:
{
  "summary": "2-3 sentence summary of what was discussed and accomplished",
  "tags": ["array", "of", "relevant", "tags"],
  "languages": ["programming", "languages", "used"],
  "tools": ["git", "docker", "npm", "etc"],
  "keyProblems": ["main problems encountered"],
  "keySolutions": ["solutions that worked"],
  "wasResolved": true/false,
  "errorTypes": ["TypeError", "SyntaxError", etc]
}

Focus on:
- What problem was the user trying to solve?
- What errors or issues were encountered?
- What was the final solution?
- Was the issue resolved successfully?
- What technologies/tools were used?`;

    try {
      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            {
              role: 'system',
              content: 'You are a technical assistant that analyzes programming conversations and extracts structured metadata. Always respond with valid JSON.'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          temperature: 0.3,
          max_tokens: 500,
          response_format: { type: 'json_object' }
        })
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const data = await response.json() as any;
      const result = JSON.parse(data.choices[0].message.content);

      return {
        summary: result.summary || 'No summary available',
        tags: result.tags || [],
        languages: result.languages || [],
        tools: result.tools || [],
        keyProblems: result.keyProblems || [],
        keySolutions: result.keySolutions || [],
        wasResolved: result.wasResolved || false,
        errorTypes: result.errorTypes || []
      };
    } catch (error) {
      console.error('Summarization error:', error);
      // Return default values on error
      return {
        summary: 'Failed to generate summary',
        tags: [],
        languages: [],
        tools: [],
        keyProblems: [],
        keySolutions: [],
        wasResolved: false,
        errorTypes: []
      };
    }
  }

  async extractKeyInteractions(messages: any[]): Promise<any[]> {
    const keyInteractions: any[] = [];
    let sequenceNumber = 0;

    for (let i = 0; i < messages.length; i++) {
      const message = messages[i];

      // Determine interaction type
      let type: string = 'debugging_step';
      let relevanceScore = 0.5;

      // First user message is usually the problem statement
      if (message.type === 'user' && i === 0) {
        type = 'problem_statement';
        relevanceScore = 1.0;
      }

      // Look for error patterns
      if (this.containsError(message.content)) {
        type = 'error_encountered';
        relevanceScore = 0.9;
      }

      // Look for solution patterns
      if (this.containsSolution(message.content)) {
        type = 'solution';
        relevanceScore = 0.95;
      }

      // Check if this is a resolution (usually near the end)
      if (i >= messages.length - 3 && this.containsResolution(message.content)) {
        type = 'resolution';
        relevanceScore = 1.0;
      }

      // Only keep relevant interactions
      if (relevanceScore >= 0.7 || type === 'problem_statement') {
        keyInteractions.push({
          id: crypto.createHash('md5').update(`${i}-${message.content}`).digest('hex').substring(0, 16),
          sequenceNumber: sequenceNumber++,
          type,
          userPrompt: message.type === 'user' ? this.truncateText(message.content, 500) : '',
          assistantResponse: message.type === 'assistant' ? this.truncateText(message.content, 500) : '',
          timestamp: message.timestamp || new Date().toISOString(),
          relevanceScore
        });
      }
    }

    return keyInteractions;
  }

  private prepareConversationText(messages: any[], maxLength: number = 3000): string {
    let text = '';

    // Take first few and last few messages if too long
    if (messages.length > 20) {
      const firstMessages = messages.slice(0, 10);
      const lastMessages = messages.slice(-10);
      messages = [...firstMessages, ...lastMessages];
    }

    for (const message of messages) {
      const role = message.type === 'user' ? 'User' : 'Assistant';
      const content = this.truncateText(message.content, 200);
      text += `${role}: ${content}\n\n`;

      if (text.length > maxLength) {
        break;
      }
    }

    return text;
  }

  private containsError(text: string): boolean {
    const errorPatterns = [
      /error:/i,
      /exception/i,
      /failed/i,
      /traceback/i,
      /stack trace/i,
      /TypeError|SyntaxError|ReferenceError/
    ];

    return errorPatterns.some(pattern => pattern.test(text));
  }

  private containsSolution(text: string): boolean {
    const solutionPatterns = [
      /fix(ed)?/i,
      /solution/i,
      /resolved/i,
      /working/i,
      /successfully/i,
      /try this/i,
      /here's how/i
    ];

    return solutionPatterns.some(pattern => pattern.test(text));
  }

  private containsResolution(text: string): boolean {
    const resolutionPatterns = [
      /works now/i,
      /fixed/i,
      /thank you/i,
      /perfect/i,
      /that worked/i,
      /successfully/i,
      /completed/i
    ];

    return resolutionPatterns.some(pattern => pattern.test(text));
  }

  private truncateText(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
  }

  // Batch processing to save API costs
  async summarizeBatch(conversationBatch: any[]): Promise<SummarizationResult[]> {
    const results: SummarizationResult[] = [];

    // Process in parallel but with rate limiting
    const batchSize = 5; // Process 5 at a time
    for (let i = 0; i < conversationBatch.length; i += batchSize) {
      const batch = conversationBatch.slice(i, i + batchSize);
      const promises = batch.map(conv => this.summarizeConversation(conv.messages));

      const batchResults = await Promise.all(promises);
      results.push(...batchResults);

      // Rate limiting: wait 1 second between batches
      if (i + batchSize < conversationBatch.length) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    return results;
  }

  // Estimate cost for summarization
  estimateCost(messageCount: number): number {
    // Rough estimates
    const avgTokensPerMessage = 100;
    const totalTokens = messageCount * avgTokensPerMessage;

    // GPT-4o-mini pricing: $0.15 per 1M input tokens, $0.60 per 1M output tokens
    const inputCost = (totalTokens / 1000000) * 0.15;
    const outputCost = (500 / 1000000) * 0.60; // ~500 tokens output per summary

    return inputCost + outputCost;
  }
}