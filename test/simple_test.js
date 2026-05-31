const fs = require('fs');
const path = require('path');

eval(fs.readFileSync(path.join(__dirname, '../public/js/thermalModel.js'), 'utf8'));
eval(fs.readFileSync(path.join(__dirname, '../public/js/stressModel.js'), 'utf8'));

console.log('=== 简单测试 ===\n');

const thermal = new ThermalModel(40, 30);
thermal.setParams({ moldInitTemp: 150, pouringTemp: 720 });

const stress = new StressModel(thermal);

console.log('初始maxStress:', stress.maxStress);
console.log('初始minStress:', stress.minStress);
console.log('cellSize:', thermal.cellSize);

thermal.startCasting();
thermal.update();

const info = stress.calculateStress(0.05, true);
console.log('\n第一次计算后:');
console.log('  maxStress:', info.maxStress, 'MPa');
console.log('  minStress:', info.minStress, 'MPa');
console.log('  内部maxStress:', stress.maxStress);
console.log('  内部minStress:', stress.minStress);
console.log('  屈服强度示例(500°C):', stress.getYieldStrengthAtTemp(500));
