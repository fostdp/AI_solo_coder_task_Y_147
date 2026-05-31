const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const path = require('path');

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function groupCracksByLocation(cracks) {
  const groups = {
    '左上圆角': 0,
    '左下圆角': 0,
    '右上圆角': 0,
    '右下圆角': 0,
    '中部圆角': 0,
    '其他位置': 0
  };
  
  cracks.forEach(crack => {
    const x = crack.x;
    const y = crack.y;
    
    if (x < 35 && y < 25) {
      groups['左上圆角']++;
    } else if (x < 35 && y > 35) {
      groups['左下圆角']++;
    } else if (x > 45 && y < 25) {
      groups['右上圆角']++;
    } else if (x > 45 && y > 35) {
      groups['右下圆角']++;
    } else if (x >= 35 && x <= 45 && y >= 25 && y <= 35) {
      groups['中部圆角']++;
    } else {
      groups['其他位置']++;
    }
  });
  
  return groups;
}

function generateMaintenanceRecommendation(cracks, remainingLife) {
  const criticalCount = cracks.filter(c => c.severity >= 0.8).length;
  const highCount = cracks.filter(c => c.severity >= 0.6 && c.severity < 0.8).length;
  
  if (criticalCount >= 3 || remainingLife <= 100) {
    return {
      priority: '紧急',
      action: '立即停机检修',
      description: '模具存在多处严重裂纹，建议立即更换模具或进行全面修复',
      estimated_downtime: '24-48小时',
      recommended_next_inspection: '0次循环'
    };
  } else if (criticalCount >= 1 || highCount >= 3 || remainingLife <= 500) {
    return {
      priority: '高',
      action: '计划内维修',
      description: '存在高危裂纹，建议在500次循环内安排模具修复或更换',
      estimated_downtime: '8-16小时',
      recommended_next_inspection: '100次循环'
    };
  } else if (highCount >= 1 || remainingLife <= 2000) {
    return {
      priority: '中',
      action: '加强监测',
      description: '存在早期裂纹，需加强监控并准备备件',
      estimated_downtime: '无需停机',
      recommended_next_inspection: '500次循环'
    };
  } else {
    return {
      priority: '低',
      action: '正常维护',
      description: '模具状态良好，按正常周期维护即可',
      estimated_downtime: '无需停机',
      recommended_next_inspection: '2000次循环'
    };
  }
}

let db;

async function initDatabase() {
  db = await open({
    filename: 'die_casting.db',
    driver: sqlite3.Database
  });

  await db.exec(`
    CREATE TABLE IF NOT EXISTS process_params (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      pouring_temperature REAL NOT NULL,
      cooling_time REAL NOT NULL,
      mold_initial_temp REAL DEFAULT 200,
      ejection_temp REAL DEFAULT 300,
      cycle_count INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS life_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      param_id INTEGER NOT NULL,
      cycle_number INTEGER NOT NULL,
      max_temperature REAL NOT NULL,
      min_temperature REAL NOT NULL,
      max_stress REAL NOT NULL,
      min_stress REAL NOT NULL,
      fatigue_damage REAL NOT NULL,
      remaining_life INTEGER NOT NULL,
      crack_locations TEXT,
      temperature_field TEXT,
      stress_field TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (param_id) REFERENCES process_params(id)
    );
  `);

  console.log('数据库初始化完成');
}

