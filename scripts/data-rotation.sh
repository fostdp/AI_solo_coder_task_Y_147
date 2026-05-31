#!/bin/bash

set -e

ARCHIVE_DIR="archives"
MAX_ARCHIVE_AGE_DAYS=90
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "${SCRIPT_DIR}")"

echo "========================================="
echo "  数据轮转与归档管理脚本"
echo "  $(date)"
echo "========================================="

check_rotation() {
    echo "检查归档状态..."
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const DataRotationManager = require('./src/DataRotationManager');
        const path = require('path');
        
        const rotation = new DataRotationManager({
            maxRecords: 100000,
            rotationInterval: 24 * 60 * 60 * 1000,
            archiveThreshold: 50000,
            archiveDir: path.join(__dirname, '../../${ARCHIVE_DIR}'),
            compressionEnabled: true
        });
        
        const stats = rotation.getStatistics();
        
        console.log('');
        console.log('归档统计:');
        console.log('  归档文件数:', stats.archiveCount);
        console.log('  总大小:', stats.totalArchiveSizeMB, 'MB');
        console.log('  最后轮转:', stats.lastRotation);
        console.log('  正在轮转:', stats.isRotating ? '是' : '否');
        console.log('');
        console.log('配置:');
        console.log('  最大记录数:', stats.configuration.maxRecords);
        console.log('  归档阈值:', stats.configuration.archiveThreshold);
        console.log('  轮转间隔(小时):', stats.configuration.rotationIntervalHours);
        console.log('  压缩启用:', stats.configuration.compressionEnabled ? '是' : '否');
        
        if (stats.latestArchives.length > 0) {
            console.log('');
            console.log('最近归档:');
            stats.latestArchives.forEach((archive, index) => {
                console.log('  ' + (index + 1) + '.', archive.filename, 
                    '-', (archive.size / 1024 / 1024).toFixed(2), 'MB',
                    '-', archive.created);
            });
        }
    "
}

force_rotation() {
    local TABLE_NAME="${1:-life_snapshots}"
    local ARCHIVE_RATIO="${2:-0.5}"
    
    echo "强制数据轮转..."
    echo "  表名: ${TABLE_NAME}"
    echo "  归档比例: ${ARCHIVE_RATIO}"
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const DataRotationManager = require('./src/DataRotationManager');
        const Database = require('better-sqlite3');
        const path = require('path');
        
        const dbPath = path.join(__dirname, '../../die_casting.db');
        const db = new Database(dbPath);
        
        const rotation = new DataRotationManager({
            maxRecords: 100000,
            rotationInterval: 0,
            archiveThreshold: 1000,
            archiveDir: path.join(__dirname, '../../${ARCHIVE_DIR}'),
            compressionEnabled: true
        });
        
        rotation.forceRotation(db, '${TABLE_NAME}', ${ARCHIVE_RATIO})
            .then(result => {
                if (result.success) {
                    console.log('✓ 数据轮转完成');
                    console.log('  归档记录数:', result.archivedCount);
                    console.log('  归档文件:', result.archiveFile);
                } else {
                    console.log('  跳过:', result.error);
                }
                db.close();
            })
            .catch(err => {
                console.error('错误:', err.message);
                db.close();
                process.exit(1);
            });
    "
}

restore_archive() {
    local ARCHIVE_FILE="$1"
    local TABLE_NAME="${2:-life_snapshots}"
    
    if [ -z "${ARCHIVE_FILE}" ]; then
        echo "错误: 需要指定归档文件名"
        echo "用法: $0 restore <archive_file> [table_name]"
        exit 1
    fi
    
    echo "恢复归档数据..."
    echo "  归档文件: ${ARCHIVE_FILE}"
    echo "  目标表: ${TABLE_NAME}"
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const DataRotationManager = require('./src/DataRotationManager');
        const Database = require('better-sqlite3');
        const path = require('path');
        
        const dbPath = path.join(__dirname, '../../die_casting.db');
        const db = new Database(dbPath);
        
        const rotation = new DataRotationManager({
            archiveDir: path.join(__dirname, '../../${ARCHIVE_DIR}'),
            compressionEnabled: true
        });
        
        rotation.restoreArchive('${ARCHIVE_FILE}', db, '${TABLE_NAME}')
            .then(result => {
                console.log('✓ 数据恢复完成');
                console.log('  恢复记录数:', result.restoredCount);
                db.close();
            })
            .catch(err => {
                console.error('错误:', err.message);
                db.close();
                process.exit(1);
            });
    "
}

