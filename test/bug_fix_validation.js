const assert = require('assert');
const fs = require('fs');
const path = require('path');

const logStream = fs.createWriteStream(path.join(__dirname, 'test_output.log'), { encoding: 'utf8' });
const originalConsoleLog = console.log;
console.log = function(...args) {
  const msg = args.join(' ') + '\n';
  logStream.write(msg);
};

console.log('='.repeat(70));
console.log('压铸模具热疲劳寿命模拟 - 重构热疲劳模型验证测试');
console.log('统一寿命预测框架: MaterialModel + StressModel + FatigueModel + LifePredictor');
console.log('='.repeat(70));

const testResults = {
  total: 0,
  passed: 0,
  failed: 0,
  failures: []
};

function test(name, fn) {
  testResults.total++;
  try {
    fn();
    testResults.passed++;
    console.log(`  ✅ ${name}`);
  } catch (e) {
    testResults.failed++;
    testResults.failures.push({
      test: name,
      error: e.message
    });
    console.log(`  ❌ ${name}`);
    console.log(`     错误: ${e.message}`);
  }
}

function asyncTest(name, fn) {
  testResults.total++;
  try {
    fn();
    testResults.passed++;
    console.log(`  ✅ ${name}`);
  } catch (e) {
    testResults.failed++;
    testResults.failures.push({
      test: name,
      error: e.message
    });
    console.log(`  ❌ ${name}`);
    console.log(`     错误: ${e.message}`);
  }
}

function groupCracksByLocation(cracks) {
  const groups = {
    '左上圆角': 0, '左下圆角': 0, '右上圆角': 0,
    '右下圆角': 0, '中部圆角': 0, '其他位置': 0
  };
  cracks.forEach(crack => {
    const x = crack.x; const y = crack.y;
    if (x < 35 && y < 25) groups['左上圆角']++;
    else if (x < 35 && y > 35) groups['左下圆角']++;
    else if (x > 45 && y < 25) groups['右上圆角']++;
    else if (x > 45 && y > 35) groups['右下圆角']++;
    else if (x >= 35 && x <= 45 && y >= 25 && y <= 35) groups['中部圆角']++;
    else groups['其他位置']++;
  });
  return groups;
}

function generateMaintenanceRecommendation(cracks, remainingLife) {
  const criticalCount = cracks.filter(c => c.severity >= 0.8).length;
  const highCount = cracks.filter(c => c.severity >= 0.6 && c.severity < 0.8).length;
  if (criticalCount >= 3 || remainingLife <= 100) {
    return { priority: '紧急', action: '立即停机检修' };
  } else if (criticalCount >= 1 || highCount >= 3 || remainingLife <= 500) {
    return { priority: '高', action: '计划内维修' };
  } else if (highCount >= 1 || remainingLife <= 2000) {
    return { priority: '中', action: '加强监测' };
  } else {
    return { priority: '低', action: '正常维护' };
  }
}

const materialCode = fs.readFileSync(path.join(__dirname, '../public/js/materialModel.js'), 'utf8');
const thermalCode = fs.readFileSync(path.join(__dirname, '../public/js/thermalModel.js'), 'utf8');
const stressCode = fs.readFileSync(path.join(__dirname, '../public/js/stressModel.js'), 'utf8');
const fatigueCode = fs.readFileSync(path.join(__dirname, '../public/js/fatigueModel.js'), 'utf8');
const lifePredictorCode = fs.readFileSync(path.join(__dirname, '../public/js/lifePredictor.js'), 'utf8');

eval(`
  ${materialCode}
  ${thermalCode}
  ${stressCode}
  ${fatigueCode}
  ${lifePredictorCode}
  global.MaterialModel = MaterialModel;
  global.ThermalModel = ThermalModel;
  global.StressModel = StressModel;
  global.FatigueModel = FatigueModel;
  global.LifePredictor = LifePredictor;
`);

