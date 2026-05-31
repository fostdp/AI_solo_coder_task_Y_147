class FatigueModel {
  constructor(stressModel, materialModel = null) {
    this.stressModel = stressModel;
    this.material = materialModel || stressModel.material || new MaterialModel();
    
    this.damageField = [];
    this.creepDamageField = [];
    this.fatigueDamageField = [];
    this.crackLocations = [];
    this.cycleHistory = [];
    
    this.currentCycleMax = 0;
    this.currentCycleMin = Infinity;
    this.currentCycleMaxTemp = 0;
    this.currentCycleTimeAtHighTemp = 0;
    
    this.cycleCount = 0;
    this.remainingLife = null;
    this.failureMode = null;
    this.damageMechanism = null;
    
    this.params = {
      surfaceFinishFactor: 0.9,
      sizeFactor: 0.85,
      reliabilityFactor: 0.85,
      notchSensitivityFactor: 0.7,
      loadTypeFactor: 1.0,
      temperatureFactor: 1.0
    };
    
    this.initDamageFields();
  }

  initDamageFields() {
    const { gridSizeX, gridSizeY } = this.stressModel.thermalModel;
    for (let y = 0; y < gridSizeY; y++) {
      this.damageField[y] = [];
      this.creepDamageField[y] = [];
      this.fatigueDamageField[y] = [];
      for (let x = 0; x < gridSizeX; x++) {
        this.damageField[y][x] = 0;
        this.creepDamageField[y][x] = 0;
        this.fatigueDamageField[y][x] = 0;
      }
    }
  }

  setParams(params) {
    Object.assign(this.params, params);
  }

  startNewCycle() {
    this.currentCycleMax = -Infinity;
    this.currentCycleMin = Infinity;
    this.currentCycleMaxTemp = 0;
    this.currentCycleTimeAtHighTemp = 0;
  }

  updateCycleStress(timeStep = 0.05) {
    const { maxUnclampedStress, minUnclampedStress, maxStress, minStress } = this.stressModel;
    const maxTemp = this.stressModel.thermalModel.maxTemp;
    
    const cycleMax = maxUnclampedStress !== -Infinity && isFinite(maxUnclampedStress) ? maxUnclampedStress : maxStress;
    const cycleMin = minUnclampedStress !== Infinity && isFinite(minUnclampedStress) ? minUnclampedStress : minStress;
    
    if (isFinite(cycleMax) && cycleMax > this.currentCycleMax) {
      this.currentCycleMax = cycleMax;
    }
    if (isFinite(cycleMin) && cycleMin < this.currentCycleMin) {
      this.currentCycleMin = cycleMin;
    }
    if (maxTemp > this.currentCycleMaxTemp) {
      this.currentCycleMaxTemp = maxTemp;
    }
    if (maxTemp > 450) {
      this.currentCycleTimeAtHighTemp += timeStep;
    }
  }

  endCycle() {
    const cycleMax = isFinite(this.currentCycleMax) ? this.currentCycleMax : 0;
    const cycleMin = isFinite(this.currentCycleMin) ? this.currentCycleMin : 0;
    const stressRange = cycleMax - cycleMin;
    const meanStress = (cycleMax + cycleMin) / 2;
    const maxTemp = this.currentCycleMaxTemp;
    
    let cycleResult = {
      cycle: this.cycleCount,
      maxStress: cycleMax / 1e6,
      minStress: cycleMin / 1e6,
      stressRange: stressRange / 1e6,
      meanStress: meanStress / 1e6,
      maxTemp: maxTemp,
      timeAtHighTemp: this.currentCycleTimeAtHighTemp,
      fatigueDamage: 0,
      creepDamage: 0,
      totalDamage: 0,
      damageMechanism: null
    };
    
    if (Math.abs(stressRange) > 10e6) {
      cycleResult = this.calculateCycleDamage(stressRange, meanStress, maxTemp, cycleResult);
      this.predictRemainingLife(stressRange, meanStress, maxTemp);
      this.cycleCount++;
      
      this.cycleHistory.push(cycleResult);
      if (this.cycleHistory.length > 500) {
        this.cycleHistory.shift();
      }
      
      this.determineFailureMode();
    }
    
    return cycleResult;
  }

  calculateCycleDamage(stressRange, meanStress, maxTemp, cycleResult) {
    const { gridSizeX, gridSizeY, moldMask, temperature } = this.stressModel.thermalModel;
    const { stressField } = this.stressModel;
    
    let totalFatigueDamage = 0;
    let totalCreepDamage = 0;
    let maxLocalDamage = 0;
    
    const cycleType = meanStress > 0 ? 'tension' : 'compression';
    const cycleDuration = 1.0;
    
    for (let y = 0; y < gridSizeY; y++) {
      for (let x = 0; x < gridSizeX; x++) {
        if (!moldMask[y][x]) continue;
        
        const localRange = this.getLocalStressRange(x, y);
        const localMean = this.getLocalMeanStress(x, y);
        const localTemp = temperature[y][x];
        
        if (localRange > 10e6) {
          const localFatigueDamage = this.calculateLocalFatigueDamage(x, y, localRange, localMean, localTemp);
          const localCreepDamage = this.calculateLocalCreepDamage(x, y, localMean, localTemp, cycleDuration, cycleType);
          
          const interactionDamage = this.material.calculateCreepFatigueInteraction(
            localFatigueDamage, localCreepDamage, localTemp, cycleType
          );
          
          const stressConcentration = this.getStressConcentrationFactor(x, y);
          const totalLocalDamage = interactionDamage * stressConcentration;
          
          this.fatigueDamageField[y][x] += localFatigueDamage;
          this.creepDamageField[y][x] += localCreepDamage;
          this.damageField[y][x] += totalLocalDamage;
          
          totalFatigueDamage += localFatigueDamage;
          totalCreepDamage += localCreepDamage;
          maxLocalDamage = Math.max(maxLocalDamage, this.damageField[y][x]);
          
          if (this.damageField[y][x] >= 0.5) {
            this.checkCrackInitiation(x, y, localTemp, localRange);
          }
        }
      }
    }
    
    const mechanism = this.material.getDamageMechanismContribution(maxTemp);
    
    cycleResult.fatigueDamage = totalFatigueDamage;
    cycleResult.creepDamage = totalCreepDamage;
    cycleResult.totalDamage = maxLocalDamage;
    cycleResult.damageMechanism = mechanism;
    
    this.material.updateDamageState(stressRange, meanStress, maxTemp, cycleDuration);
    
    this.damageMechanism = mechanism;
    
    return cycleResult;
  }

  calculateLocalFatigueDamage(x, y, stressRange, meanStress, temperature) {
    const fatigueDamagePerCycle = this.material.calculateFatigueDamageIncrement(stressRange, temperature);
    
    const meanStressFactor = this.material.getMeanStressCorrection(meanStress, stressRange / 2, temperature);
    const sizeFactor = this.params.sizeFactor;
    const surfaceFactor = this.params.surfaceFinishFactor;
    const reliabilityFactor = this.params.reliabilityFactor;
    
    const correctedDamage = fatigueDamagePerCycle * meanStressFactor / (sizeFactor * surfaceFactor * reliabilityFactor);
    
    return Math.max(1e-10, correctedDamage);
  }

  calculateLocalCreepDamage(x, y, meanStress, temperature, cycleDuration, cycleType) {
    const creepDamageRate = this.material.calculateCreepDamageIncrement(meanStress, temperature, cycleDuration);
    
    const holdTimeFactor = Math.min(1.5, 1 + this.currentCycleTimeAtHighTemp / 10);
    const constraintFactor = this.stressModel.calculateConstraintFactor(x, y);
    
    return creepDamageRate * holdTimeFactor * constraintFactor;
  }

  getStressConcentrationFactor(x, y) {
    const isCorner = this.stressModel.isCavityCorner(x, y);
    const nearCavity = this.stressModel.isNearCavity(x, y);
    
    if (isCorner) return 1.8;
    if (nearCavity) return 1.3;
    return 1.0;
  }

  getLocalStressRange(x, y) {
    const globalRange = this.stressModel.maxUnclampedStress - this.stressModel.minUnclampedStress;
    const constraint = this.stressModel.calculateConstraintFactor(x, y);
    const isCorner = this.stressModel.isCavityCorner(x, y);
    
    let rangeMultiplier = 0.4 + constraint * 0.4;
    if (isCorner) rangeMultiplier += 0.2;
    
    return globalRange * Math.min(1.0, rangeMultiplier);
  }

  getLocalMeanStress(x, y) {
    const globalMean = (this.stressModel.maxUnclampedStress + this.stressModel.minUnclampedStress) / 2;
    const localStress = this.stressModel.stressField[y]?.[x] || 0;
    
    return (globalMean + localStress) / 2;
  }

  predictRemainingLife(stressRange, meanStress, maxTemp) {
    const maxDamage = this.getMaxDamage();
    
    if (maxDamage >= 1.0) {
      this.remainingLife = 0;
      return 0;
    }
    
    const predictedLife = this.material.predictRemainingLife(maxDamage, stressRange, meanStress, maxTemp);
    
    const crackPenalty = this.crackLocations.length > 0 ? 0.7 : 1.0;
    const damageAcceleration = maxDamage > 0.5 ? 0.5 : 1.0;
    
    this.remainingLife = Math.max(0, Math.floor(predictedLife * crackPenalty * damageAcceleration));
    
    return this.remainingLife;
  }

  determineFailureMode() {
    const totalDamage = this.getMaxDamage();
    const creepDamage = this.getMaxCreepDamage();
    const fatigueDamage = this.getMaxFatigueDamage();
    const maxTemp = this.currentCycleMaxTemp;
    
    if (totalDamage < 0.1) {
      this.failureMode = 'none';
      return;
    }
    
    if (maxTemp > 550 && creepDamage > fatigueDamage) {
      this.failureMode = 'creep';
    } else if (maxTemp < 450 && fatigueDamage > creepDamage) {
      this.failureMode = 'fatigue';
    } else {
      this.failureMode = 'creep-fatigue';
    }
  }

  checkCrackInitiation(x, y, temperature, stressRange) {
    const existing = this.crackLocations.find(c => c.x === x && c.y === y);
    
    if (existing) {
      existing.severity = Math.min(1, existing.severity + 0.05);
      existing.length += this.calculateCrackGrowth(existing);
      existing.growthRate = this.calculateCrackGrowthRate(existing, stressRange, temperature);
      return;
    }
    
    const localMaxStress = this.stressModel.stressField[y][x];
    const constraint = this.stressModel.calculateConstraintFactor(x, y);
    
    this.crackLocations.push({
      x, y,
      initiatedAt: this.cycleCount,
      severity: 0.5,
      length: 0.0001,
      maxStress: localMaxStress / 1e6,
      temperature: temperature,
      constraintFactor: constraint,
      growthRate: 0,
      isCorner: this.stressModel.isCavityCorner(x, y)
    });
  }

  calculateCrackGrowth(crack) {
    const { parisC, parisM, criticalCrackLength } = this.material.baseProps;
    
    const stressIntensityRange = crack.maxStress * 1e6 * Math.sqrt(Math.PI * crack.length);
    
    if (stressIntensityRange < 5e-10) return 0;
    if (crack.length >= criticalCrackLength) return 0;
    
    const temperatureFactor = this.material.getTemperatureFatigueFactor(crack.temperature || 300);
    const da = parisC * Math.pow(stressIntensityRange, parisM) * temperatureFactor;
    
    return da;
  }

  calculateCrackGrowthRate(crack, stressRange, temperature) {
    const { parisC, parisM } = this.material.baseProps;
    const stressIntensityRange = (stressRange / 2) * Math.sqrt(Math.PI * crack.length);
    
    if (stressIntensityRange < 5e-10) return 0;
    
    const temperatureFactor = this.material.getTemperatureFatigueFactor(temperature);
    return parisC * Math.pow(stressIntensityRange, parisM) * temperatureFactor;
  }

  getMaxDamage() {
    let max = 0;
    for (let y = 0; y < this.damageField.length; y++) {
      for (let x = 0; x < this.damageField[y].length; x++) {
        if (this.damageField[y][x] > max) max = this.damageField[y][x];
      }
    }
    return max;
  }

  getMaxCreepDamage() {
    let max = 0;
    for (let y = 0; y < this.creepDamageField.length; y++) {
      for (let x = 0; x < this.creepDamageField[y].length; x++) {
        if (this.creepDamageField[y][x] > max) max = this.creepDamageField[y][x];
      }
    }
    return max;
  }

  getMaxFatigueDamage() {
    let max = 0;
    for (let y = 0; y < this.fatigueDamageField.length; y++) {
      for (let x = 0; x < this.fatigueDamageField[y].length; x++) {
        if (this.fatigueDamageField[y][x] > max) max = this.fatigueDamageField[y][x];
      }
    }
    return max;
  }

  getDamageField(type = 'total') {
    const field = [];
    let sourceField;
    
    switch(type) {
      case 'creep':
        sourceField = this.creepDamageField;
        break;
      case 'fatigue':
        sourceField = this.fatigueDamageField;
        break;
      default:
        sourceField = this.damageField;
    }
    
    for (let y = 0; y < sourceField.length; y++) {
      field[y] = [...sourceField[y]];
    }
    return field;
  }

  getCrackLocations() {
    return this.crackLocations.map(c => ({
      x: c.x,
      y: c.y,
      severity: c.severity,
      length: c.length,
      initiatedAt: c.initiatedAt,
      maxStress: c.maxStress,
      temperature: c.temperature,
      growthRate: c.growthRate,
      isCorner: c.isCorner
    }));
  }

  getCriticalCracks(threshold = 0.1) {
    return this.crackLocations
      .filter(c => c.length >= threshold * this.material.baseProps.criticalCrackLength)
      .sort((a, b) => b.severity - a.severity);
  }

  getLifePrediction() {
    const totalDamage = this.getMaxDamage();
    const creepDamage = this.getMaxCreepDamage();
    const fatigueDamage = this.getMaxFatigueDamage();
    
    return {
      totalDamage: totalDamage,
      creepDamage: creepDamage,
      fatigueDamage: fatigueDamage,
      cycleCount: this.cycleCount,
      remainingLife: this.remainingLife,
      crackCount: this.crackLocations.length,
      criticalCrackCount: this.getCriticalCracks().length,
      failureMode: this.failureMode,
      damageMechanism: this.damageMechanism,
      materialState: this.material.getMaterialStateDescription(),
      criticalLocations: this.stressModel.getCriticalLocations().slice(0, 5)
    };
  }

  reset() {
    this.initDamageFields();
    this.crackLocations = [];
    this.cycleHistory = [];
    this.cycleCount = 0;
    this.remainingLife = null;
    this.failureMode = null;
    this.damageMechanism = null;
    this.currentCycleMax = 0;
    this.currentCycleMin = Infinity;
    this.currentCycleMaxTemp = 0;
    this.currentCycleTimeAtHighTemp = 0;
    this.material.reset();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = FatigueModel;
}
