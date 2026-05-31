const Database = require('better-sqlite3');
const path = require('path');

class MaterialLibraryManager {
  constructor(options = {}) {
    this.dbPath = options.dbPath || path.join(__dirname, '../../material_library.db');
    this.db = new Database(this.dbPath);
    this.initDatabase();
  }

  initDatabase() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS materials (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL,
        description TEXT,
        supplier TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS material_properties (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        material_id INTEGER NOT NULL,
        property_name TEXT NOT NULL,
        property_value REAL NOT NULL,
        temperature REAL,
        unit TEXT,
        FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS material_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        material_id INTEGER NOT NULL,
        version TEXT NOT NULL,
        status TEXT DEFAULT 'draft',
        approved_by TEXT,
        approved_at DATETIME,
        created_by TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS material_validations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        material_id INTEGER NOT NULL,
        validation_type TEXT NOT NULL,
        test_data TEXT,
        result TEXT,
        passed BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_materials_category ON materials(category);
      CREATE INDEX IF NOT EXISTS idx_material_properties_name ON material_properties(property_name);
    `);

    this.initializeDefaultMaterials();
  }

  initializeDefaultMaterials() {
    const count = this.db.prepare('SELECT COUNT(*) as count FROM materials').get();
    
    if (count.count === 0) {
      const defaultMaterials = [
        {
          name: 'H13 Tool Steel',
          category: 'hot_work_steel',
          description: '通用热作模具钢，适用于压铸模具',
          supplier: 'Standard Supplier',
          properties: {
            elasticModulus: { value: 210e9, unit: 'Pa', temp: 25 },
            poissonRatio: { value: 0.3, unit: null, temp: null },
            thermalExpansionCoeff: { value: 12e-6, unit: '1/K', temp: 25 },
            yieldStrength: { value: 800e6, unit: 'Pa', temp: 25 },
            ultimateTensileStrength: { value: 1000e6, unit: 'Pa', temp: 25 },
            thermalConductivity: { value: 35, unit: 'W/(m·K)', temp: 25 },
            specificHeat: { value: 470, unit: 'J/(kg·K)', temp: 25 },
            density: { value: 7850, unit: 'kg/m³', temp: null },
            hardness: { value: 48, unit: 'HRC', temp: null }
          }
        },
        {
          name: 'H11 Tool Steel',
          category: 'hot_work_steel',
          description: '改良型热作模具钢，韧性更好',
          supplier: 'Standard Supplier',
          properties: {
            elasticModulus: { value: 215e9, unit: 'Pa', temp: 25 },
            poissonRatio: { value: 0.29, unit: null, temp: null },
            thermalExpansionCoeff: { value: 11.5e-6, unit: '1/K', temp: 25 },
            yieldStrength: { value: 750e6, unit: 'Pa', temp: 25 },
            ultimateTensileStrength: { value: 950e6, unit: 'Pa', temp: 25 },
            thermalConductivity: { value: 38, unit: 'W/(m·K)', temp: 25 },
            specificHeat: { value: 460, unit: 'J/(kg·K)', temp: 25 },
            density: { value: 7800, unit: 'kg/m³', temp: null },
            hardness: { value: 46, unit: 'HRC', temp: null }
          }
        },
        {
          name: '1.2344 (X40CrMoV5-1)',
          category: 'hot_work_steel',
          description: '欧洲标准热作模具钢',
          supplier: 'European Steel Co.',
          properties: {
            elasticModulus: { value: 210e9, unit: 'Pa', temp: 25 },
            poissonRatio: { value: 0.3, unit: null, temp: null },
            thermalExpansionCoeff: { value: 11.8e-6, unit: '1/K', temp: 25 },
            yieldStrength: { value: 820e6, unit: 'Pa', temp: 25 },
            ultimateTensileStrength: { value: 1020e6, unit: 'Pa', temp: 25 },
            thermalConductivity: { value: 36, unit: 'W/(m·K)', temp: 25 },
            specificHeat: { value: 475, unit: 'J/(kg·K)', temp: 25 },
            density: { value: 7850, unit: 'kg/m³', temp: null },
            hardness: { value: 50, unit: 'HRC', temp: null }
          }
        }
      ];

      const insertMaterial = this.db.prepare(`
        INSERT INTO materials (name, category, description, supplier)
        VALUES (?, ?, ?, ?)
      `);

      const insertProperty = this.db.prepare(`
        INSERT INTO material_properties (material_id, property_name, property_value, temperature, unit)
        VALUES (?, ?, ?, ?, ?)
      `);

      const insertVersion = this.db.prepare(`
        INSERT INTO material_versions (material_id, version, status, created_by)
        VALUES (?, ?, 'approved', 'system')
      `);

      for (const material of defaultMaterials) {
        const result = insertMaterial.run(
          material.name,
          material.category,
          material.description,
          material.supplier
        );

        const materialId = result.lastInsertRowid;

        for (const [propName, propData] of Object.entries(material.properties)) {
          insertProperty.run(
            materialId,
            propName,
            propData.value,
            propData.temp,
            propData.unit
          );
        }

        insertVersion.run(materialId, '1.0.0');
      }

      console.log('[MaterialLibrary] Initialized with default materials');
    }
  }

  addMaterial(materialData, createdBy = 'admin') {
    const { name, category, description, supplier, properties } = materialData;

    const existing = this.db.prepare('SELECT id FROM materials WHERE name = ?').get(name);
    if (existing) {
      throw new Error(`Material ${name} already exists`);
    }

    const transaction = this.db.transaction(() => {
      const insertMaterial = this.db.prepare(`
        INSERT INTO materials (name, category, description, supplier)
        VALUES (?, ?, ?, ?)
      `);

      const insertProperty = this.db.prepare(`
        INSERT INTO material_properties (material_id, property_name, property_value, temperature, unit)
        VALUES (?, ?, ?, ?, ?)
      `);

      const insertVersion = this.db.prepare(`
        INSERT INTO material_versions (material_id, version, status, created_by)
        VALUES (?, ?, 'draft', ?)
      `);

      const result = insertMaterial.run(name, category, description || '', supplier || '');
      const materialId = result.lastInsertRowid;

      if (properties) {
        for (const [propName, propData] of Object.entries(properties)) {
          insertProperty.run(
            materialId,
            propName,
            propData.value,
            propData.temp || null,
            propData.unit || null
          );
        }
      }

      insertVersion.run(materialId, '0.1.0', createdBy);

      return materialId;
    });

    return transaction();
  }

  getMaterial(id) {
    const material = this.db.prepare(`
      SELECT * FROM materials WHERE id = ?
    `).get(id);

    if (!material) return null;

    const properties = this.db.prepare(`
      SELECT * FROM material_properties WHERE material_id = ?
    `).all(id);

    const versions = this.db.prepare(`
      SELECT * FROM material_versions WHERE material_id = ? ORDER BY created_at DESC
    `).all(id);

    const validations = this.db.prepare(`
      SELECT * FROM material_validations WHERE material_id = ? ORDER BY created_at DESC
    `).all(id);

    return {
      ...material,
      properties,
      versions,
      validations
    };
  }

  getMaterialByName(name) {
    const material = this.db.prepare('SELECT * FROM materials WHERE name = ?').get(name);
    if (!material) return null;
    return this.getMaterial(material.id);
  }

  getAllMaterials(filters = {}) {
    let query = 'SELECT * FROM materials WHERE 1=1';
    const params = [];

    if (filters.category) {
      query += ' AND category = ?';
      params.push(filters.category);
    }

    if (filters.search) {
      query += ' AND (name LIKE ? OR description LIKE ?)';
      params.push(`%${filters.search}%`, `%${filters.search}%`);
    }

    query += ' ORDER BY name ASC';

    if (filters.limit) {
      query += ' LIMIT ?';
      params.push(filters.limit);
    }

    if (filters.offset) {
      query += ' OFFSET ?';
      params.push(filters.offset);
    }

    const materials = this.db.prepare(query).all(...params);

    return materials.map(m => ({
      id: m.id,
      name: m.name,
      category: m.category,
      description: m.description,
      supplier: m.supplier,
      created_at: m.created_at
    }));
  }

  updateMaterial(id, updateData, updatedBy = 'admin') {
    const { name, category, description, supplier } = updateData;

    const updates = [];
    const params = [];

    if (name) {
      updates.push('name = ?');
      params.push(name);
    }
    if (category) {
      updates.push('category = ?');
      params.push(category);
    }
    if (description !== undefined) {
      updates.push('description = ?');
      params.push(description);
    }
    if (supplier !== undefined) {
      updates.push('supplier = ?');
      params.push(supplier);
    }

    if (updates.length > 0) {
      updates.push("updated_at = CURRENT_TIMESTAMP");
      params.push(id);

      this.db.prepare(`
        UPDATE materials SET ${updates.join(', ')} WHERE id = ?
      `).run(...params);
    }

    return this.getMaterial(id);
  }

  deleteMaterial(id) {
    return this.db.prepare('DELETE FROM materials WHERE id = ?').run(id);
  }

  addMaterialProperty(materialId, propertyName, propertyValue, temperature, unit) {
    return this.db.prepare(`
      INSERT INTO material_properties (material_id, property_name, property_value, temperature, unit)
      VALUES (?, ?, ?, ?, ?)
    `).run(materialId, propertyName, propertyValue, temperature || null, unit || null);
  }

  updateMaterialProperty(propertyId, propertyValue) {
    return this.db.prepare(`
      UPDATE material_properties SET property_value = ? WHERE id = ?
    `).run(propertyValue, propertyId);
  }

  deleteMaterialProperty(propertyId) {
    return this.db.prepare('DELETE FROM material_properties WHERE id = ?').run(propertyId);
  }

  createVersion(materialId, version, createdBy) {
    return this.db.prepare(`
      INSERT INTO material_versions (material_id, version, status, created_by)
      VALUES (?, ?, 'draft', ?)
    `).run(materialId, version, createdBy);
  }

  approveVersion(versionId, approvedBy) {
    return this.db.prepare(`
      UPDATE material_versions 
      SET status = 'approved', approved_by = ?, approved_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(approvedBy, versionId);
  }

  rejectVersion(versionId) {
    return this.db.prepare(`
      UPDATE material_versions SET status = 'rejected' WHERE id = ?
    `).run(versionId);
  }

  addValidation(materialId, validationType, testData, result, passed) {
    return this.db.prepare(`
      INSERT INTO material_validations (material_id, validation_type, test_data, result, passed)
      VALUES (?, ?, ?, ?, ?)
    `).run(materialId, validationType, JSON.stringify(testData), result, passed ? 1 : 0);
  }

  getCategories() {
    return this.db.prepare(`
      SELECT DISTINCT category FROM materials ORDER BY category
    `).all().map(row => row.category);
  }

  getStatistics() {
    const totalMaterials = this.db.prepare('SELECT COUNT(*) as count FROM materials').get().count;
    const totalProperties = this.db.prepare('SELECT COUNT(*) as count FROM material_properties').get().count;
    
    const byCategory = this.db.prepare(`
      SELECT category, COUNT(*) as count 
      FROM materials 
      GROUP BY category
    `).all();

    const pendingApprovals = this.db.prepare(`
      SELECT COUNT(*) as count 
      FROM material_versions 
      WHERE status = 'draft'
    `).get().count;

    return {
      totalMaterials,
      totalProperties,
      byCategory,
      pendingApprovals
    };
  }

  exportMaterial(materialId) {
    const material = this.getMaterial(materialId);
    if (!material) return null;

    const exportData = {
      name: material.name,
      category: material.category,
      description: material.description,
      supplier: material.supplier,
      properties: {}
    };

    for (const prop of material.properties) {
      exportData.properties[prop.property_name] = {
        value: prop.property_value,
        unit: prop.unit,
        temperature: prop.temperature
      };
    }

    return exportData;
  }

  importMaterial(importData, createdBy = 'admin') {
    return this.addMaterial(importData, createdBy);
  }

  close() {
    this.db.close();
  }
}

module.exports = MaterialLibraryManager;
