class MaterialModel {
  constructor() {
    this.baseProps = {
      elasticModulus: 210e9,
      poissonRatio: 0.3,
      thermalExpansionCoeff: 12e-6,
      yieldStrength: 800e6,
      ultimateTensileStrength: 1000e6,
      thermalConductivity: 35,
      specificHeat: 470,
      density: 7850,
      creepCoefficient: 3.5e-20,
      creepStressExponent: 5.0,
      creepActivationEnergy: 250000,
      fatigueStrengthCoeff: 900e6,
      fatigueStrengthExponent: 0.10,
      fatigueDuctilityCoeff: 0.35,
      fatigueDuctilityExponent: 0.55,
      parisC: 1.5e-11,
      parisM: 3.0,
      criticalCrackLength: 0.005,
      grainSize: 20e-6,
      stackingFaultEnergy: 0.02,
      referenceTemp: 298,
      gasConstant: 8.314
    };

    this.tempHistory = [];
    this.damageState = {
      creepDamage: 0,
      fatigueDamage: 0,
      totalDamage: 0,
      voidDensity: 0,
      dislocationDensity: 0,
      microCrackDensity: 0
    };

    this.calibrationFactors = {
      creepMultiplier: 1.0,
      fatigueMultiplier: 1.0,
      interactionFactor: 1.0
    };
  }

  setProperties(props) {
    Object.assign(this.baseProps, props);
  }

  setCalibrationFactors(factors) {
    Object.assign(this.calibrationFactors, factors);
  }

  getElasticModulus(temp) {
    const reduction = Math.max(0, (temp - 300) * 0.0008);
    return this.baseProps.elasticModulus * Math.max(0.3, 1 - reduction);
  }

  getYieldStrength(temp) {
    const baseYield = this.baseProps.yieldStrength;
    const tempFactor = this.getTemperatureStrengthFactor(temp);
    return baseYield * tempFactor;
  }

  getTemperatureStrengthFactor(temp) {
    if (temp <= 200) return 1.0;
    if (temp >= 700) return 0.35;
    
    const reductionFactor = 1 - (temp - 200) * 0.0013;
    return Math.max(0.35, reductionFactor);
  }

  getThermalExpansionCoeff(temp) {
    const baseAlpha = this.baseProps.thermalExpansionCoeff;
    if (temp <= 300) return baseAlpha;
    
    const increaseFactor = 1 + (temp - 300) * 0.0002;
    return baseAlpha * Math.min(1.3, increaseFactor);
  }

  getPoissonRatio(temp) {
    const nu = this.baseProps.poissonRatio;
    if (temp <= 400) return nu;
    
    return nu + (temp - 400) * 1e-5;
  }

  getCreepParameters(temp) {
    const { creepCoefficient, creepStressExponent, creepActivationEnergy, gasConstant } = this.baseProps;
    const T_kelvin = temp + 273.15;
    
    const tempCorrection = temp > 500 ? 1 + (temp - 500) * 0.005 : 1.0;
    
    return {
      A: creepCoefficient * tempCorrection * this.calibrationFactors.creepMultiplier,
      n: creepStressExponent,
      Q: creepActivationEnergy,
      R: gasConstant,
      T: T_kelvin
    };
  }

  calculateCreepStrainRate(stress, temp) {
    if (temp < 400 || Math.abs(stress) < 50e6) return 0;
    
    const { A, n, Q, R, T } = this.getCreepParameters(temp);
    const stressAbs = Math.abs(stress);
    
    const sinhTerm = Math.sinh(stressAbs / (this.baseProps.yieldStrength * 0.5));
    const creepRate = A * Math.pow(sinhTerm, n) * Math.exp(-Q / (R * T));
    
    return creepRate * Math.sign(stress);
  }

  calculateSteadyStateCreepRate(stress, temp) {
    return this.calculateCreepStrainRate(stress, temp);
  }

