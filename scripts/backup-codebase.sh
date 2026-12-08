#!/bin/bash
set -e

# Project root directory
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${HOME}/Backups/Ruben_Portfolio_Backups"
TIMESTAMP=$(date +"%Y-%m-%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/Ruben_Website_Backup_${TIMESTAMP}.tar.gz"

mkdir -p "${BACKUP_DIR}"

echo "📦 Creating timestamped backup of Ruben Media Portfolio..."
tar -czf "${BACKUP_FILE}" \
  --exclude="node_modules" \
  --exclude=".next" \
  --exclude="*.log" \
  --exclude=".DS_Store" \
  --exclude="*.tsbuildinfo" \
  --exclude="public/assets" \
  --exclude="public/Photo_Thumbs" \
  --exclude="public/Video_Thumbs" \
  -C "${PROJECT_DIR}" .

echo "✅ Backup created successfully!"
echo "📁 File: ${BACKUP_FILE}"
echo "📊 Size: $(du -h "${BACKUP_FILE}" | cut -f1)"
