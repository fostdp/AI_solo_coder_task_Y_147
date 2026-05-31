class LifePredictor {
  constructor(thermalModel, materialModel = null) {
    this.thermalModel = thermalModel;
    this.material = materialModel || new MaterialModel();
    
    this.stressModel = new StressModel(thermalModel, this.material);
    this.fatigueModel = new FatigueModel(this.stressModel, this.material);
    
    this.currentPhase = 'idle';
    this.cyclePhase = 'fill';
    this.phaseTimer = 0;
    
    this.initialStrainApplied = false;
    this.simulationInitialized = false;
    
    this.cycleData = {
      temperature: [],
      stress: [],
      strain: [],
      damage: []
    };
    
    this.params = {
      totalCycleTime: 1.0,
      fillTime: 0.1,
      holdTime: 0.3,
      coolTime: 0.5,
      ejectionTemp: 200,
      applyInitialStrain: true,
      preheatEquilibriumTime: 10,
      stressCalculationInterval: 0.01
    };
    
    this.state = {
      isRunning: false,
      currentTime: 0,
      simulationTime: 0,
      lastStressTime: 0
    };
  }

  setParams(params) {
    Object.assign(this.params, params);
  }

  setMaterialProperties(props) {
    this.material.setProperties(props);
  }

  setCalibrationFactors(factors) {
    this.material.setCalibrationFactors(factors);
  }

  initializeSimulation() {
    this.thermalModel.reset();
    
    if (this.params.applyInitialStrain && !this.initialStrainApplied) {
      const preheatTemp = this.thermalModel.params.moldInitTemp;
      this.applyInitialStrain(preheatTemp);
    }
    
    this.stressModel.reset();
    this.fatigueModel.reset();
    
    this.currentPhase = 'preheat';
    this.cyclePhase = 'fill';
    this.phaseTimer = 0;
    this.state.currentTime = 0;
    this.state.simulationTime = 0;
    this.state.lastStressTime = 0;
    
    this.simulationInitialized = true;
    this.initialStrainApplied = this.params.applyInitialStrain;
    
    return this.getInitialState();
  }

  applyInitialStrain(preheatTemp) {
    for (let y = 0; y < this.thermalModel.gridSizeY; y++) {
      for (let x = 0; x < this.thermalModel.gridSizeX; x++) {
        if (this.thermalModel.moldMask[y][x]) {
          this.thermalModel.temperature[y][x] = preheatTemp;
        }
      }
    }
    
    this.thermalModel.maxTemp = preheatTemp;
    this.thermalModel.minTemp = preheatTemp;
    
    this.stressModel.applyInitialStrain(preheatTemp, this.params.preheatEquilibriumTime);
    this.stressModel.calculateStress(0.05, true);
    
    this.initialStrainApplied = true;
  }

  simulateCycle(timeStep = 0.01) {
    if (!this.simulationInitialized) {
      this.initializeSimulation();
    }
    
    this.fatigueModel.startNewCycle();
    
    const phases = [
      { name: 'fill', duration: this.params.fillTime, action: 'fill' },
      { name: 'hold', duration: this.params.holdTime, action: 'hold' },
      { name: 'cool', duration: this.params.coolTime, action: 'cool' },
      { name: 'eject', duration: this.params.totalCycleTime - this.params.fillTime - this.params.holdTime - this.params.coolTime, action: 'eject' }
    ];
    
    for (const phase of phases) {
      this.currentPhase = phase.name;
      this.cyclePhase = phase.name;
      
      let phaseTime = 0;
      while (phaseTime < phase.duration) {
        const dt = Math.min(timeStep, phase.duration - phaseTime);
        
        this.executePhaseAction(phase.action, dt);
        
        if (this.state.currentTime - this.state.lastStressTime >= this.params.stressCalculationInterval) {
          this.stressModel.calculateStress(dt, false);
          this.fatigueModel.updateCycleStress(dt);
          this.state.lastStressTime = this.state.currentTime;
          
          this.recordCycleData();
        }
        
        this.state.currentTime += dt;
        this.state.simulationTime += dt;
        phaseTime += dt;
        this.phaseTimer = phaseTime;
      }
    }
    
    const cycleResult = this.fatigueModel.endCycle();
    this.stressModel.calculateStress(0.05, true);
    
    return cycleResult;
  }

  executePhaseAction(action, dt) {
    switch(action) {
      case 'fill':
        this.thermalModel.pourMetal(dt);
        break;
      case 'hold':
        this.thermalModel.holdPressure(dt);
        break;
      case 'cool':
        this.thermalModel.cooling(dt);
        break;
      case 'eject':
        this.thermalModel.ejectCasting(dt);
        break;
    }
  }

  recordCycleData() {
    const { maxTemp, minTemp } = this.thermalModel;
    const { maxStress, minStress } = this.stressModel.getStressResult();
    const { totalDamage, creepDamage, fatigueDamage } = this.fatigueModel.getLifePrediction();
    
    this.cycleData.temperature.push({
      time: this.state.currentTime,
      max: maxTemp,
      min: minTemp
    });
    
    this.cycleData.stress.push({
      time: this.state.currentTime,
      max: maxStress,
      min: minStress,
      range: maxStress - minStress
    });
    
    this.cycleData.damage.push({
      time: this.state.currentTime,
      total: totalDamage,
      creep: creepDamage,
      fatigue: fatigueDamage
    });
  }

  simulateMultipleCycles(cycleCount, timeStep = 0.01, onProgress = null) {
    const results = [];
    
    for (let i = 0; i < cycleCount; i++) {
      const result = this.simulateCycle(timeStep);
      results.push(result);
      
      if (onProgress && (i + 1) % Math.max(1, Math.floor(cycleCount / 100)) === 0) {
        onProgress(i + 1, cycleCount, results);
      }
      
      const lifePrediction = this.fatigueModel.getLifePrediction();
      if (lifePrediction.remainingLife <= 0 && lifePrediction.totalDamage >= 1.0) {
        break;
      }
    }
    
    return results;
  }

  predictTotalLife(timeStep = 0.01, maxCycles = 10000) {
    const cycles = this.simulateMultipleCycles(maxCycles, timeStep);
    
    const totalDamage = this.fatigueModel.getMaxDamage();
    const lifePrediction = this.fatigueModel.getLifePrediction();
    
    return {
      totalCycles: cycles.length,
      cyclesToFailure: totalDamage >= 1.0 ? cycles.length : null,
      finalDamage: totalDamage,
      prediction: lifePrediction,
      cycleHistory: cycles,
      trendAnalysis: this.analyzeLifeTrend(cycles)
    };
  }

  analyzeLifeTrend(cycles) {
    if (cycles.length < 2) {
      return { trend: 'insufficient_data' };
    }
    
    const last10 = cycles.slice(-10);
    const first10 = cycles.slice(0, Math.min(10, cycles.length / 2));
    
    const avgFirstDamage = first10.reduce((s, c) => s + c.totalDamage, 0) / first10.length;
    const avgLastDamage = last10.reduce((s, c) => s + c.totalDamage, 0) / last10.length;
    
    const damageAcceleration = avgFirstDamage > 0 ? avgLastDamage / avgFirstDamage : 1;
    
    const creepRatio = this.fatigueModel.getMaxCreepDamage() / Math.max(0.001, this.fatigueModel.getMaxFatigueDamage());
    
    let failureRisk;
    if (damageAcceleration > 2) {
      failureRisk = 'critical';
    } else if (damageAcceleration > 1.3) {
      failureRisk = 'high';
    } else if (damageAcceleration > 1.1) {
      failureRisk = 'medium';
    } else {
      failureRisk = 'low';
    }
    
    let dominantMechanism;
    if (creepRatio > 2) {
      dominantMechanism = 'creep_dominated';
    } else if (creepRatio < 0.5) {
      dominantMechanism = 'fatigue_dominated';
    } else {
      dominantMechanism = 'mixed_interaction';
    }
    
    return {
      damageAcceleration,
      creepFatigueRatio: creepRatio,
      failureRisk,
      dominantMechanism,
      avgDamageFirst: avgFirstDamage,
      avgDamageLast: avgLastDamage
    };
  }

  getInitialState() {
    return {
      initialStrainApplied: this.initialStrainApplied,
      preheatTemp: this.thermalModel.params.moldInitTemp,
      materialState: this.material.getMaterialStateDescription(),
      initialStrainInfo: this.stressModel.getInitialStrainInfo()
    };
  }

  getCurrentState() {
    const stressResult = this.stressModel.getStressResult();
    const lifePrediction = this.fatigueModel.getLifePrediction();
    const thermalState = this.thermalModel.getCurrentState();
    
    return {
      ...thermalState,
      ...stressResult,
      ...lifePrediction,
      currentPhase: this.currentPhase,
      cyclePhase: this.cyclePhase,
      currentTime: this.state.currentTime,
      simulationTime: this.state.simulationTime,
      isRunning: this.state.isRunning,
      damageMechanism: this.material.getDamageMechanismContribution(this.thermalModel.maxTemp),
      initialStrainInfo: this.stressModel.getInitialStrainInfo()
    };
  }

  getPredictionSummary() {
    const life = this.predictTotalLife(0.05, 1000);
    
    return {
      predictedLife: life.cyclesToFailure || life.totalCycles,
      finalDamage: life.finalDamage,
      failureMode: life.prediction.failureMode,
      dominantMechanism: life.trendAnalysis.dominantMechanism,
      failureRisk: life.trendAnalysis.failureRisk,
      creepFatigueRatio: life.trendAnalysis.creepFatigueRatio,
      damageAcceleration: life.trendAnalysis.damageAcceleration,
      totalDamage: life.prediction.totalDamage,
      creepDamage: life.prediction.creepDamage,
      fatigueDamage: life.prediction.fatigueDamage,
      crackCount: life.prediction.crackCount,
      criticalLocations: life.prediction.criticalLocations,
      materialState: life.prediction.materialState,
      cycleData: {
        temperature: this.cycleData.temperature,
        stress: this.cycleData.stress,
        damage: this.cycleData.damage
      }
    };
  }

  optimizeProcessParameters(targetLife = 10000) {
    const results = [];
    const originalParams = { ...this.thermalModel.params };
    
    const preheatTemps = [150, 200, 250, 300, 350];
    const coolingTimes = [0.3, 0.4, 0.5, 0.6, 0.7];
    
    for (const preheat of preheatTemps) {
      for (const cool of coolingTimes) {
        this.thermalModel.setParams({
          ...originalParams,
          moldInitTemp: preheat,
          coolTime: cool
        });
        
        this.reset();
        const prediction = this.predictTotalLife(0.05, 500);
        
        results.push({
          preheatTemp: preheat,
          coolingTime: cool,
          predictedLife: prediction.cyclesToFailure || prediction.totalCycles,
          damage: prediction.finalDamage,
          mechanism: prediction.trendAnalysis.dominantMechanism
        });
      }
    }
    
    this.thermalModel.setParams(originalParams);
    this.reset();
    
    const validResults = results.filter(r => r.predictedLife >= targetLife);
    
    return {
      allResults: results,
      optimal: validResults.length > 0 ? 
        validResults.reduce((best, r) => 
          r.predictedLife >= best.predictedLife ? r : best, validResults[0]) : 
        results.reduce((best, r) => 
          r.predictedLife >= best.predictedLife ? r : best, results[0]),
      targetMet: validResults.length > 0
    };
  }

  reset() {
    this.thermalModel.reset();
    this.stressModel.reset();
    this.fatigueModel.reset();
    
    this.currentPhase = 'idle';
    this.cyclePhase = 'fill';
    this.phaseTimer = 0;
    this.initialStrainApplied = false;
    this.simulationInitialized = false;
    
    this.cycleData = {
      temperature: [],
      stress: [],
      strain: [],
      damage: []
    };
    
    this.state = {
      isRunning: false,
      currentTime: 0,
      simulationTime: 0,
      lastStressTime: 0
    };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = LifePredictor;
}