  getFatigueParameters(temp) {
    const { fatigueStrengthCoeff, fatigueStrengthExponent, 
            fatigueDuctilityCoeff, fatigueDuctilityExponent } = this.baseProps;
    
    const tempFactor = this.getTemperatureFatigueFactor(temp);
    
    return {
      sigmaF: fatigueStrengthCoeff * tempFactor * this.calibrationFactors.fatigueMultiplier,
      b: fatigueStrengthExponent,
      epsilonF: fatigueDuctilityCoeff * tempFactor,
      c: fatigueDuctilityExponent
    };
  }

  getTemperatureFatigueFactor(temp) {
    if (temp <= 300) return 1.0;
    if (temp >= 700) return 0.3;
    
    return 1.0 - (temp - 300) * 0.00175;
  }

  calculateFatigueLife(stressRange, meanStress, temp) {
    const { sigmaF, b, epsilonF, c } = this.getFatigueParameters(temp);
    const E = this.getElasticModulus(temp);
    
    const stressAmplitude = stressRange / 2;
    const meanStressFactor = this.getMeanStressCorrection(meanStress, stressAmplitude, temp);
    
    const effectiveStress = stressAmplitude * meanStressFactor;
    
    const Nf = Math.pow(sigmaF / effectiveStress, 1 / b);
    
    return Math.max(1, Nf);
  }

  getMeanStressCorrection(meanStress, stressAmplitude, temp) {
    const sigmaY = this.getYieldStrength(temp);
    const sigmaU = this.baseProps.ultimateTensileStrength;
    
    const sigmaMax = meanStress + stressAmplitude;
    
    if (sigmaMax <= 0) return 1.0;
    if (stressAmplitude <= 0) return 1.0;
    
    if (meanStress > 0) {
      const goodmanCorrection = 1 / (1 - meanStress / sigmaU);
      const plasticityCorrection = sigmaMax > sigmaY ? (sigmaMax / sigmaY) : 1.0;
      
      return Math.min(5.0, Math.max(1.0, goodmanCorrection * plasticityCorrection));
    } else {
      const soderbergCorrection = 1 / (1 + Math.abs(meanStress) / sigmaY);
      return Math.max(0.3, Math.min(1.0, soderbergCorrection));
    }
  }

  calculateCreepFatigueInteraction(fatigueDamage, creepDamage, temp, cycleType = 'tension') {
    const interactionFactor = this.getCreepFatigueInteractionFactor(temp, cycleType);
    
    const linearCombination = fatigueDamage + creepDamage;
    const nonlinearTerm = Math.sqrt(fatigueDamage * creepDamage) * interactionFactor;
    
    return linearCombination + nonlinearTerm * this.calibrationFactors.interactionFactor;
  }

  getCreepFatigueInteractionFactor(temp, cycleType) {
    if (temp < 450) return 0.5;
    
    let baseFactor = 1.0 + (temp - 450) * 0.004;
    
    if (cycleType === 'tension') {
      baseFactor *= 1.2;
    } else if (cycleType === 'compression') {
      baseFactor *= 0.8;
    }
    
    return Math.min(3.0, baseFactor);
  }

  calculateDamageEvolution(currentDamage, stress, temp, timeStep, cycleType) {
    const fatigueDamage = this.calculateFatigueDamageIncrement(stress, temp);
    const creepDamage = this.calculateCreepDamageIncrement(stress, temp, timeStep);
    
    const interactionDamage = this.calculateCreepFatigueInteraction(
      fatigueDamage, creepDamage, temp, cycleType
    );
    
    const damageRate = interactionDamage;
    const newDamage = currentDamage + damageRate * timeStep;
    
    const damageThreshold = 0.7;
    if (newDamage > damageThreshold) {
      const accelerationFactor = 1 + (newDamage - damageThreshold) * 5;
      return Math.min(1.0, newDamage * accelerationFactor);
    }
    
    return Math.min(1.0, newDamage);
  }

  calculateFatigueDamageIncrement(stressRange, temp) {
    if (stressRange < 10e6) return 0;
    
    const Nf = this.calculateFatigueLife(stressRange, 0, temp);
    return 1 / Nf;
  }

