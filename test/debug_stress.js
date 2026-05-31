const fs = require('fs');
const path = require('path');

eval(fs.readFileSync(path.join(__dirname, '../public/js/thermalModel.js'), 'utf8'));
eval(fs.readFileSync(path.join(__dirname, '../public/js/stressModel.js'), 'utf8'));

function debug() {
  console.log('=== 调试应力计算 ===\n');

  const thermal = new ThermalModel(40, 30);
  thermal.setParams({ moldInitTemp: 150, pouringTemp: 720 });

  const stress = new StressModel(thermal);

  console.log('材料属性:');
  console.log('  弹性模量:', stress.materialProps.elasticModulus, 'Pa');
  console.log('  热膨胀系数:', stress.materialProps.thermalExpansionCoeff, '/°C');
  console.log('  屈服强度:', stress.materialProps.yieldStrength, 'Pa');
  console.log('');

  thermal.startCasting();

  let maxS = -Infinity;
  let minS = Infinity;

  for (let i = 0; i < 50; i++) {
    thermal.update();
    const info = stress.calculateStress(0.05, false);
    maxS = Math.max(maxS, info.maxStress);
    minS = Math.min(minS, info.minStress);

    if (i % 10 === 0) {
      console.log(`  步骤${i}: max=${info.maxStress.toFixed(1)} MPa, min=${info.minStress.toFixed(1)} MPa`);
    }
  }

  console.log('');
  console.log('最终结果:');
  console.log(`  maxStress: ${maxS.toFixed(1)} MPa`);
  console.log(`  minStress: ${minS.toFixed(1)} MPa`);
  console.log(`  应力幅: ${((maxS - minS) / 2).toFixed(1)} MPa`);
}

debug();
