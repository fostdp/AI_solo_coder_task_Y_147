#!/bin/bash

set -e

MATERIAL_LIBRARY_DB="material_library.db"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "${SCRIPT_DIR}")"

echo "========================================="
echo "  材料参数库管理脚本"
echo "  $(date)"
echo "========================================="

import_material() {
    local DATA_FILE="$1"
    local CREATED_BY="${2:-jenkins}"
    
    if [ -z "${DATA_FILE}" ]; then
        echo "错误: 需要指定数据文件路径"
        echo "用法: $0 import <data_file.json> [created_by]"
        exit 1
    fi
    
    if [ ! -f "${DATA_FILE}" ]; then
        echo "错误: 文件不存在: ${DATA_FILE}"
        exit 1
    fi
    
    echo "导入材料参数: ${DATA_FILE}"
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const MaterialLibraryManager = require('./src/MaterialLibraryManager');
        const fs = require('fs');
        const path = require('path');
        
        const library = new MaterialLibraryManager({
            dbPath: path.join(__dirname, '../../${MATERIAL_LIBRARY_DB}')
        });
        
        const importData = JSON.parse(fs.readFileSync('${DATA_FILE}', 'utf8'));
        const materialId = library.importMaterial(importData, '${CREATED_BY}');
        
        console.log('✓ 材料导入成功');
        console.log('  材料ID:', materialId);
        console.log('  材料名称:', importData.name);
        console.log('  材料类别:', importData.category);
        
        library.close();
    "
}

export_material() {
    local MATERIAL_ID="$1"
    local OUTPUT_FILE="$2"
    
    if [ -z "${MATERIAL_ID}" ]; then
        echo "错误: 需要指定材料ID"
        echo "用法: $0 export <material_id> [output_file.json]"
        exit 1
    fi
    
    echo "导出材料参数，ID: ${MATERIAL_ID}"
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const MaterialLibraryManager = require('./src/MaterialLibraryManager');
        const fs = require('fs');
        const path = require('path');
        
        const library = new MaterialLibraryManager({
            dbPath: path.join(__dirname, '../../${MATERIAL_LIBRARY_DB}')
        });
        
        const exportData = library.exportMaterial(${MATERIAL_ID});
        
        if (exportData) {
            const outputFile = '${OUTPUT_FILE}' || \`\${exportData.name.replace(/\\s+/g, '_')}.json\`;
            fs.writeFileSync(outputFile, JSON.stringify(exportData, null, 2));
            console.log('✓ 材料导出成功');
            console.log('  输出文件:', outputFile);
        } else {
            console.log('错误: 材料不存在，ID:', ${MATERIAL_ID});
        }
        
        library.close();
    "
}

list_materials() {
    echo "材料列表:"
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const MaterialLibraryManager = require('./src/MaterialLibraryManager');
        const path = require('path');
        
        const library = new MaterialLibraryManager({
            dbPath: path.join(__dirname, '../../${MATERIAL_LIBRARY_DB}')
        });
        
        const materials = library.getAllMaterials();
        
        console.log('');
        console.log('ID  | 名称  | 类别  | 创建时间');
        console.log('----|-------|-------|----------');
        
        materials.forEach(m => {
            console.log(\`\${m.id.toString().padStart(3)} | \${m.name.padEnd(20)} | \${m.category.padEnd(15)} | \${m.created_at}\`);
        });
        
        console.log('');
        console.log('总计:', materials.length, '种材料');
        
        library.close();
    "
}

show_statistics() {
    echo "材料库统计信息:"
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const MaterialLibraryManager = require('./src/MaterialLibraryManager');
        const path = require('path');
        
        const library = new MaterialLibraryManager({
            dbPath: path.join(__dirname, '../../${MATERIAL_LIBRARY_DB}')
        });
        
        const stats = library.getStatistics();
        
        console.log('');
        console.log('总材料数:', stats.totalMaterials);
        console.log('总属性数:', stats.totalProperties);
        console.log('待审批版本:', stats.pendingApprovals);
        console.log('');
        
        console.log('按类别统计:');
        stats.byCategory.forEach(c => {
            console.log('  -', c.category, ':', c.count, '种');
        });
        
        library.close();
    "
}

validate_material() {
    local MATERIAL_ID="$1"
    local VALIDATION_TYPE="$2"
    
    if [ -z "${MATERIAL_ID}" ] || [ -z "${VALIDATION_TYPE}" ]; then
        echo "错误: 需要指定材料ID和验证类型"
        echo "用法: $0 validate <material_id> <validation_type>"
        exit 1
    fi
    
    echo "验证材料，ID: ${MATERIAL_ID}, 类型: ${VALIDATION_TYPE}"
    
    cd "${PROJECT_DIR}/micro-frontends/main-app"
    
    node -e "
        const MaterialLibraryManager = require('./src/MaterialLibraryManager');
        const path = require('path');
        
        const library = new MaterialLibraryManager({
            dbPath: path.join(__dirname, '../../${MATERIAL_LIBRARY_DB}')
        });
        
        const material = library.getMaterial(${MATERIAL_ID});
        
        if (!material) {
            console.log('错误: 材料不存在');
            process.exit(1);
        }
        
        console.log('材料名称:', material.name);
        console.log('属性数量:', material.properties.length);
        console.log('版本数量:', material.versions.length);
        
        const requiredProps = [
            'elasticModulus',
            'yieldStrength',
            'thermalExpansionCoeff',
            'thermalConductivity',
            'specificHeat',
            'density'
        ];
        
        const propNames = material.properties.map(p => p.property_name);
        const missingProps = requiredProps.filter(p => !propNames.includes(p));
        
        if (missingProps.length > 0) {
            console.log('警告: 缺少必需属性:', missingProps.join(', '));
        } else {
            console.log('✓ 所有必需属性已存在');
        }
        
        library.close();
    "
}

case "${1}" in
    import)
        import_material "${2}" "${3}"
        ;;
    export)
        export_material "${2}" "${3}"
        ;;
    list)
        list_materials
        ;;
    stats)
        show_statistics
        ;;
    validate)
        validate_material "${2}" "${3}"
        ;;
    *)
        echo "材料参数库管理脚本"
        echo ""
        echo "用法:"
        echo "  $0 import <data_file.json> [created_by]  导入材料参数"
        echo "  $0 export <material_id> [output_file]    导出材料参数"
        echo "  $0 list                                 列出所有材料"
        echo "  $0 stats                                显示统计信息"
        echo "  $0 validate <material_id> <type>        验证材料参数"
        echo ""
        echo "示例:"
        echo "  $0 import H13_Steel.json jenkins"
        echo "  $0 export 1 H13_Export.json"
        echo "  $0 list"
        echo "  $0 stats"
        echo "  $0 validate 1 thermal_properties"
        exit 1
        ;;
esac

echo ""
echo "========================================="
echo "  操作完成"
echo "  $(date)"
echo "========================================="
