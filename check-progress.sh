#!/bin/bash

echo "📊 Indexing Progress:"
echo "═══════════════════════════════════════"

# Show last 10 lines of log
tail -10 indexing.log

echo ""
echo "═══════════════════════════════════════"

# Check if process is still running
if ps aux | grep -v grep | grep -q "node index-with-progress.js"; then
    echo "⚙️  Status: RUNNING"

    # Count conversations processed so far
    BATCH_COUNT=$(grep "Processing batch" indexing.log 2>/dev/null | tail -1 | sed 's/.*batch //' | cut -d'/' -f1)
    if [ ! -z "$BATCH_COUNT" ]; then
        echo "📦 Processed: ~$((BATCH_COUNT * 10)) conversations"
    fi
else
    echo "✅ Status: COMPLETED (check indexing.log for results)"
fi

echo ""
echo "💡 To see full log: cat indexing.log"
echo "💡 To see live updates: tail -f indexing.log"