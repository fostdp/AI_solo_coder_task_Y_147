class GateMonitor {
  constructor() {
    this.container = null;
    this.eventBus = null;
    this.sharedState = null;
    this.canvas = null;
    this.ctx = null;
    this.animationId = null;
    
    this.gateData = {
      gateTemperature: 0,
      flowRate: 0,
      pressure: 0,
      erosionRate: 0,
      thermalFatigue: 0,
      lifeEstimate: 0,
      history: []
    };
    
    this.gateRegions = [
      { id: 'main-gate', name: '主浇口', x: 20, y: 30, erosion: 0 },
      { id: 'sub-gate-1', name: '分流浇口1', x: 50, y: 20, erosion: 0 },
      { id: 'sub-gate-2', name: '分流浇口2', x: 50, y: 40, erosion: 0 },
      { id: 'runner', name: '流道', x: 35, y: 30, erosion: 0 }
    ];
    
    this.thresholds = {
      tempCritical: 600,
      erosionCritical: 0.3,
      pressureHigh: 80e6
    };
  }

  async bootstrap() {
    console.log('[GateMonitor] Bootstrap...');
    return Promise.resolve();
  }

  async mount(props) {
    console.log('[GateMonitor] Mounting...');
    
    this.container = props.container;
    this.eventBus = props.eventBus;
    this.sharedState = props.sharedState;
    
    this.render();
    this.setupEventListeners();
    this.startMonitoring();
    
    return Promise.resolve();
  }

  async unmount() {
    console.log('[GateMonitor] Unmounting...');
    
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
    }
    
    this.cleanupEventListeners();
    
    if (this.container) {
      this.container.innerHTML = '';
    }
    
    return Promise.resolve();
  }

  async update(props) {
    console.log('[GateMonitor] Updating...');
    
    if (props.gateData) {
      this.gateData = { ...this.gateData, ...props.gateData };
      this.updateDisplay();
    }
    
    return Promise.resolve();
  }

  render() {
    this.container.innerHTML = `
      <div class="gate-monitor">
        <header class="monitor-header">
          <h2>浇口系统监测</h2>
          <div class="status-indicator" id="gate-status">
            <span class="status-dot"></span>
            <span class="status-text">正常</span>
          </div>
        </header>
        
        <div class="monitor-content">
          <div class="canvas-container">
            <canvas id="gate-canvas" width="400" height="250"></canvas>
          </div>
          
          <div class="data-panel">
            <div class="data-section">
              <h3>浇口参数</h3>
              <div class="data-grid">
                <div class="data-item">
                  <span class="data-label">浇口温度</span>
                  <span class="data-value" id="gate-temp">-- °C</span>
                </div>
                <div class="data-item">
                  <span class="data-label">金属流量</span>
                  <span class="data-value" id="gate-flow">-- kg/s</span>
                </div>
                <div class="data-item">
                  <span class="data-label">浇口压力</span>
                  <span class="data-value" id="gate-pressure">-- MPa</span>
                </div>
                <div class="data-item">
                  <span class="data-label">冲蚀速率</span>
                  <span class="data-value" id="gate-erosion">-- mm/1000次</span>
                </div>
              </div>
            </div>
            
            <div class="data-section">
              <h3>浇口区域冲蚀</h3>
              <div class="region-list" id="gate-region-list">
                ${this.gateRegions.map(region => `
                  <div class="region-item" data-region="${region.id}">
                    <span class="region-name">${region.name}</span>
                    <span class="region-erosion" id="erosion-${region.id}">--</span>
                  </div>
                `).join('')}
              </div>
            </div>
            
            <div class="data-section">
              <h3>寿命预测</h3>
              <div class="life-prediction">
                <div class="prediction-item">
                  <span class="prediction-label">热疲劳寿命</span>
                  <span class="prediction-value" id="gate-fatigue-life">-- 次</span>
                </div>
                <div class="prediction-item">
                  <span class="prediction-label">冲蚀寿命</span>
                  <span class="prediction-value" id="gate-erosion-life">-- 次</span>
                </div>
                <div class="prediction-item">
                  <span class="prediction-label">综合寿命</span>
                  <span class="prediction-value" id="gate-total-life">-- 次</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        
        <div class="history-chart">
          <h3>浇口温度/压力历史</h3>
          <canvas id="gate-history-canvas" width="800" height="120"></canvas>
        </div>
      </div>
    `;
    
    this.canvas = this.container.querySelector('#gate-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.historyCanvas = this.container.querySelector('#gate-history-canvas');
    this.historyCtx = this.historyCanvas.getContext('2d');
    
    this.drawGateSystem();
  }

  drawGateSystem() {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, width, height);
    
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 25) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 25) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    
    ctx.fillStyle = '#3a3a5a';
    ctx.beginPath();
    ctx.moveTo(20, height / 2);
    ctx.lineTo(80, height / 2 - 20);
    ctx.lineTo(80, height / 2 + 20);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#666';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    ctx.fillStyle = '#3a3a5a';
    ctx.fillRect(80, height / 2 - 15, 80, 30);
    ctx.strokeRect(80, height / 2 - 15, 80, 30);
    
    ctx.beginPath();
    ctx.moveTo(160, height / 2);
    ctx.lineTo(200, height / 2 - 40);
    ctx.moveTo(160, height / 2);
    ctx.lineTo(200, height / 2 + 40);
    ctx.strokeStyle = '#666';
    ctx.lineWidth = 3;
    ctx.stroke();
    
    ctx.fillStyle = '#3a3a5a';
    ctx.fillRect(200, height / 2 - 50, 20, 20);
    ctx.fillRect(200, height / 2 + 30, 20, 20);
    ctx.strokeRect(200, height / 2 - 50, 20, 20);
    ctx.strokeRect(200, height / 2 + 30, 20, 20);
    
    this.gateRegions.forEach(region => {
      const x = (region.x / 70) * width - 10;
      const y = (region.y / 50) * height - 12;
      
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fillStyle = region.erosion > 0.5 ? '#ff4444' : 
                       region.erosion > 0.2 ? '#ffaa00' : '#44ff44';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  setupEventListeners() {
    this.unsubscribers = [];
    
    this.unsubscribers.push(
      this.eventBus.on('gate:temperature', (data) => {
        this.gateData.gateTemperature = data.temperature;
        this.gateData.flowRate = data.flowRate || 0;
        this.gateData.pressure = data.pressure || 0;
      })
    );
    
    this.unsubscribers.push(
      this.eventBus.on('gate:erosion', (data) => {
        this.gateData.erosionRate = data.erosionRate;
        this.updateErosionDisplay();
      })
    );
    
    this.unsubscribers.push(
      this.sharedState.subscribe('gate:life', (lifeData) => {
        this.gateData.lifeEstimate = lifeData.estimatedLife;
        this.gateData.thermalFatigue = lifeData.thermalFatigue;
        this.updateLifeDisplay();
      })
    );
  }

  cleanupEventListeners() {
    if (this.unsubscribers) {
      this.unsubscribers.forEach(unsubscribe => unsubscribe());
    }
  }

  startMonitoring() {
    const monitorLoop = () => {
      this.updateDisplay();
      this.updateHistoryChart();
      this.animationId = requestAnimationFrame(monitorLoop);
    };
    
    this.animationId = requestAnimationFrame(monitorLoop);
  }

  updateDisplay() {
    const tempEl = this.container.querySelector('#gate-temp');
    const flowEl = this.container.querySelector('#gate-flow');
    const pressureEl = this.container.querySelector('#gate-pressure');
    const erosionEl = this.container.querySelector('#gate-erosion');
    
    if (tempEl) {
      tempEl.textContent = `${this.gateData.gateTemperature.toFixed(1)} °C`;
      tempEl.className = `data-value ${this.gateData.gateTemperature > this.thresholds.tempCritical ? 'warning' : ''}`;
    }
    
    if (flowEl) {
      flowEl.textContent = `${(this.gateData.flowRate * 1000).toFixed(2)} g/s`;
    }
    
    if (pressureEl) {
      pressureEl.textContent = `${(this.gateData.pressure / 1e6).toFixed(1)} MPa`;
      pressureEl.className = `data-value ${this.gateData.pressure > this.thresholds.pressureHigh ? 'warning' : ''}`;
    }
    
    if (erosionEl) {
      erosionEl.textContent = `${(this.gateData.erosionRate * 1000).toFixed(3)} mm/1000次`;
    }
    
    this.updateStatus();
  }

  updateStatus() {
    const statusEl = this.container.querySelector('#gate-status');
    if (!statusEl) return;
    
    const statusText = statusEl.querySelector('.status-text');
    const statusDot = statusEl.querySelector('.status-dot');
    
    if (this.gateData.gateTemperature > this.thresholds.tempCritical ||
        this.gateData.erosionRate > this.thresholds.erosionCritical) {
      statusText.textContent = '警告';
      statusDot.className = 'status-dot warning';
    } else {
      statusText.textContent = '正常';
      statusDot.className = 'status-dot normal';
    }
  }

  updateErosionDisplay() {
    this.gateRegions.forEach(region => {
      const erosionEl = this.container.querySelector(`#erosion-${region.id}`);
      if (erosionEl) {
        const erosion = Math.random() * 0.3 + this.gateData.erosionRate * 100;
        region.erosion = erosion / 100;
        erosionEl.textContent = `${erosion.toFixed(1)}%`;
        erosionEl.className = `region-erosion ${region.erosion > 0.5 ? 'danger' : region.erosion > 0.2 ? 'warning' : 'normal'}`;
      }
    });
    
    this.drawGateSystem();
  }

  updateLifeDisplay() {
    const fatigueEl = this.container.querySelector('#gate-fatigue-life');
    const erosionEl = this.container.querySelector('#gate-erosion-life');
    const totalEl = this.container.querySelector('#gate-total-life');
    
    if (fatigueEl) {
      const fatigueLife = Math.max(0, 10000 - this.gateData.thermalFatigue * 10000);
      fatigueEl.textContent = `${Math.floor(fatigueLife)} 次`;
    }
    
    if (erosionEl) {
      const erosionLife = this.gateData.erosionRate > 0 ? 
        Math.floor(1 / (this.gateData.erosionRate * 10)) : 10000;
      erosionEl.textContent = `${erosionLife} 次`;
    }
    
    if (totalEl) {
      const totalLife = Math.min(
        fatigueEl ? parseInt(fatigueEl.textContent) : 10000,
        erosionEl ? parseInt(erosionEl.textContent) : 10000
      );
      totalEl.textContent = `${totalLife} 次`;
    }
  }

  updateHistoryChart() {
    const ctx = this.historyCtx;
    const width = this.historyCanvas.width;
    const height = this.historyCanvas.height;
    
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, width, height);
    
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = (height / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    
    this.gateData.history.push({
      time: Date.now(),
      temp: this.gateData.gateTemperature,
      pressure: this.gateData.pressure
    });
    
    if (this.gateData.history.length > 100) {
      this.gateData.history.shift();
    }
    
    if (this.gateData.history.length > 1) {
      ctx.strokeStyle = '#ff6600';
      ctx.lineWidth = 2;
      ctx.beginPath();
      
      this.gateData.history.forEach((point, index) => {
        const x = (index / (this.gateData.history.length - 1)) * width;
        const y = height - (point.temp / 800) * height * 0.8 - height * 0.1;
        
        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      
      ctx.stroke();
      
      ctx.strokeStyle = '#00aaff';
      ctx.beginPath();
      
      this.gateData.history.forEach((point, index) => {
        const x = (index / (this.gateData.history.length - 1)) * width;
        const y = height - (point.pressure / 100e6) * height * 0.8 - height * 0.1;
        
        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      
      ctx.stroke();
    }
  }
}

const gateMonitor = new GateMonitor();

window['gate-monitor'] = {
  bootstrap: () => gateMonitor.bootstrap(),
  mount: (props) => gateMonitor.mount(props),
  unmount: () => gateMonitor.unmount(),
  update: (props) => gateMonitor.update(props)
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = GateMonitor;
}
