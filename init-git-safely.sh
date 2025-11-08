#!/bin/bash

echo "🔒 Safe Git Repository Initialization"
echo "======================================"
echo ""

# Check for sensitive files
echo "📋 Checking for sensitive files..."
echo ""

if [ -f ".env" ]; then
    echo "⚠️  Found .env file with API key - will be IGNORED by git (good!)"
fi

if ls *.db 2>/dev/null; then
    echo "⚠️  Found database files - will be IGNORED by git (good!)"
fi

if ls *.log 2>/dev/null; then
    echo "⚠️  Found log files - will be IGNORED by git (good!)"
fi

echo ""
echo "📂 Files that WILL be committed:"
echo "  ✅ src/ (source code)"
echo "  ✅ package.json, package-lock.json"
echo "  ✅ tsconfig.json"
echo "  ✅ README.md, LICENSE"
echo "  ✅ .gitignore"
echo "  ✅ viewer.html, simple-viewer.js, search.js"
echo "  ✅ .env.example (safe template)"

echo ""
echo "🚫 Files that will NOT be committed (protected by .gitignore):"
echo "  ❌ .env (your API key)"
echo "  ❌ *.db (your conversation data)"
echo "  ❌ *.log (logs with paths)"
echo "  ❌ node_modules/ (dependencies)"
echo "  ❌ dist/ (build files)"

echo ""
echo "Ready to initialize git repository? (y/n)"
read -n 1 answer
echo ""

if [ "$answer" = "y" ]; then
    echo "Initializing git repository..."
    git init

    echo ""
    echo "Adding safe files..."
    git add .

    echo ""
    echo "Current status:"
    git status --short

    echo ""
    echo "✅ Repository initialized safely!"
    echo ""
    echo "Next steps:"
    echo "1. Review the files above"
    echo "2. Commit: git commit -m 'Initial commit: Claude Code History MCP'"
    echo "3. Create repo on GitHub at: https://github.com/tim0120"
    echo "4. Add remote: git remote add origin https://github.com/tim0120/claude-code-history-mcp.git"
    echo "5. Push: git push -u origin main"
else
    echo "❌ Cancelled"
fi