app.get('/api/params', async (req, res) => {
  try {
    const rows = await db.all('SELECT * FROM process_params ORDER BY created_at DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/params', async (req, res) => {
  try {
    const { name, pouring_temperature, cooling_time, mold_initial_temp, ejection_temp, cycle_count } = req.body;
    const result = await db.run(`
      INSERT INTO process_params (name, pouring_temperature, cooling_time, mold_initial_temp, ejection_temp, cycle_count)
      VALUES (?, ?, ?, ?, ?, ?)
    `, name, pouring_temperature, cooling_time, mold_initial_temp || 200, ejection_temp || 300, cycle_count || 0);
    res.json({ id: result.lastID, ...req.body });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/params/:id', async (req, res) => {
  try {
    const row = await db.get('SELECT * FROM process_params WHERE id = ?', req.params.id);
    if (row) {
      res.json(row);
    } else {
      res.status(404).json({ error: '参数记录不存在' });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/params/:id', async (req, res) => {
  try {
    const { name, pouring_temperature, cooling_time, mold_initial_temp, ejection_temp, cycle_count } = req.body;
    const result = await db.run(`
      UPDATE process_params 
      SET name = ?, pouring_temperature = ?, cooling_time = ?, mold_initial_temp = ?, ejection_temp = ?, cycle_count = ?
      WHERE id = ?
    `, name, pouring_temperature, cooling_time, mold_initial_temp || 200, ejection_temp || 300, cycle_count || 0, req.params.id);
    if (result.changes > 0) {
      res.json({ id: req.params.id, ...req.body });
    } else {
      res.status(404).json({ error: '参数记录不存在' });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/params/:id', async (req, res) => {
  try {
    await db.run('DELETE FROM life_snapshots WHERE param_id = ?', req.params.id);
    const result = await db.run('DELETE FROM process_params WHERE id = ?', req.params.id);
    if (result.changes > 0) {
      res.json({ message: '删除成功' });
    } else {
      res.status(404).json({ error: '参数记录不存在' });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/params/:id/snapshots', async (req, res) => {
  try {
    const rows = await db.all(`
      SELECT * FROM life_snapshots 
      WHERE param_id = ? 
      ORDER BY cycle_number DESC
    `, req.params.id);
    rows.forEach(row => {
      if (row.crack_locations) row.crack_locations = JSON.parse(row.crack_locations);
      if (row.temperature_field) row.temperature_field = JSON.parse(row.temperature_field);
      if (row.stress_field) row.stress_field = JSON.parse(row.stress_field);
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/params/:id/snapshots', async (req, res) => {
  try {
    const { cycle_number, max_temperature, min_temperature, max_stress, min_stress, fatigue_damage, remaining_life, crack_locations, temperature_field, stress_field } = req.body;
    const result = await db.run(`
      INSERT INTO life_snapshots (param_id, cycle_number, max_temperature, min_temperature, max_stress, min_stress, fatigue_damage, remaining_life, crack_locations, temperature_field, stress_field)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      req.params.id, 
      cycle_number, 
      max_temperature, 
      min_temperature, 
      max_stress, 
      min_stress, 
      fatigue_damage, 
      remaining_life,
      JSON.stringify(crack_locations || []),
      JSON.stringify(temperature_field || []),
      JSON.stringify(stress_field || [])
    );
    res.json({ id: result.lastID, ...req.body });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/snapshots/latest', async (req, res) => {
  try {
    const row = await db.get(`
      SELECT ls.*, pp.name as param_name 
      FROM life_snapshots ls
      JOIN process_params pp ON ls.param_id = pp.id
      ORDER BY ls.created_at DESC
      LIMIT 1
    `);
    if (row) {
      if (row.crack_locations) row.crack_locations = JSON.parse(row.crack_locations);
      if (row.temperature_field) row.temperature_field = JSON.parse(row.temperature_field);
      if (row.stress_field) row.stress_field = JSON.parse(row.stress_field);
      res.json(row);
    } else {
      res.json(null);
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/snapshots/:id/cracks', async (req, res) => {
  try {
    const row = await db.get('SELECT crack_locations, cycle_number, remaining_life FROM life_snapshots WHERE id = ?', req.params.id);
    if (!row) {
      return res.status(404).json({ error: '快照不存在' });
    }
    
    const cracks = row.crack_locations ? JSON.parse(row.crack_locations) : [];
    
    const analysis = {
      snapshot_id: req.params.id,
      cycle_number: row.cycle_number,
      remaining_life: row.remaining_life,
      total_cracks: cracks.length,
      critical_cracks: cracks.filter(c => c.severity >= 0.8).length,
      high_risk_cracks: cracks.filter(c => c.severity >= 0.6 && c.severity < 0.8).length,
      cracks_by_location: groupCracksByLocation(cracks),
      maintenance_recommendation: generateMaintenanceRecommendation(cracks, row.remaining_life),
      cracks: cracks
    };
    
    res.json(analysis);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/snapshots/:id/stress/hotspots', async (req, res) => {
  try {
    const threshold = parseFloat(req.query.threshold) || 300;
    
    const row = await db.get('SELECT stress_field, cycle_number, max_stress, min_stress FROM life_snapshots WHERE id = ?', req.params.id);
    if (!row) {
      return res.status(404).json({ error: '快照不存在' });
    }
    
    const stressField = row.stress_field ? JSON.parse(row.stress_field) : [];
    const hotspots = [];
    
    for (let y = 0; y < stressField.length; y++) {
      for (let x = 0; x < (stressField[y] || []).length; x++) {
        const stress = Math.abs(stressField[y][x]) / 1e6;
        if (stress >= threshold) {
          hotspots.push({
            x, y,
            stress_mpa: stress,
            risk_level: stress >= 500 ? 'critical' : (stress >= 400 ? 'high' : 'medium')
          });
        }
      }
    }
    
    hotspots.sort((a, b) => b.stress_mpa - a.stress_mpa);
    
    res.json({
      snapshot_id: req.params.id,
      cycle_number: row.cycle_number,
      max_stress_mpa: row.max_stress,
      min_stress_mpa: row.min_stress,
      threshold_mpa: threshold,
      hotspot_count: hotspots.length,
      top_hotspots: hotspots.slice(0, 20),
      all_hotspots: hotspots
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

initDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`\n========================================`);
    console.log(`压铸模具热疲劳寿命模拟系统`);
    console.log(`服务器运行在: http://localhost:${PORT}`);
    console.log(`========================================\n`);
  });
}).catch(err => {
  console.error('数据库初始化失败:', err);
});
