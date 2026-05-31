class ThermalModel {
  constructor(gridSizeX = 80, gridSizeY = 60) {
    this.gridSizeX = gridSizeX;
    this.gridSizeY = gridSizeY;
    this.temperature = [];
    this.previousTemp = [];
    this.moldMask = [];
    this.cavityMask = [];
    this.castingMask = [];
    
    this.params = {
      pouringTemp: 720,
      coolingTime: 20,
      moldInitTemp: 200,
      ejectionTemp: 300,
      ambientTemp: 25,
      sprayTemp: 40,
      moldThermalDiffusivity: 12e-6,
      castingThermalDiffusivity: 18e-6,
      heatTransferCoeff: 3000,
      sprayCoolingCoeff: 5000
    };
    
    this.cellSize = 0.002;
    this.timeStep = 0.05;
    
    this.maxTemp = 200;
    this.minTemp = 200;
    
    this.initGrid();
  }

  initGrid() {
    for (let y = 0; y < this.gridSizeY; y++) {
      this.temperature[y] = [];
      this.previousTemp[y] = [];
      this.moldMask[y] = [];
      this.cavityMask[y] = [];
      this.castingMask[y] = [];
      
      for (let x = 0; x < this.gridSizeX; x++) {
        this.temperature[y][x] = this.params.moldInitTemp;
        this.previousTemp[y][x] = this.params.moldInitTemp;
        this.moldMask[y][x] = true;
        this.cavityMask[y][x] = false;
        this.castingMask[y][x] = false;
      }
    }
    
    this.defineCavity();
  }

  defineCavity() {
    const centerX = this.gridSizeX / 2;
    const centerY = this.gridSizeY / 2;
    const a = 15;
    const b = 10;
    
    for (let y = 0; y < this.gridSizeY; y++) {
      for (let x = 0; x < this.gridSizeX; x++) {
        const dx = (x - centerX) / a;
        const dy = (y - centerY) / b;
        
        if (dx * dx + dy * dy <= 1) {
          this.cavityMask[y][x] = true;
          this.moldMask[y][x] = false;
        }
        
        const gateX = centerX - a - 3;
        const gateWidth = 6;
        const gateHeight = 4;
        if (x >= gateX && x <= gateX + gateWidth && 
            y >= centerY - gateHeight/2 && y <= centerY + gateHeight/2) {
          this.cavityMask[y][x] = true;
          this.moldMask[y][x] = false;
        }
        
        for (let corner of [[centerX - a + 2, centerY - b + 2], 
                           [centerX + a - 2, centerY - b + 2],
                           [centerX - a + 2, centerY + b - 2],
                           [centerX + a - 2, centerY + b - 2]]) {
          const dist = Math.sqrt((x - corner[0]) ** 2 + (y - corner[1]) ** 2);
          if (dist < 3 && this.moldMask[y][x]) {
            this.cavityMask[y][x] = true;
            this.moldMask[y][x] = false;
          }
        }
      }
    }
  }

  setParams(params) {
    Object.assign(this.params, params);
    if (params.moldInitTemp !== undefined) {
      for (let y = 0; y < this.gridSizeY; y++) {
        for (let x = 0; x < this.gridSizeX; x++) {
          if (this.moldMask[y][x]) {
            this.temperature[y][x] = params.moldInitTemp;
          }
        }
      }
    }
  }

  startCasting() {
    for (let y = 0; y < this.gridSizeY; y++) {
      for (let x = 0; x < this.gridSizeX; x++) {
        if (this.cavityMask[y][x]) {
          this.castingMask[y][x] = true;
          this.temperature[y][x] = this.params.pouringTemp;
        }
      }
    }
  }

  removeCasting() {
    for (let y = 0; y < this.gridSizeY; y++) {
      for (let x = 0; x < this.gridSizeX; x++) {
        if (this.castingMask[y][x]) {
          this.temperature[y][x] = this.params.ambientTemp;
          this.castingMask[y][x] = false;
        }
      }
    }
  }

  sprayCooling(duration) {
    const sprayFactor = 0.98;
    for (let y = 0; y < this.gridSizeY; y++) {
      for (let x = 0; x < this.gridSizeX; x++) {
        if (this.moldMask[y][x] && this.isNearCavity(x, y, 3)) {
          this.temperature[y][x] = this.params.sprayTemp + 
            (this.temperature[y][x] - this.params.sprayTemp) * sprayFactor;
        }
      }
    }
  }

  isNearCavity(x, y, distance) {
    for (let dy = -distance; dy <= distance; dy++) {
      for (let dx = -distance; dx <= distance; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < this.gridSizeX && ny >= 0 && ny < this.gridSizeY) {
          if (this.cavityMask[ny][nx]) return true;
        }
      }
    }
    return false;
  }

  update() {
    for (let y = 0; y < this.gridSizeY; y++) {
      for (let x = 0; x < this.gridSizeX; x++) {
        this.previousTemp[y][x] = this.temperature[y][x];
      }
    }

    for (let y = 1; y < this.gridSizeY - 1; y++) {
      for (let x = 1; x < this.gridSizeX - 1; x++) {
        if (!this.moldMask[y][x] && !this.castingMask[y][x]) continue;

        const alpha = this.castingMask[y][x] ? 
          this.params.castingThermalDiffusivity : this.params.moldThermalDiffusivity;
        
        const T = this.previousTemp;
        const laplacian = (T[y][x+1] + T[y][x-1] + T[y+1][x] + T[y-1][x] - 4 * T[y][x]) / (this.cellSize * this.cellSize);
        
        this.temperature[y][x] = T[y][x] + alpha * laplacian * this.timeStep;
        
        if (this.castingMask[y][x] && this.temperature[y][x] < 600) {
          this.temperature[y][x] = 600 + (this.temperature[y][x] - 600) * 0.9;
        }
      }
    }

    this.applyBoundaryConditions();
    this.updateTempExtremes();
  }

  applyBoundaryConditions() {
    for (let y = 0; y < this.gridSizeY; y++) {
      this.temperature[y][0] = this.params.ambientTemp + 
        (this.temperature[y][1] - this.params.ambientTemp) * 0.95;
      this.temperature[y][this.gridSizeX - 1] = this.params.ambientTemp + 
        (this.temperature[y][this.gridSizeX - 2] - this.params.ambientTemp) * 0.95;
    }
    for (let x = 0; x < this.gridSizeX; x++) {
      this.temperature[0][x] = this.params.ambientTemp + 
        (this.temperature[1][x] - this.params.ambientTemp) * 0.95;
      this.temperature[this.gridSizeY - 1][x] = this.params.ambientTemp + 
        (this.temperature[this.gridSizeY - 2][x] - this.params.ambientTemp) * 0.95;
    }
  }

  updateTempExtremes() {
    this.maxTemp = this.params.moldInitTemp;
    this.minTemp = this.params.moldInitTemp;
    
    for (let y = 0; y < this.gridSizeY; y++) {
      for (let x = 0; x < this.gridSizeX; x++) {
        if (this.moldMask[y][x]) {
          if (this.temperature[y][x] > this.maxTemp) this.maxTemp = this.temperature[y][x];
          if (this.temperature[y][x] < this.minTemp) this.minTemp = this.temperature[y][x];
        }
      }
    }
  }

  getCavitySurfaceTemp() {
    let sum = 0;
    let count = 0;
    
    for (let y = 0; y < this.gridSizeY; y++) {
      for (let x = 0; x < this.gridSizeX; x++) {
        if (this.moldMask[y][x] && this.isNearCavity(x, y, 1)) {
          sum += this.temperature[y][x];
          count++;
        }
      }
    }
    
    return count > 0 ? sum / count : this.params.moldInitTemp;
  }

  getTemperatureField() {
    const field = [];
    for (let y = 0; y < this.gridSizeY; y++) {
      field[y] = [...this.temperature[y]];
    }
    return field;
  }

  getHotSpots() {
    const spots = [];
    for (let y = 1; y < this.gridSizeY - 1; y++) {
      for (let x = 1; x < this.gridSizeX - 1; x++) {
        if (this.moldMask[y][x] && this.isNearCavity(x, y, 2)) {
          const T = this.temperature[y][x];
          const neighbors = [
            this.temperature[y][x+1], this.temperature[y][x-1],
            this.temperature[y+1][x], this.temperature[y-1][x]
          ];
          const avgNeighbor = neighbors.reduce((a, b) => a + b, 0) / 4;
          if (T > avgNeighbor + 30) {
            spots.push({ x, y, temp: T });
          }
        }
      }
    }
    return spots;
  }

  pourMetal(dt) {
    if (!this.castingMask.some(row => row.some(cell => cell))) {
      this.startCasting();
    }
    this.update();
  }

  holdPressure(dt) {
    this.update();
  }

  cooling(dt) {
    this.update();
  }

  ejectCasting(dt) {
    if (this.castingMask.some(row => row.some(cell => cell))) {
      this.removeCasting();
    }
    this.sprayCooling(dt);
    this.update();
  }

  getCurrentState() {
    return {
      maxTemp: this.maxTemp,
      minTemp: this.minTemp,
      castingPresent: this.castingMask.some(row => row.some(cell => cell))
    };
  }

  reset() {
    this.initGrid();
    this.maxTemp = this.params.moldInitTemp;
    this.minTemp = this.params.moldInitTemp;
  }
}
