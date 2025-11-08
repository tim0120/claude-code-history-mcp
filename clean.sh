#!/bin/bash

echo "🧹 Cleaning up claude-code-history-mcp directory..."
echo ""

# Files to keep
KEEP_FILES=(
  "src"
  "dist"
  "package.json"
  "package-lock.json"
  "tsconfig.json"
  "README.md"
  "LICENSE"
  ".env"
  ".gitignore"
  "node_modules"
  "viewer.html"
  "simple-viewer.js"
)

# Files to definitely remove
REMOVE_FILES=(
  "test-*.js"
  "debug-*.js"
  "check-*.js"
  "check-*.sh"
  "index-*.js"
  "*.log"
  "README-*.md"
)

echo "📋 Files to remove:"
for pattern in "${REMOVE_FILES[@]}"; do
  for file in $pattern; do
    if [ -f "$file" ]; then
      echo "  ❌ $file ($(du -sh "$file" | cut -f1))"
    fi
  done
done

echo ""
echo "📋 Files to keep:"
for file in "${KEEP_FILES[@]}"; do
  if [ -e "$file" ]; then
    echo "  ✅ $file"
  fi
done

echo ""
read -p "🤔 Remove test files and logs? (y/n) " -n 1 -r
echo ""

if [[ $REPLY =~ ^[Yy]$ ]]; then
  echo "🗑️  Removing files..."

  for pattern in "${REMOVE_FILES[@]}"; do
    for file in $pattern; do
      if [ -f "$file" ]; then
        rm -f "$file"
        echo "  Removed: $file"
      fi
    done
  done

  echo ""
  echo "✨ Directory cleaned!"
  echo ""
  echo "📊 Space after cleanup:"
  du -sh * | sort -rh | head -10
else
  echo "❌ Cleanup cancelled"
fi