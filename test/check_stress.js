const fs = require('fs');
const path = require('path');

const outFile = fs.createWriteStream(path.join(__dirname, 'check_stress.log'));
const origLog = console.log;
console.log = function(...args) {
  outFile.write(args.join(' ') + '\n');
};

eval(fs.readFileSync(path.join(__dirname, '../public/js/thermalModel.js'), 'utf8'));
eval(fs.readFileSync(path.join(__dirname, '../public/js/stressModel.js'), 'utf8'));

console.log('=== 检查应力计算 ===\n');

const thermal = new ThermalModel(40, 30);
thermal.setParams({ moldInitTemp: 150, pouringTemp: 720 });

const stress = new StressModel(thermal);

console.log('材料属性:');
console.log('  弹性模量:', stress.materialProps.elasticModulus, 'Pa');
console.log('  屈服强度:', stress.materialProps.yieldStrength, 'Pa');
console.log('  热膨胀系数:', stress.materialProps.thermalExpansionCoeff, '/°C');

console.log('\n初始maxStress:', stress.maxStress);
console.log('初始minStress:', stress.minStress);

thermal.startCasting();
thermal.update();

const info = stress.calculateStress(0.05, true);
console.log('\n第一次计算后:');
console.log('  maxStress:', info.maxStress, 'MPa');
console.log('  minStress:', info.minStress, 'MPa');
console.log('  内部maxStress:', stress.maxStress);
console.log('  内部minStress:', stress.minStress);

console.log('\n检查屈服强度函数:');
console.log('  200°C:', stress.getYieldStrengthAtTemp(200) / 1e6, 'MPa');
console.log('  400°C:', stress.getYieldStrengthAtTemp(400) / 1e6, 'MPa');
console.log('  600°C:', stress.getYieldStrengthAtTemp(600) / 1e6, 'MPa');

outFile.end();
process.exit(0);
