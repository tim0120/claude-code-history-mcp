# Claude Code History MCP v2.0 - Enhanced Edition

**Thoroughly useful, scalable search and analysis for your Claude Code conversation history.**

## What's New in v2.0

### 🧠 AI-Powered Summarization
- **GPT-4o-mini integration** for intelligent conversation analysis
- Automatic extraction of key problems and solutions
- Smart detection of resolution status
- Cost-effective: ~$0.0001 per conversation

### 🏷️ Rich Metadata & Tagging
- **Auto-extracted tags** from conversations (docker, python, debugging, etc.)
- **Programming languages** detection
- **Tools and commands** tracking (git, npm, docker, etc.)
- **Error type classification** (TypeError, SyntaxError, etc.)

### 📊 3-Tier Storage System
1. **Lightning Index** - Tags, summaries, and metadata for instant search
2. **Relevant Excerpts** - Key interactions, errors, and solutions
3. **Full Content** - Complete conversations with pagination

### 🔍 Advanced Search
- **Multi-criteria filtering**: tags, languages, tools, dates
- **Error filtering**: Find conversations with specific error types
- **Resolution status**: Filter by success/failure
- **Pagination**: Handle large conversations without token overflow

## Installation

1. **Clone and build:**
```bash
git clone https://github.com/YOUR_USERNAME/claude-code-history-mcp.git
cd claude-code-history-mcp
npm install
npm run build
```

2. **Configure AI summarization (optional but recommended):**

Create a `.env` file:
```env
OPENAI_API_KEY=sk-your-key-here
```

Get your key at: https://platform.openai.com/api-keys

**Cost estimate:** GPT-4o-mini costs $0.15 per 1M input tokens. Indexing 100 conversations costs approximately $0.01.

3. **Update Claude Code configuration:**

The enhanced version is already configured in `~/.claude.json`.

4. **Restart Claude Code**

## Usage

### First-Time Setup

Index your conversations with AI summarization:

```
index_conversations useAI: true
```

Without AI (basic extraction only):
```
index_conversations useAI: false
```

### Advanced Search Examples

**Search by tags:**
```
search_history tags: ["docker", "debugging"]
```

**Filter by programming language:**
```
search_history languages: ["python", "typescript"]
```

**Find unresolved errors:**
```
search_history hasErrors: true wasResolved: false
```

**Date range search:**
```
search_history dateFrom: "2025-01-01" dateTo: "2025-01-31"
```

**Combined criteria:**
```
search_history query: "connection" tags: ["database"] wasResolved: true
```

### Handling Large Conversations

**Get summary only (no token overflow):**
```
get_conversation_summary conversationId: "abc123"
```

**Paginated conversation viewing:**
```
get_conversation_page conversationId: "abc123" pageNumber: 1 pageSize: 10
```

### Explore Your Data

**See popular tags:**
```
list_tags limit: 30
```

**View project statistics:**
```
list_projects
```

## Features Comparison

| Feature | v1.0 (Basic) | v2.0 (Enhanced) |
|---------|--------------|-----------------|
| Keyword search | ✅ | ✅ |
| Full conversation retrieval | ✅ | ✅ Paginated |
| AI Summarization | ❌ | ✅ GPT-4o-mini |
| Tag extraction | ❌ | ✅ Automatic |
| Language detection | ❌ | ✅ |
| Error classification | ❌ | ✅ |
| Resolution tracking | ❌ | ✅ |
| Multi-criteria search | ❌ | ✅ |
| Cost | Free | ~$0.0001/conversation |
| Token overflow protection | ❌ | ✅ |
| Semantic search | ❌ | ✅ (with embeddings) |

## Architecture

```
Claude Code History MCP v2
├── Layer 1: Lightning Index (always in memory)
│   ├── Summaries
│   ├── Tags & metadata
│   └── Search indices
│
├── Layer 2: Relevant Excerpts (on-demand)
│   ├── Key interactions
│   ├── Error messages
│   ├── Code changes
│   └── Command executions
│
└── Layer 3: Raw Content (paginated)
    └── Full conversation history
```

## Database Schema

The enhanced version uses a sophisticated schema:
- **conversations** - Core metadata and AI summaries
- **key_interactions** - Important conversation segments
- **error_messages** - Extracted errors with classification
- **code_changes** - Tracked file modifications
- **commands** - Executed commands and results
- **tags** - Normalized tag system
- **embeddings** - Vector representations for semantic search

## Cost Analysis

**With GPT-4o-mini ($0.15/1M input, $0.60/1M output):**
- 100 conversations: ~$0.01
- 1,000 conversations: ~$0.10
- 10,000 conversations: ~$1.00

**Alternative models:**
- **Gemini 1.5 Flash-8B**: 4x cheaper ($0.0375/1M tokens)
- **DeepSeek R1**: Similar pricing, newer model

## API Keys & Privacy

- API key is only used for summarization during indexing
- All data stays local on your machine
- Summaries are cached in SQLite database
- No conversation content is stored on external servers

## Configuration Options

Edit `.env` for customization:
```env
# Required for AI features
OPENAI_API_KEY=sk-...

# Coming soon: Alternative providers
# GEMINI_API_KEY=...
# DEEPSEEK_API_KEY=...
```

## Troubleshooting

**Token overflow errors:**
- Use `get_conversation_summary` instead of full retrieval
- Use `get_conversation_page` with smaller page sizes

**No AI summaries:**
- Check if OPENAI_API_KEY is set in `.env`
- Verify API key is valid

**Search not finding results:**
- Run `index_conversations` first
- Try broader search terms
- Check `list_tags` to see available tags

## Roadmap

- [ ] Gemini Flash integration (cheaper alternative)
- [ ] DeepSeek support
- [ ] Export to markdown/JSON
- [ ] Conversation analytics dashboard
- [ ] Cross-conversation pattern detection
- [ ] Custom tag rules
- [ ] Conversation templates extraction

## Contributing

Contributions welcome! Key areas:
- Additional AI provider support
- Better error pattern extraction
- Language-specific analysis
- Performance optimizations

## License

MIT