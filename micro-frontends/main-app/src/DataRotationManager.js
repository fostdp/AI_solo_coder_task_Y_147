class DataRotationManager {
  constructor(options = {}) {
    this.maxRecords = options.maxRecords || 100000;
    this.rotationInterval = options.rotationInterval || 24 * 60 * 60 * 1000;
    this.archiveThreshold = options.archiveThreshold || 50000;
    this.archiveDir = options.archiveDir || './archives';
    this.compressionEnabled = options.compressionEnabled !== false;
    
    this.lastRotationTime = Date.now();
    this.isRotating = false;
    
    this.ensureArchiveDirectory();
  }

  ensureArchiveDirectory() {
    const fs = require('fs');
    const path = require('path');
    
    if (!fs.existsSync(this.archiveDir)) {
      fs.mkdirSync(this.archiveDir, { recursive: true });
      console.log('[DataRotation] Archive directory created:', this.archiveDir);
    }
  }

  async checkAndRotate(db, tableName) {
    const now = Date.now();
    
    if (now - this.lastRotationTime < this.rotationInterval) {
      return { rotated: false, reason: 'Interval not reached' };
    }
    
    if (this.isRotating) {
      return { rotated: false, reason: 'Rotation in progress' };
    }
    
    this.isRotating = true;
    
    try {
      const recordCount = await this.getRecordCount(db, tableName);
      
      if (recordCount < this.archiveThreshold) {
        this.isRotating = false;
        return { rotated: false, reason: `Only ${recordCount} records, threshold is ${this.archiveThreshold}` };
      }
      
      const result = await this.rotateData(db, tableName, recordCount);
      
      this.lastRotationTime = now;
      this.isRotating = false;
      
      return {
        rotated: true,
        archivedCount: result.archivedCount,
        deletedCount: result.deletedCount,
        archiveFile: result.archiveFile
      };
    } catch (error) {
      this.isRotating = false;
      console.error('[DataRotation] Rotation failed:', error);
      throw error;
    }
  }

  async getRecordCount(db, tableName) {
    const result = await db.get(`SELECT COUNT(*) as count FROM ${tableName}`);
    return result.count;
  }

  async rotateData(db, tableName, recordCount) {
    const fs = require('fs');
    const path = require('path');
    const zlib = require('zlib');
    
    const recordsToArchive = Math.floor(recordCount * 0.6);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const archiveFileName = `${tableName}_${timestamp}.json.gz`;
    const archiveFilePath = path.join(this.archiveDir, archiveFileName);
    
    const oldRecords = await db.all(
      `SELECT * FROM ${tableName} ORDER BY id ASC LIMIT ?`,
      recordsToArchive
    );
    
    const jsonData = JSON.stringify(oldRecords);
    
    if (this.compressionEnabled) {
      const compressed = zlib.gzipSync(jsonData);
      fs.writeFileSync(archiveFilePath, compressed);
    } else {
      fs.writeFileSync(archiveFilePath, jsonData);
    }
    
    const deleteResult = await db.run(
      `DELETE FROM ${tableName} WHERE id IN (
        SELECT id FROM ${tableName} ORDER BY id ASC LIMIT ?
      )`,
      recordsToArchive
    );
    
    console.log(`[DataRotation] Archived ${recordsToArchive} records to ${archiveFileName}`);
    
    return {
      archivedCount: recordsToArchive,
      deletedCount: deleteResult.changes || recordsToArchive,
      archiveFile: archiveFileName
    };
  }

  async forceRotation(db, tableName, archiveRatio = 0.5) {
    if (this.isRotating) {
      return { success: false, error: 'Rotation in progress' };
    }
    
    this.isRotating = true;
    
    try {
      const recordCount = await this.getRecordCount(db, tableName);
      const recordsToArchive = Math.floor(recordCount * archiveRatio);
      
      if (recordsToArchive < 100) {
        this.isRotating = false;
        return { success: false, error: `Only ${recordCount} records, need at least ${Math.ceil(100 / archiveRatio)}` };
      }
      
      const result = await this.rotateData(db, tableName, recordCount);
      
      this.isRotating = false;
      return {
        success: true,
        archivedCount: result.archivedCount,
        archiveFile: result.archiveFile
      };
    } catch (error) {
      this.isRotating = false;
      throw error;
    }
  }

  getArchiveList() {
    const fs = require('fs');
    const path = require('path');
    
    if (!fs.existsSync(this.archiveDir)) {
      return [];
    }
    
    const files = fs.readdirSync(this.archiveDir)
      .filter(f => f.endsWith('.json') || f.endsWith('.json.gz'))
      .map(f => {
        const filePath = path.join(this.archiveDir, f);
        const stats = fs.statSync(filePath);
        return {
          filename: f,
          size: stats.size,
          created: stats.birthtime,
          compressed: f.endsWith('.gz')
        };
      })
      .sort((a, b) => b.created - a.created);
    
    return files;
  }

  async restoreArchive(archiveFileName, db, tableName) {
    const fs = require('fs');
    const path = require('path');
    const zlib = require('zlib');
    
    const archiveFilePath = path.join(this.archiveDir, archiveFileName);
    
    if (!fs.existsSync(archiveFilePath)) {
      throw new Error(`Archive file not found: ${archiveFileName}`);
    }
    
    let data = fs.readFileSync(archiveFilePath);
    
    if (archiveFileName.endsWith('.gz')) {
      data = zlib.gunzipSync(data);
    }
    
    const records = JSON.parse(data.toString());
    const columns = Object.keys(records[0]).filter(c => c !== 'id');
    const placeholders = columns.map(() => '?').join(', ');
    
    let restoredCount = 0;
    
    for (const record of records) {
      const values = columns.map(col => record[col]);
      await db.run(
        `INSERT INTO ${tableName} (${columns.join(', ')}) VALUES (${placeholders})`,
        values
      );
      restoredCount++;
    }
    
    console.log(`[DataRotation] Restored ${restoredCount} records from ${archiveFileName}`);
    
    return { restoredCount };
  }

  deleteArchive(archiveFileName) {
    const fs = require('fs');
    const path = require('path');
    
    const archiveFilePath = path.join(this.archiveDir, archiveFileName);
    
    if (fs.existsSync(archiveFilePath)) {
      fs.unlinkSync(archiveFilePath);
      console.log(`[DataRotation] Deleted archive: ${archiveFileName}`);
      return true;
    }
    
    return false;
  }

  getStatistics() {
    const fs = require('fs');
    const path = require('path');
    
    const archives = this.getArchiveList();
    const totalSize = archives.reduce((sum, a) => sum + a.size, 0);
    
    return {
      archiveCount: archives.length,
      totalArchiveSize: totalSize,
      totalArchiveSizeMB: (totalSize / 1024 / 1024).toFixed(2),
      lastRotation: new Date(this.lastRotationTime).toISOString(),
      isRotating: this.isRotating,
      configuration: {
        maxRecords: this.maxRecords,
        archiveThreshold: this.archiveThreshold,
        rotationIntervalHours: this.rotationInterval / 1000 / 60 / 60,
        compressionEnabled: this.compressionEnabled
      },
      latestArchives: archives.slice(0, 5)
    };
  }

  cleanupOldArchives(maxAgeDays = 90) {
    const fs = require('fs');
    const path = require('path');
    
    const archives = this.getArchiveList();
    const cutoffTime = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
    
    let deletedCount = 0;
    
    for (const archive of archives) {
      if (archive.created.getTime() < cutoffTime) {
        this.deleteArchive(archive.filename);
        deletedCount++;
      }
    }
    
    console.log(`[DataRotation] Cleaned up ${deletedCount} old archives`);
    
    return { deletedCount };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DataRotationManager;
}
