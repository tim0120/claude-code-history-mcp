# Contributing to Claude Code History MCP

Thank you for your interest in contributing! This document provides guidelines for contributing to this project.

## How to Contribute

### Reporting Issues

- Check existing issues before creating a new one
- Include clear description and steps to reproduce
- Add relevant labels (bug, enhancement, documentation, etc.)

### Submitting Pull Requests

1. Fork the repository
2. Create a new branch: `git checkout -b feature-name`
3. Make your changes following our code style
4. Write tests if applicable
5. Update documentation as needed
6. Commit with clear messages: `git commit -m "feat: add new search filter"`
7. Push to your fork: `git push origin feature-name`
8. Open a Pull Request with a clear description

### Code Style

- Use TypeScript for all new code
- Follow existing code formatting (2 spaces, no semicolons optional)
- Add JSDoc comments for public functions
- Keep functions focused and small

### Testing

- Run existing tests: `npm test` (when available)
- Add tests for new features
- Ensure all tests pass before submitting PR

### Commit Convention

We follow conventional commits:
- `feat:` - New features
- `fix:` - Bug fixes
- `docs:` - Documentation only changes
- `style:` - Code style changes
- `refactor:` - Code refactoring
- `test:` - Test additions or corrections
- `chore:` - Maintenance tasks

## Development Setup

```bash
# Clone your fork
git clone https://github.com/tim0120/claude-code-history-mcp.git
cd claude-code-history-mcp

# Install dependencies
npm install

# Build the project
npm run build

# Set up environment
cp .env.example .env
# Add your OpenAI API key to .env
```

## Questions?

Feel free to open an issue for any questions about contributing.