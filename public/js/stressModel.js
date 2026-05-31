class StressModel {
  constructor(thermalModel, materialModel = null) {
    this.thermalModel = thermalModel;
    this.material = materialModel || new MaterialModel();
    
    this.stressField = [];
    this.strainField = [];
    this.totalStrainField = [];
    this.elasticStrainField = [];
    this.creepStrainField = [];
    this.plasticStrainField = [];
    this.thermalStrainField = [];
    this.initialStrainField = [];
    
    this.initialStrainState = {
      applied: false,
      preheatTemp: 0,
      equilibriumTemp: 0
    };
    
    this.maxStress = -Infinity;
    this.minStress = Infinity;
    this.maxUnclampedStress = -Infinity;
    this.minUnclampedStress = Infinity;
    this.maxPrincipalStress = -Infinity;
    this.minPrincipalStress = Infinity;
    
    this.creepDamage = 0;
    this.highTempExposureTime = 0;
    this.cycleCreepDamage = 0;
    
    this.initFields();
  }

  initFields() {
    const { gridSizeX, gridSizeY } = this.thermalModel;
    for (let y = 0; y < gridSizeY; y++) {
      this.stressField[y] = [];
      this.strainField[y] = [];
      this.totalStrainField[y] = [];
      this.elasticStrainField[y] = [];
      this.creepStrainField[y] = [];
      this.plasticStrainField[y] = [];
      this.thermalStrainField[y] = [];
      this.initialStrainField[y] = [];
      for (let x = 0; x < gridSizeX; x++) {
        this.stressField[y][x] = 0;
        this.strainField[y][x] = 0;
        this.totalStrainField[y][x] = 0;
        this.elasticStrainField[y][x] = 0;
        this.creepStrainField[y][x] = 0;
        this.plasticStrainField[y][x] = 0;
        this.thermalStrainField[y][x] = 0;
        this.initialStrainField[y][x] = 0;
      }
    }
  }

  setMaterialModel(materialModel) {
    this.material = materialModel;
  }

  applyInitialStrain(preheatTemp, equilibriumTime = 10) {
    const { gridSizeX, gridSizeY, temperature, moldMask } = this.thermalModel;
    const alpha_ref = this.material.getThermalExpansionCoeff(preheatTemp);
    const T_ambient = 25;
    
    for (let y = 0; y < gridSizeY; y++) {
      for (let x = 0; x < gridSizeX; x++) {
        if (!moldMask[y][x]) continue;
        
        const constraint = this.calculateConstraintFactor(x, y);
        const dT_initial = preheatTemp - T_ambient;
        const freeInitialStrain = alpha_ref * dT_initial;
        const constrainedInitialStrain = freeInitialStrain * constraint;
        
        this.initialStrainField[y][x] = -constrainedInitialStrain;
        this.plasticStrainField[y][x] = constrainedInitialStrain * 0.3;
      }
    }
    
    this.initialStrainState = {
      applied: true,
      preheatTemp: preheatTemp,
      equilibriumTemp: preheatTemp,
      equilibriumTime: equilibriumTime
    };
  }

  calculateStress(timeStep = 0.05, resetExtremes = true) {
    const { gridSizeX, gridSizeY, temperature, moldMask } = this.thermalModel;
    const T_ref = this.thermalModel.params.moldInitTemp;
    const E_ref = this.material.baseProps.elasticModulus;
    
    if (resetExtremes) {
      this.maxStress = -Infinity;
      this.minStress = Infinity;
      this.maxUnclampedStress = -Infinity;
      this.minUnclampedStress = Infinity;
    }
    this.cycleCreepDamage = 0;
    
    const preheatAdjustment = this.getPreheatStressAdjustment(T_ref);
    
    for (let y = 0; y < gridSizeY; y++) {
      for (let x = 0; x < gridSizeX; x++) {
        if (!moldMask[y][x]) {
          this.resetNonMoldPoint(x, y);
          continue;
        }
        
        this.calculatePointStress(x, y, temperature[y][x], T_ref, timeStep, preheatAdjustment);
      }
    }
    
    if (this.thermalModel.maxTemp > 400) {
      this.highTempExposureTime += timeStep;
    }
    
    return this.getStressResult();
  }

  resetNonMoldPoint(x, y) {
    this.stressField[y][x] = 0;
    this.strainField[y][x] = 0;
    this.totalStrainField[y][x] = 0;
    this.elasticStrainField[y][x] = 0;
    this.creepStrainField[y][x] = 0;
    this.plasticStrainField[y][x] = 0;
    this.thermalStrainField[y][x] = 0;
  }

  calculatePointStress(x, y, currentTemp, T_ref, timeStep, preheatAdjustment) {
    const E = this.material.getElasticModulus(currentTemp);
    const nu = this.material.getPoissonRatio(currentTemp);
    const alpha = this.material.getThermalExpansionCoeff(currentTemp);
    const yieldStrength = this.material.getYieldStrength(currentTemp);
    
    const localTempGradient = this.calculateLocalTemperatureGradient(x, y);
    const constraintFactor = this.calculateConstraintFactor(x, y);
    
    const dT = currentTemp - T_ref;
    const thermalStrain = alpha * dT;
    this.thermalStrainField[y][x] = thermalStrain;
    
    const initialStrain = this.initialStrainField[y][x] || 0;
    const transientStress = this.calculateTransientStress(dT, currentTemp, T_ref, E, alpha, constraintFactor, nu);
    const gradientStress = this.calculateGradientStress(localTempGradient, E, alpha, constraintFactor, nu);
    
    let totalStress = (gradientStress + transientStress * preheatAdjustment) * 0.7;
    
    this.updateUnclampedExtremes(totalStress);
    
    let clampedStress = this.applyYieldClamping(totalStress, yieldStrength);
    clampedStress = this.applyCreepRelaxation(x, y, clampedStress, currentTemp, timeStep, E);
    clampedStress = this.applySafetyClamping(clampedStress);
    
    this.stressField[y][x] = clampedStress;
    this.elasticStrainField[y][x] = clampedStress / E;
    this.totalStrainField[y][x] = this.elasticStrainField[y][x] + 
                                  this.creepStrainField[y][x] + 
                                  this.plasticStrainField[y][x] + 
                                  initialStrain;
    
    this.updateClampedExtremes(clampedStress);
    this.updateCreepDamage(x, y, currentTemp, clampedStress, timeStep);
  }

  getPreheatStressAdjustment(T_ref) {
    const baseAdjustment = Math.max(0.3, 1 - (T_ref - 150) * 0.003);
    const initialStrainBonus = this.initialStrainState.applied ? 0.85 : 1.0;
    return baseAdjustment * initialStrainBonus;
  }

  calculateTransientStress(dT, currentTemp, T_ref, E, alpha, constraintFactor, nu) {
    const heatingFactor = currentTemp > T_ref ? 0.6 : 0.8;
    const preheatCorrection = this.initialStrainState.applied ? 
      Math.exp(-(T_ref - 150) / 300) : 1.0;
    
    const freeStrain = alpha * dT * heatingFactor * preheatCorrection;
    const constrainedStrain = freeStrain * constraintFactor;
    
    return -E * constrainedStrain / (1 - nu);
  }

  calculateGradientStress(localTempGradient, E, alpha, constraintFactor, nu) {
    return -E * alpha * localTempGradient * constraintFactor / (1 - nu);
  }

  applyYieldClamping(stress, yieldStrength) {
    return Math.max(-yieldStrength, Math.min(yieldStrength, stress));
  }

  applySafetyClamping(stress) {
    const maxStressAllowed = this.material.baseProps.yieldStrength * 1.2;
    return Math.max(-maxStressAllowed, Math.min(maxStressAllowed, stress));
  }

  applyCreepRelaxation(x, y, stress, temperature, timeStep, E) {
    const creepStrain = this.material.calculateCreepStrainRate(stress, temperature) * timeStep;
    this.creepStrainField[y][x] += creepStrain;
    
    const creepRelaxation = Math.min(0.3, this.creepStrainField[y][x] * 8);
    return stress * (1 - creepRelaxation);
  }

  updateUnclampedExtremes(stress) {
    if (this.maxUnclampedStress === -Infinity || stress > this.maxUnclampedStress) {
      this.maxUnclampedStress = stress;
    }
    if (this.minUnclampedStress === Infinity || stress < this.minUnclampedStress) {
      this.minUnclampedStress = stress;
    }
  }

  updateClampedExtremes(stress) {
    if (this.maxStress === -Infinity || stress > this.maxStress) {
      this.maxStress = stress;
    }
    if (this.minStress === Infinity || stress < this.minStress) {
      this.minStress = stress;
    }
  }

  updateCreepDamage(x, y, temperature, stress, timeStep) {
    const creepDamageLocal = this.material.calculateCreepDamageIncrement(stress, temperature, timeStep);
    this.creepDamage += creepDamageLocal;
    this.cycleCreepDamage += creepDamageLocal;
  }

  getStressResult() {
    return {
      maxStress: this.maxUnclampedStress / 1e6,
      minStress: this.minUnclampedStress / 1e6,
      stressRange: (this.maxUnclampedStress - this.minUnclampedStress) / 1e6,
      maxClampedStress: this.maxStress / 1e6,
      minClampedStress: this.minStress / 1e6,
      creepDamage: this.creepDamage,
      cycleCreepDamage: this.cycleCreepDamage,
      highTempExposureTime: this.highTempExposureTime,
      initialStrainApplied: this.initialStrainState.applied
    };
  }

  calculateLocalTemperatureGradient(x, y) {
    const { gridSizeX, gridSizeY, temperature, moldMask } = this.thermalModel;
    
    let tempSum = 0;
    let count = 0;
    
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < gridSizeX && ny >= 0 && ny < gridSizeY && moldMask[ny][nx]) {
          tempSum += temperature[ny][nx];
          count++;
        }
      }
    }
    
    if (count === 0) return 0;
    
    const avgTemp = tempSum / count;
    return temperature[y][x] - avgTemp;
  }

  calculateConstraintFactor(x, y) {
    const { gridSizeX, gridSizeY, cavityMask, moldMask } = this.thermalModel;
    
    let nearCavity = false;
    let nearBoundary = false;
    let neighborCount = 0;
    let constrainedNeighbors = 0;
    
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        
        if (nx >= 0 && nx < gridSizeX && ny >= 0 && ny < gridSizeY) {
          neighborCount++;
          if (cavityMask[ny][nx]) nearCavity = true;
          if (!moldMask[ny][nx] && !cavityMask[ny][nx]) constrainedNeighbors++;
        } else {
          nearBoundary = true;
          constrainedNeighbors++;
        }
      }
    }
    
    let factor = constrainedNeighbors / neighborCount;
    
    if (nearCavity) {
      factor += 0.2;
      
      const corners = this.getDistanceToCorners(x, y);
      const minCornerDist = Math.min(...corners);
      if (minCornerDist < 5) {
        factor += 0.15 * (1 - minCornerDist / 5);
      }
    }
    
    if (nearBoundary) {
      factor *= 0.7;
    }
    
    return Math.min(0.95, Math.max(0.1, factor));
  }

  getDistanceToCorners(x, y) {
    const { gridSizeX, gridSizeY, cavityMask } = this.thermalModel;
    const corners = [];
    
    for (let cy = 0; cy < gridSizeY; cy++) {
      for (let cx = 0; cx < gridSizeX; cx++) {
        if (cavityMask[cy][cx]) {
          const isCorner = this.isCavityCorner(cx, cy);
          if (isCorner) {
            corners.push(Math.sqrt((x - cx) ** 2 + (y - cy) ** 2));
          }
        }
      }
    }
    
    return corners.length > 0 ? corners : [100, 100, 100, 100];
  }

  isCavityCorner(x, y) {
    const { cavityMask } = this.thermalModel;
    if (!cavityMask[y][x]) return false;
    
    let cavityNeighbors = 0;
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    
    for (let [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (ny >= 0 && ny < this.thermalModel.gridSizeY &&
          nx >= 0 && nx < this.thermalModel.gridSizeX &&
          cavityMask[ny][nx]) {
        cavityNeighbors++;
      }
    }
    
    return cavityNeighbors <= 2;
  }

  getStressField() {
    const field = [];
    for (let y = 0; y < this.thermalModel.gridSizeY; y++) {
      field[y] = [...this.stressField[y]];
    }
    return field;
  }

  getStrainField(type = 'total') {
    const field = [];
    let sourceField;
    
    switch(type) {
      case 'elastic':
        sourceField = this.elasticStrainField;
        break;
      case 'creep':
        sourceField = this.creepStrainField;
        break;
      case 'plastic':
        sourceField = this.plasticStrainField;
        break;
      case 'thermal':
        sourceField = this.thermalStrainField;
        break;
      default:
        sourceField = this.totalStrainField;
    }
    
    for (let y = 0; y < this.thermalModel.gridSizeY; y++) {
      field[y] = [...sourceField[y]];
    }
    return field;
  }

  getHighStressRegions(threshold = 400e6) {
    const regions = [];
    for (let y = 0; y < this.thermalModel.gridSizeY; y++) {
      for (let x = 0; x < this.thermalModel.gridSizeX; x++) {
        if (this.thermalModel.moldMask[y][x] && 
            Math.abs(this.stressField[y][x]) > threshold) {
          regions.push({
            x, y,
            stress: this.stressField[y][x] / 1e6,
            type: this.stressField[y][x] > 0 ? 'tension' : 'compression',
            creepStrain: this.creepStrainField[y][x]
          });
        }
      }
    }
    return regions;
  }

  getCriticalLocations() {
    const critical = [];
    const visited = new Set();
    
    for (let y = 0; y < this.thermalModel.gridSizeY; y++) {
      for (let x = 0; x < this.thermalModel.gridSizeX; x++) {
        const key = `${x},${y}`;
        if (visited.has(key)) continue;
        
        if (this.thermalModel.moldMask[y][x] && 
            this.isNearCavity(x, y) &&
            Math.abs(this.stressField[y][x]) > 300e6) {
          
          const region = this.growRegion(x, y, visited);
          if (region.size >= 3) {
            critical.push({
              x: region.avgX,
              y: region.avgY,
              maxStress: region.maxStress / 1e6,
              avgStress: region.avgStress / 1e6,
              size: region.size,
              maxCreepStrain: region.maxCreepStrain,
              constraintFactor: this.calculateConstraintFactor(Math.round(region.avgX), Math.round(region.avgY))
            });
          }
        }
      }
    }
    
    return critical.sort((a, b) => Math.abs(b.maxStress) - Math.abs(a.maxStress));
  }

  isNearCavity(x, y) {
    return this.thermalModel.isNearCavity(x, y, 2);
  }

  growRegion(startX, startY, visited) {
    const queue = [[startX, startY]];
    const points = [];
    let maxStress = -Infinity;
    let maxCreepStrain = 0;
    let sumStress = 0;
    
    while (queue.length > 0) {
      const [x, y] = queue.shift();
      const key = `${x},${y}`;
      
      if (visited.has(key)) continue;
      if (x < 0 || x >= this.thermalModel.gridSizeX || 
          y < 0 || y >= this.thermalModel.gridSizeY) continue;
      if (!this.thermalModel.moldMask[y][x]) continue;
      if (Math.abs(this.stressField[y][x]) < 200e6) continue;
      
      visited.add(key);
      points.push([x, y]);
      
      const stress = this.stressField[y][x];
      const creepStrain = this.creepStrainField[y][x];
      
      maxStress = Math.max(maxStress, Math.abs(stress));
      maxCreepStrain = Math.max(maxCreepStrain, creepStrain);
      sumStress += stress;
      
      queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    
    const avgX = points.reduce((s, p) => s + p[0], 0) / points.length;
    const avgY = points.reduce((s, p) => s + p[1], 0) / points.length;
    
    return {
      size: points.length,
      avgX, avgY,
      maxStress,
      avgStress: sumStress / points.length,
      maxCreepStrain
    };
  }

  getInitialStrainInfo() {
    return {
      ...this.initialStrainState,
      avgInitialStrain: this.getAvgInitialStrain()
    };
  }

  getAvgInitialStrain() {
    let sum = 0;
    let count = 0;
    for (let y = 0; y < this.thermalModel.gridSizeY; y++) {
      for (let x = 0; x < this.thermalModel.gridSizeX; x++) {
        if (this.thermalModel.moldMask[y][x]) {
          sum += this.initialStrainField[y][x];
          count++;
        }
      }
    }
    return count > 0 ? sum / count : 0;
  }

  reset() {
    this.initFields();
    this.maxStress = -Infinity;
    this.minStress = Infinity;
    this.maxUnclampedStress = -Infinity;
    this.minUnclampedStress = Infinity;
    this.creepDamage = 0;
    this.highTempExposureTime = 0;
    this.initialStrainState = {
      applied: false,
      preheatTemp: 0,
      equilibriumTemp: 0
    };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = StressModel;
}