  calculateCreepDamageIncrement(stress, temp, timeStep) {
    if (temp < 450 || Math.abs(stress) < 100e6) return 0;
    
    const creepRate = this.calculateCreepStrainRate(stress, temp);
    const ductility = this.getCreepDuctility(temp, stress);
    
    if (ductility <= 0) return 0;
    
    return Math.abs(creepRate) / ductility * timeStep;
  }

  getCreepDuctility(temp, stress) {
    const baseDuctility = 0.3;
    const tempFactor = temp > 500 ? Math.exp((temp - 500) / 200) : 1.0;
    const stressFactor = Math.max(0.1, 1 - Math.abs(stress) / this.baseProps.ultimateTensileStrength);
    
    return baseDuctility * tempFactor * stressFactor;
  }

  updateDamageState(stressRange, meanStress, maxTemp, timeStep) {
    const cycleType = meanStress > 0 ? 'tension' : 'compression';
    
    const fatigueInc = this.calculateFatigueDamageIncrement(stressRange, maxTemp);
    const creepInc = this.calculateCreepDamageIncrement(meanStress, maxTemp, timeStep);
    const totalInc = this.calculateCreepFatigueInteraction(fatigueInc, creepInc, maxTemp, cycleType);
    
    this.damageState.fatigueDamage += fatigueInc;
    this.damageState.creepDamage += creepInc;
    this.damageState.totalDamage += totalInc;
    
    if (maxTemp > 500) {
      this.damageState.voidDensity += creepInc * 1e6;
    }
    if (stressRange > 300e6) {
      this.damageState.dislocationDensity += fatigueInc * 1e12;
    }
    if (this.damageState.totalDamage > 0.5) {
      this.damageState.microCrackDensity += totalInc * 1e3;
    }
    
    this.tempHistory.push({ temp: maxTemp, damage: totalInc });
    if (this.tempHistory.length > 1000) {
      this.tempHistory.shift();
    }
    
    return this.damageState;
  }

  predictRemainingLife(currentDamage, stressRange, meanStress, maxTemp) {
    const cycleType = meanStress > 0 ? 'tension' : 'compression';
    const fatigueInc = this.calculateFatigueDamageIncrement(stressRange, maxTemp);
    const creepInc = this.calculateCreepDamageIncrement(meanStress, maxTemp, 1);
    const damagePerCycle = this.calculateCreepFatigueInteraction(fatigueInc, creepInc, maxTemp, cycleType);
    
    if (damagePerCycle <= 0) return 10000;
    
    const remainingDamage = Math.max(0, 1.0 - currentDamage);
    const remainingCycles = remainingDamage / damagePerCycle;
    
    return Math.max(0, Math.floor(remainingCycles));
  }

  getDamageMechanismContribution(temp) {
    if (temp < 400) {
      return { fatigue: 0.95, creep: 0.05, interaction: 0.0 };
    } else if (temp < 550) {
      return { fatigue: 0.6, creep: 0.25, interaction: 0.15 };
    } else {
      return { fatigue: 0.25, creep: 0.5, interaction: 0.25 };
    }
  }

  getMaterialStateDescription() {
    const { totalDamage, creepDamage, fatigueDamage } = this.damageState;
    
    if (totalDamage < 0.1) {
      return '原始状态 - 无明显损伤';
    } else if (totalDamage < 0.3) {
      return '轻微损伤 - 位错累积';
    } else if (totalDamage < 0.5) {
      return '中度损伤 - 微孔形成';
    } else if (totalDamage < 0.7) {
      return '严重损伤 - 微裂纹扩展';
    } else if (totalDamage < 0.9) {
      return '临界损伤 - 主裂纹形成';
    } else {
      return '失效 - 裂纹贯穿';
    }
  }

  reset() {
    this.damageState = {
      creepDamage: 0,
      fatigueDamage: 0,
      totalDamage: 0,
      voidDensity: 0,
      dislocationDensity: 0,
      microCrackDensity: 0
    };
    this.tempHistory = [];
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = MaterialModel;
}