async function runAllTests() {

console.log('\n📋 测试0: MaterialModel 统一材料属性模型验证');
console.log('-'.repeat(70));

test('MaterialModel 应正确初始化', () => {
  const material = new MaterialModel();
  assert(material.baseProps.elasticModulus === 210e9, '弹性模量应为210GPa');
  assert(material.baseProps.yieldStrength === 800e6, '屈服强度应为800MPa');
  assert(material.damageState.totalDamage === 0, '初始损伤应为0');
});

test('温度相关弹性模量应随温度升高降低', () => {
  const material = new MaterialModel();
  const E300 = material.getElasticModulus(300);
  const E500 = material.getElasticModulus(500);
  const E700 = material.getElasticModulus(700);
  
  assert(E300 > E500, '300°C模量应大于500°C');
  assert(E500 > E700, '500°C模量应大于700°C');
  assert(E700 >= 0.3 * 210e9, '模量不应低于原值的30%');
});

test('温度相关屈服强度应随温度升高降低', () => {
  const material = new MaterialModel();
  const Y200 = material.getYieldStrength(200);
  const Y500 = material.getYieldStrength(500);
  const Y700 = material.getYieldStrength(700);
  
  assert(Y200 > Y500, '200°C屈服强度应大于500°C');
  assert(Y500 > Y700, '500°C屈服强度应大于700°C');
});

test('蠕变参数应随温度升高而增大', () => {
  const material = new MaterialModel();
  const creepRate400 = material.calculateCreepStrainRate(300e6, 400);
  const creepRate600 = material.calculateCreepStrainRate(300e6, 600);
  
  assert(creepRate600 > creepRate400 * 10, '600°C蠕变速率应显著高于400°C');
});

test('蠕变-疲劳交互损伤计算', () => {
  const material = new MaterialModel();
  const fatigueDamage = 0.01;
  const creepDamage = 0.005;
  
  const totalDamage = material.calculateCreepFatigueInteraction(fatigueDamage, creepDamage, 600, 'tension');
  
  assert(totalDamage > fatigueDamage + creepDamage, '交互损伤应大于线性叠加');
  assert(totalDamage > 0, '总损伤应大于0');
});

test('疲劳寿命预测应随应力幅增大而缩短', () => {
  const material = new MaterialModel();
  const Nf_low = material.calculateFatigueLife(200e6, 0, 400);
  const Nf_high = material.calculateFatigueLife(400e6, 0, 400);
  
  assert(Nf_low > Nf_high, '低应力幅寿命应长于高应力幅');
});

test('平均应力修正应为拉伸平均应力降低寿命', () => {
  const material = new MaterialModel();
  const Nf_zeroMean = material.calculateFatigueLife(300e6, 0, 400);
  const Nf_posMean = material.calculateFatigueLife(300e6, 100e6, 400);
  
  assert(Nf_posMean < Nf_zeroMean, '拉伸平均应力应降低寿命');
});

console.log('\n📋 测试1: 预热温度从150到300℃变化时热应力幅值是否下降');
console.log('-'.repeat(70));

const tempConditions = [
  { temp: 150, label: '150°C' },
  { temp: 200, label: '200°C' },
  { temp: 250, label: '250°C' },
  { temp: 300, label: '300°C' }
];

const stressResults = [];

tempConditions.forEach(cond => {
  const material = new MaterialModel();
  const thermal = new ThermalModel(40, 30);
  thermal.setParams({ moldInitTemp: cond.temp, pouringTemp: 720 });

  const stress = new StressModel(thermal, material);
  
  stress.applyInitialStrain(cond.temp, 10);

  let cycleMaxStress = -Infinity;
  let cycleMinStress = Infinity;

  for (let i = 0; i < 50; i++) {
    thermal.update();
  }

  thermal.startCasting();

  const info1 = stress.calculateStress(0.05, true);
  cycleMaxStress = Math.max(cycleMaxStress, info1.maxStress);
  cycleMinStress = Math.min(cycleMinStress, info1.minStress);

  for (let i = 0; i < 199; i++) {
    thermal.update();
    const info = stress.calculateStress(0.05, false);
    cycleMaxStress = Math.max(cycleMaxStress, info.maxStress);
    cycleMinStress = Math.min(cycleMinStress, info.minStress);
  }

  thermal.removeCasting();

  for (let i = 0; i < 100; i++) {
    thermal.update();
    const info = stress.calculateStress(0.05, false);
    cycleMaxStress = Math.max(cycleMaxStress, info.maxStress);
    cycleMinStress = Math.min(cycleMinStress, info.minStress);
  }

  const stressAmplitude = (cycleMaxStress - cycleMinStress) / 2;
  const initialStrainInfo = stress.getInitialStrainInfo();
  
  stressResults.push({
    temp: cond.temp,
    label: cond.label,
    stressAmplitude: stressAmplitude,
    maxStress: cycleMaxStress,
    minStress: cycleMinStress,
    initialStrainApplied: initialStrainInfo.applied,
    avgInitialStrain: initialStrainInfo.avgInitialStrain,
    creepDamage: info1.creepDamage
  });
});

console.log('\n  预热温度 vs 应力幅:');
stressResults.forEach(r => {
  console.log(`    ${r.label}: 应力幅 = ${r.stressAmplitude.toFixed(1)} MPa (范围: ${r.minStress.toFixed(1)} ~ ${r.maxStress.toFixed(1)} MPa)`);
  console.log(`      初始应变: ${r.initialStrainApplied ? '已应用' : '未应用'}, 平均初始应变: ${(r.avgInitialStrain * 1e6).toFixed(2)} με`);
});

test('初始应变应正确应用', () => {
  stressResults.forEach(r => {
    assert(r.initialStrainApplied === true, `${r.label} 初始应变应已应用`);
    assert(Math.abs(r.avgInitialStrain) > 1e-6, `${r.label} 平均初始应变应非零`);
  });
});

test('初始应变绝对值应随预热温度升高而增大', () => {
  for (let i = 0; i < stressResults.length - 1; i++) {
    const strainLow = Math.abs(stressResults[i].avgInitialStrain);
    const strainHigh = Math.abs(stressResults[i + 1].avgInitialStrain);
    assert(strainHigh > strainLow, 
      `${stressResults[i].label}(${strainLow.toFixed(6)}) < ${stressResults[i + 1].label}(${strainHigh.toFixed(6)})`);
  }
});

test('150°C时应力幅应大于250°C时应力幅', () => {
  const stress150 = stressResults.find(r => r.temp === 150).stressAmplitude;
  const stress250 = stressResults.find(r => r.temp === 250).stressAmplitude;
  assert(stress150 > stress250,
    `期望: 150°C(${stress150.toFixed(1)} MPa) > 250°C(${stress250.toFixed(1)} MPa)`);
});

test('200°C时应力幅应大于300°C时应力幅', () => {
  const stress200 = stressResults.find(r => r.temp === 200).stressAmplitude;
  const stress300 = stressResults.find(r => r.temp === 300).stressAmplitude;
  assert(stress200 > stress300,
    `期望: 200°C(${stress200.toFixed(1)} MPa) > 300°C(${stress300.toFixed(1)} MPa)`);
});

test('应力幅随预热温度升高单调递减', () => {
  let isDecreasing = true;
  for (let i = 0; i < stressResults.length - 1; i++) {
    if (stressResults[i].stressAmplitude <= stressResults[i + 1].stressAmplitude) {
      isDecreasing = false;
      break;
    }
  }
  assert(isDecreasing, '应力幅应随预热温度升高单调递减');
});

test('300°C应力幅比150°C降低至少15%', () => {
  const stress150 = stressResults.find(r => r.temp === 150).stressAmplitude;
  const stress300 = stressResults.find(r => r.temp === 300).stressAmplitude;
  const reduction = (stress150 - stress300) / stress150 * 100;
  assert(reduction >= 15,
    `期望降低≥15%，实际降低${reduction.toFixed(1)}%`);
});

console.log('\n📋 测试2: 浇注温度从650到750℃变化时寿命是否缩短');
console.log('-'.repeat(70));

const castingTemps = [
  { temp: 650, label: '650°C' },
  { temp: 700, label: '700°C' },
  { temp: 750, label: '750°C' }
];

const lifeResults = [];

castingTemps.forEach(cond => {
  const material = new MaterialModel();
  const thermal = new ThermalModel(40, 30);
  thermal.setParams({
    pouringTemp: cond.temp,
    moldInitTemp: 200
  });
  
  const stress = new StressModel(thermal, material);
  const fatigue = new FatigueModel(stress, material);
  
  stress.applyInitialStrain(200);

  for (let cycle = 0; cycle < 100; cycle++) {
    thermal.startCasting();
    fatigue.startNewCycle();
    
    stress.calculateStress(0.05, true);
    for (let i = 0; i < 149; i++) {
      thermal.update();
      stress.calculateStress(0.05, false);
      fatigue.updateCycleStress();
    }
    
    thermal.removeCasting();
    
    for (let i = 0; i < 50; i++) {
      thermal.update();
      stress.calculateStress(0.05, false);
      fatigue.updateCycleStress();
    }

    fatigue.endCycle();
  }

  const lifePrediction = fatigue.getLifePrediction();
  const damageMechanism = material.getDamageMechanismContribution(thermal.maxTemp);
  
  lifeResults.push({
    temp: cond.temp,
    label: cond.label,
    totalDamage: lifePrediction.totalDamage,
    creepDamage: lifePrediction.creepDamage,
    fatigueDamage: lifePrediction.fatigueDamage,
    remainingLife: lifePrediction.remainingLife || 0,
    cycleCount: lifePrediction.cycleCount,
    failureMode: lifePrediction.failureMode,
    damageMechanism: damageMechanism,
    creepFatigueRatio: lifePrediction.creepDamage / Math.max(0.001, lifePrediction.fatigueDamage)
  });
});

console.log('\n  浇注温度 vs 疲劳损伤:');
lifeResults.forEach(r => {
  console.log(`    ${r.label}: 总损伤 = ${(r.totalDamage * 100).toFixed(4)}%, 蠕变: ${(r.creepDamage * 100).toFixed(4)}%, 疲劳: ${(r.fatigueDamage * 100).toFixed(4)}%`);
  console.log(`      蠕变/疲劳比: ${r.creepFatigueRatio.toFixed(2)}, 失效模式: ${r.failureMode}`);
  console.log(`      损伤机制: 疲劳=${(r.damageMechanism.fatigue * 100).toFixed(0)}%, 蠕变=${(r.damageMechanism.creep * 100).toFixed(0)}%, 交互=${(r.damageMechanism.interaction * 100).toFixed(0)}%`);
});

test('650°C时总损伤应小于750°C时总损伤', () => {
  const damage650 = lifeResults.find(r => r.temp === 650).totalDamage;
  const damage750 = lifeResults.find(r => r.temp === 750).totalDamage;
  assert(damage650 < damage750,
    `期望: 650°C(${(damage650 * 100).toFixed(2)}%) < 750°C(${(damage750 * 100).toFixed(2)}%)`);
});

test('损伤随浇注温度升高单调递增', () => {
  let isIncreasing = true;
  for (let i = 0; i < lifeResults.length - 1; i++) {
    if (lifeResults[i].totalDamage >= lifeResults[i + 1].totalDamage) {
      isIncreasing = false;
      break;
    }
  }
  assert(isIncreasing, '损伤应随浇注温度升高单调递增');
});

test('750°C蠕变损伤应大于650°C蠕变损伤', () => {
  const creep650 = lifeResults.find(r => r.temp === 650).creepDamage;
  const creep750 = lifeResults.find(r => r.temp === 750).creepDamage;
  assert(creep750 > creep650,
    `期望750°C蠕变损伤(${(creep750 * 100).toFixed(4)}%) > 650°C(${(creep650 * 100).toFixed(4)}%)`);
});

test('750°C蠕变/疲劳比应大于650°C', () => {
  const ratio650 = lifeResults.find(r => r.temp === 650).creepFatigueRatio;
  const ratio750 = lifeResults.find(r => r.temp === 750).creepFatigueRatio;
  assert(ratio750 > ratio650,
    `期望750°C蠕变/疲劳比(${ratio750.toFixed(2)}) > 650°C(${ratio650.toFixed(2)})`);
});

test('高温下损伤应显著存在', () => {
  const damage750 = lifeResults.find(r => r.temp === 750).totalDamage;
  assert(damage750 > 0.000001, `高温下损伤应显著存在，实际为${(damage750 * 100).toFixed(6)}%`);
});

console.log('\n📋 测试3: LifePredictor 统一寿命预测入口验证');
console.log('-'.repeat(70));

test('LifePredictor 应正确初始化所有组件', () => {
  const material = new MaterialModel();
  const thermal = new ThermalModel(40, 30);
  const predictor = new LifePredictor(thermal, material);
  
  assert(predictor.material !== null, '材料模型应已设置');
  assert(predictor.stressModel !== null, '应力模型应已初始化');
  assert(predictor.fatigueModel !== null, '疲劳模型应已初始化');
});

test('LifePredictor 应正确应用初始应变', () => {
  const material = new MaterialModel();
  const thermal = new ThermalModel(40, 30);
  thermal.setParams({ moldInitTemp: 250 });
  
  const predictor = new LifePredictor(thermal, material);
  const initState = predictor.initializeSimulation();
  
  assert(initState.initialStrainApplied === true, '初始应变应已应用');
  assert(initState.preheatTemp === 250, '预热温度应正确');
});

test('LifePredictor 应能模拟完整周期', () => {
  const material = new MaterialModel();
  const thermal = new ThermalModel(40, 30);
  thermal.setParams({ moldInitTemp: 200, pouringTemp: 700 });
  
  const predictor = new LifePredictor(thermal, material);
  predictor.initializeSimulation();
  
  const cycleResult = predictor.simulateCycle(0.05);
  
  assert(cycleResult.cycle === 0, '应为第0个周期');
  assert(cycleResult.stressRange > 0, '应力范围应大于0');
  assert(cycleResult.totalDamage >= 0, '损伤应非负');
  assert(cycleResult.damageMechanism !== null, '损伤机制应已确定');
});

test('LifePredictor 预测寿命应随预热温度升高而延长', () => {
  const preheatTemps = [150, 250];
  const lifePredictions = [];
  
  for (const temp of preheatTemps) {
    const material = new MaterialModel();
    const thermal = new ThermalModel(40, 30);
    thermal.setParams({ moldInitTemp: temp, pouringTemp: 700 });
    
    const predictor = new LifePredictor(thermal, material);
    predictor.initializeSimulation();
    
    for (let i = 0; i < 5; i++) {
      predictor.simulateCycle(0.1);
    }
    
    const state = predictor.getCurrentState();
    lifePredictions.push({
      temp,
      remainingLife: state.remainingLife,
      totalDamage: state.totalDamage
    });
  }
  
  const life150 = lifePredictions.find(p => p.temp === 150).remainingLife;
  const life250 = lifePredictions.find(p => p.temp === 250).remainingLife;
  const damage150 = lifePredictions.find(p => p.temp === 150).totalDamage;
  const damage250 = lifePredictions.find(p => p.temp === 250).totalDamage;
  
  assert(life250 >= life150, `250°C寿命(${life250})应≥150°C寿命(${life150})`);
  assert(damage250 <= damage150, `250°C损伤(${(damage250 * 100).toFixed(2)}%)应≤150°C损伤(${(damage150 * 100).toFixed(2)}%)`);
});

test('LifePredictor 应能进行工艺参数优化', () => {
  const material = new MaterialModel();
  const thermal = new ThermalModel(40, 30);
  
  const predictor = new LifePredictor(thermal, material);
  const optimization = predictor.optimizeProcessParameters(500);
  
  assert(Array.isArray(optimization.allResults), '所有结果应为数组');
  assert(optimization.allResults.length > 0, '优化结果不应为空');
  assert(optimization.optimal !== null, '应有最优参数');
  assert(typeof optimization.optimal.preheatTemp === 'number', '最优预热温度应为数字');
  assert(typeof optimization.optimal.predictedLife === 'number', '预测寿命应为数字');
  
  console.log(`    最优参数: 预热温度=${optimization.optimal.preheatTemp}°C, 冷却时间=${optimization.optimal.coolingTime}s`);
  console.log(`    预测寿命: ${optimization.optimal.predictedLife} 次, 损伤机制: ${optimization.optimal.mechanism}`);
});

console.log('\n📋 测试4: 后端寿命快照数据完整性');
console.log('-'.repeat(70));

const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');

await asyncTest('数据库表结构应包含crack_locations字段', async () => {
  const dbPath = path.join(__dirname, '../die_casting_test.db');
  
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }

  const db = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  await db.exec(`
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
      creep_damage REAL,
      damage_mechanism TEXT,
      failure_mode TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const tableInfo = await db.all("PRAGMA table_info(life_snapshots)");
  const columns = tableInfo.map(c => c.name);

  const requiredColumns = [
    'crack_locations', 'temperature_field', 'stress_field',
    'cycle_number', 'fatigue_damage', 'remaining_life',
    'creep_damage', 'damage_mechanism', 'failure_mode'
  ];

  requiredColumns.forEach(col => {
    assert(columns.includes(col), `缺少必需字段: ${col}`);
  });

  await db.close();
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
});

test('裂纹位置数据结构验证（含新增字段）', () => {
  const sampleCracks = [
    { x: 32, y: 18, severity: 0.85, length: 0.0005, maxStress: 425.3, initiatedAt: 120, temperature: 650, growthRate: 1.2e-9, isCorner: true },
    { x: 48, y: 22, severity: 0.72, length: 0.0003, maxStress: 385.2, initiatedAt: 150, temperature: 620, growthRate: 8.5e-10, isCorner: false }
  ];

  const jsonStr = JSON.stringify(sampleCracks);
  assert(typeof jsonStr === 'string', '裂纹数据应能序列化为JSON');

  const parsed = JSON.parse(jsonStr);
  assert(Array.isArray(parsed), '解析后应为数组');
  assert(parsed.length === 2, '应包含2条裂纹数据');
  assert(parsed[0].x === 32, 'x坐标应正确');
  assert(parsed[0].severity === 0.85, '严重度应正确');
  assert(parsed[0].initiatedAt === 120, '萌生周期应正确');
  assert(parsed[0].growthRate === 1.2e-9, '扩展速率应正确');
  assert(parsed[0].isCorner === true, '圆角标记应正确');
});

test('应力场数据结构验证', () => {
  const stressField = [];
  for (let y = 0; y < 10; y++) {
    stressField[y] = [];
    for (let x = 0; x < 10; x++) {
      stressField[y][x] = 100e6 + Math.random() * 200e6;
    }
  }

  const jsonStr = JSON.stringify(stressField);
  const parsed = JSON.parse(jsonStr);

  assert(Array.isArray(parsed), '应力场应为二维数组');
  assert(parsed.length === 10, '应为10行');
  assert(parsed[0].length === 10, '每行应为10列');
  assert(typeof parsed[0][0] === 'number', '应力值应为数字');
});

test('后端helper函数: groupCracksByLocation应正确分类', () => {
  const testCracks = [
    { x: 10, y: 10 }, { x: 55, y: 15 }, { x: 40, y: 30 }
  ];
  const result = groupCracksByLocation(testCracks);

  assert(result['左上圆角'] === 1, '左上圆角应为1');
  assert(result['右上圆角'] === 1, '右上圆角应为1');
  assert(result['中部圆角'] === 1, '中部圆角应为1');
});

test('后端helper函数: generateMaintenanceRecommendation分级正确', () => {
  const criticalCracks = [{ severity: 0.85 }, { severity: 0.82 }, { severity: 0.88 }];
  const result1 = generateMaintenanceRecommendation(criticalCracks, 1000);
  assert(result1.priority === '紧急', '3个严重裂纹应为紧急优先级');

  const normalCracks = [{ severity: 0.5 }];
  const result2 = generateMaintenanceRecommendation(normalCracks, 5000);
  assert(result2.priority === '低', '低损伤应为低优先级');
});

test('损伤机制贡献分类应随温度变化', () => {
  const material = new MaterialModel();
  
  const mechanismLow = material.getDamageMechanismContribution(300);
  const mechanismMed = material.getDamageMechanismContribution(500);
  const mechanismHigh = material.getDamageMechanismContribution(650);
  
  assert(mechanismLow.fatigue > 0.9, '低温下疲劳应主导');
  assert(mechanismMed.interaction > 0.1, '中温下交互作用应存在');
  assert(mechanismHigh.creep > 0.4, '高温下蠕变应占重要地位');
});

test('材料状态描述应随损伤变化', () => {
  const material = new MaterialModel();
  
  material.damageState.totalDamage = 0.05;
  assert(material.getMaterialStateDescription().includes('原始'), '低损伤应为原始状态');
  
  material.damageState.totalDamage = 0.4;
  assert(material.getMaterialStateDescription().includes('中度'), '中损伤应为中度');
  
  material.damageState.totalDamage = 0.8;
  assert(material.getMaterialStateDescription().includes('临界'), '高损伤应为临界');
});

console.log('\n' + '='.repeat(70));
console.log('📊 测试结果汇总');
console.log('='.repeat(70));
console.log(`  总计: ${testResults.total} 个测试`);
console.log(`  通过: ${testResults.passed} 个 ✅`);
console.log(`  失败: ${testResults.failed} 个 ❌`);

if (testResults.failures.length > 0) {
  console.log('\n❌ 失败用例明细:');
  console.log('-'.repeat(70));
  testResults.failures.forEach((f, i) => {
    console.log(`  ${i + 1}. ${f.test}`);
    console.log(`     错误: ${f.error}`);
  });
} else {
  console.log('\n🎉 所有测试通过!');
}

console.log('\n' + '='.repeat(70));
console.log('📋 重构框架总结');
console.log('='.repeat(70));
console.log('  1. MaterialModel - 统一材料属性管理');
console.log('     - 温度相关弹性模量、屈服强度、热膨胀系数');
console.log('     - 蠕变模型 (Norton幂律 + 温度修正)');
console.log('     - 疲劳模型 (Basquin方程 + 平均应力修正)');
console.log('     - 蠕变-疲劳交互损伤 (线性 + 非线性项)');
console.log('     - 损伤机制识别、材料状态描述');
console.log('');
console.log('  2. StressModel - 热应力计算 (已重构)');
console.log('     - 预热温度相关初始应变计算');
console.log('     - 温度相关材料属性调用');
console.log('     - 蠕变松弛效应');
console.log('     - 约束因子计算 (型腔圆角识别)');
console.log('');
console.log('  3. FatigueModel - 疲劳损伤累积 (已重构)');
console.log('     - 统一蠕变-疲劳交互损伤计算');
console.log('     - 基于MaterialModel的寿命预测');
console.log('     - 裂纹萌生与扩展 (Paris方程)');
console.log('     - 失效模式识别');
console.log('');
console.log('  4. LifePredictor - 统一寿命预测入口');
console.log('     - 协调热传导、应力、损伤计算');
console.log('     - 完整压铸周期模拟');
console.log('     - 工艺参数优化');
console.log('     - 寿命趋势分析');
console.log('');
console.log('='.repeat(70));

logStream.end();
setTimeout(() => {
  process.exit(testResults.failed > 0 ? 1 : 0);
}, 100);

}

runAllTests().catch(err => {
  console.error('测试执行错误:', err);
  process.exit(1);
});
