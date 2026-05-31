const express = require('express');
const cors = require('cors');
const path = require('path');
const DataRotationManager = require('./src/DataRotationManager');
const MaterialLibraryManager = require('./src/MaterialLibraryManager');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const materialLibrary = new MaterialLibraryManager({
  dbPath: path.join(__dirname, '../../material_library.db')
});

const dataRotation = new DataRotationManager({
  maxRecords: 100000,
  rotationInterval: 24 * 60 * 60 * 1000,
  archiveThreshold: 50000,
  archiveDir: path.join(__dirname, '../../archives'),
  compressionEnabled: true
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'die-casting-main-app',
    version: '2.0.0',
    microFrontends: {
      'cavity-monitor': { route: '/cavity', status: 'registered' },
      'gate-monitor': { route: '/gate', status: 'registered' },
      'cooling-monitor': { route: '/cooling', status: 'registered' }
    }
  });
});

app.get('/api/registry', (req, res) => {
  res.json({
    microFrontends: [
      {
        name: 'cavity-monitor',
        route: '/cavity',
        entry: '/cavity/cavity-monitor.js',
        port: 3001,
        description: '模具型腔监测子应用'
      },
      {
        name: 'gate-monitor',
        route: '/gate',
        entry: '/gate/gate-monitor.js',
        port: 3002,
        description: '浇口系统监测子应用'
      },
      {
        name: 'cooling-monitor',
        route: '/cooling',
        entry: '/cooling/cooling-monitor.js',
        port: 3003,
        description: '冷却系统监测子应用'
      }
    ]
  });
});

app.use('/cavity', express.static(path.join(__dirname, '../cavity-monitor')));
app.use('/gate', express.static(path.join(__dirname, '../gate-monitor')));
app.use('/cooling', express.static(path.join(__dirname, '../cooling-monitor')));

app.get('/api/materials', (req, res) => {
  try {
    const { category, search, limit, offset } = req.query;
    const materials = materialLibrary.getAllMaterials({
      category,
      search,
      limit: limit ? parseInt(limit) : undefined,
      offset: offset ? parseInt(offset) : undefined
    });
    res.json(materials);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/materials/:id', (req, res) => {
  try {
    const material = materialLibrary.getMaterial(req.params.id);
    if (!material) {
      return res.status(404).json({ error: 'Material not found' });
    }
    res.json(material);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/materials', (req, res) => {
  try {
    const { createdBy } = req.query;
    const materialId = materialLibrary.addMaterial(req.body, createdBy || 'api');
    res.status(201).json({ id: materialId });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.put('/api/materials/:id', (req, res) => {
  try {
    const { updatedBy } = req.query;
    const material = materialLibrary.updateMaterial(req.params.id, req.body, updatedBy || 'api');
    res.json(material);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/materials/:id', (req, res) => {
  try {
    materialLibrary.deleteMaterial(req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/materials/categories/list', (req, res) => {
  try {
    const categories = materialLibrary.getCategories();
    res.json(categories);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/materials/statistics/overview', (req, res) => {
  try {
    const stats = materialLibrary.getStatistics();
    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/materials/:id/validate', (req, res) => {
  try {
    const { validationType, testData, result, passed } = req.body;
    materialLibrary.addValidation(
      req.params.id,
      validationType,
      testData,
      result,
      passed
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/materials/:id/version', (req, res) => {
  try {
    const { version, createdBy } = req.body;
    materialLibrary.createVersion(req.params.id, version, createdBy || 'api');
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/materials/versions/:id/approve', (req, res) => {
  try {
    const { approvedBy } = req.body;
    materialLibrary.approveVersion(req.params.id, approvedBy || 'api');
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/archives/list', (req, res) => {
  try {
    const archives = dataRotation.getArchiveList();
    res.json(archives);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/archives/statistics', (req, res) => {
  try {
    const stats = dataRotation.getStatistics();
    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/archives/:filename/restore', (req, res) => {
  try {
    const { tableName } = req.body;
    const result = dataRotation.restoreArchive(req.params.filename, null, tableName);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/archives/:filename', (req, res) => {
  try {
    const success = dataRotation.deleteArchive(req.params.filename);
    res.json({ success });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/archives/force-rotate', (req, res) => {
  try {
    const { tableName, archiveRatio } = req.body;
    const result = dataRotation.forceRotation(null, tableName, archiveRatio || 0.5);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/materials/:id/export', (req, res) => {
  try {
    const exportData = materialLibrary.exportMaterial(req.params.id);
    if (!exportData) {
      return res.status(404).json({ error: 'Material not found' });
    }
    
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${exportData.name.replace(/\s+/g, '_')}.json"`);
    res.json(exportData);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/materials/import', (req, res) => {
  try {
    const { createdBy } = req.query;
    const materialId = materialLibrary.importMaterial(req.body, createdBy || 'import');
    res.status(201).json({ id: materialId });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.use((err, req, res, next) => {
  console.error('[MainApp] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(PORT, () => {
  console.log(`\n  ╔══════════════════════════════════════════════════════════╗`);
  console.log(`  ║   压铸模具热疲劳寿命监测 - 微前端主应用 v2.0.0          ║`);
  console.log(`  ╠══════════════════════════════════════════════════════════╣`);
  console.log(`  ║   服务端口: ${PORT}                                        ║`);
  console.log(`  ║   健康检查: http://localhost:${PORT}/api/health            ║`);
  console.log(`  ╠══════════════════════════════════════════════════════════╣`);
  console.log(`  ║   子应用路由:                                             ║`);
  console.log(`  ║   - 型腔监测: http://localhost:${PORT}/cavity             ║`);
  console.log(`  ║   - 浇口监测: http://localhost:${PORT}/gate               ║`);
  console.log(`  ║   - 冷却监测: http://localhost:${PORT}/cooling            ║`);
  console.log(`  ╠══════════════════════════════════════════════════════════╣`);
  console.log(`  ║   API端点:                                                ║`);
  console.log(`  ║   - GET  /api/materials          材料列表                ║`);
  console.log(`  ║   - POST /api/materials          添加材料                ║`);
  console.log(`  ║   - GET  /api/archives/list      归档列表                ║`);
  console.log(`  ║   - POST /api/archives/force-rotate 强制轮转            ║`);
  console.log(`  ╚══════════════════════════════════════════════════════════╝\n`);

  const stats = materialLibrary.getStatistics();
  console.log(`[MaterialLibrary] ${stats.totalMaterials} materials loaded, ${stats.pendingApprovals} pending approvals`);
});

process.on('SIGTERM', () => {
  console.log('[MainApp] Shutting down...');
  materialLibrary.close();
  server.close(() => {
    process.exit(0);
  });
});

module.exports = app;