list_archives() {
    echo "归档文件列表:"
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const DataRotationManager = require('./src/DataRotationManager');
        const path = require('path');
        
        const rotation = new DataRotationManager({
            archiveDir: path.join(__dirname, '../../${ARCHIVE_DIR}')
        });
        
        const archives = rotation.getArchiveList();
        
        if (archives.length === 0) {
            console.log('  无归档文件');
        } else {
            console.log('');
            console.log('文件名  | 大小  | 创建时间  | 压缩');
            console.log('--------|-------|----------|------');
            
            archives.forEach(archive => {
                console.log(\`\${archive.filename.padEnd(40)} | \${(archive.size / 1024 / 1024).toFixed(2).padStart(6)} MB | \${archive.created.toLocaleString()} | \${archive.compressed ? '是' : '否'}\`);
            });
            
            console.log('');
            console.log('总计:', archives.length, '个归档文件');
        }
    "
}

delete_archive() {
    local ARCHIVE_FILE="$1"
    
    if [ -z "${ARCHIVE_FILE}" ]; then
        echo "错误: 需要指定归档文件名"
        echo "用法: $0 delete <archive_file>"
        exit 1
    fi
    
    echo "删除归档文件: ${ARCHIVE_FILE}"
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const DataRotationManager = require('./src/DataRotationManager');
        const path = require('path');
        
        const rotation = new DataRotationManager({
            archiveDir: path.join(__dirname, '../../${ARCHIVE_DIR}')
        });
        
        const success = rotation.deleteArchive('${ARCHIVE_FILE}');
        
        if (success) {
            console.log('✓ 归档文件已删除');
        } else {
            console.log('错误: 删除失败');
        }
    "
}

cleanup_old() {
    local MAX_AGE_DAYS="${1:-${MAX_ARCHIVE_AGE_DAYS}}"
    
    echo "清理旧归档文件 (超过 ${MAX_AGE_DAYS} 天)..."
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const DataRotationManager = require('./src/DataRotationManager');
        const path = require('path');
        
        const rotation = new DataRotationManager({
            archiveDir: path.join(__dirname, '../../${ARCHIVE_DIR}')
        });
        
        const result = rotation.cleanupOldArchives(${MAX_AGE_DAYS});
        console.log('✓ 清理完成，删除:', result.deletedCount, '个文件');
    "
}

case "${1}" in
    check)
        check_rotation
        ;;
    rotate)
        force_rotation "${2}" "${3}"
        ;;
    restore)
        restore_archive "${2}" "${3}"
        ;;
    list)
        list_archives
        ;;
    delete)
        delete_archive "${2}"
        ;;
    cleanup)
        cleanup_old "${2}"
        ;;
    *)
        echo "数据轮转与归档管理脚本"
        echo ""
        echo "用法:"
        echo "  $0 check                          检查归档状态"
        echo "  $0 rotate [table] [ratio]         强制数据轮转"
        echo "  $0 restore <file> [table]         恢复归档数据"
        echo "  $0 list                           列出归档文件"
        echo "  $0 delete <file>                  删除归档文件"
        echo "  $0 cleanup [days]                 清理旧归档"
        echo ""
        echo "示例:"
        echo "  $0 check"
        echo "  $0 rotate life_snapshots 0.5"
        echo "  $0 restore life_snapshots_2024-01-01.json.gz"
        echo "  $0 list"
        echo "  $0 cleanup 90"
        exit 1
        ;;
esac

echo ""
echo "========================================="
echo "  操作完成"
echo "  $(date)"
echo "========================================="
