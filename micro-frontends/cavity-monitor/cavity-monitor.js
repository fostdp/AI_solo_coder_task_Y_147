class CavityMonitor {
  constructor() {
    this.container = null;
    this.eventBus = null;
    this.sharedState = null;
    this.canvas = null;
    this.ctx = null;
    this.animationId = null;
    
    this.cavityData = {
      temperature: 0,
      stress: 0,
      damage: 0,
      lifePrediction: 0,
      crackLocations: [],
      hotSpots: [],
      history: []
    };
    
    this.monitoringRegions = [
      { id: 'top-left', name: '左上圆角', x: 32, y: 18, severity: 0 },
      { id: 'top-right', name: '右上圆角', x: 48, y: 18, severity: 0 },
      { id: 'bottom-left', name: '左下圆角', x: 32, y: 42, severity: 0 },
      { id: 'bottom-right', name: '右下圆角', x: 48, y: 42, severity: 0 },
      { id: 'center', name: '型腔中心', x: 40, y: 30, severity: 0 }
    ];
    
    this.thresholds = {
      temperatureHigh: 500,
      stressHigh: 400e6,
      damageCritical: 0.7,
      lifeCritical: 500
    };
  }

  async bootstrap() {
    console.log('[CavityMonitor] Bootstrap...');
    return Promise.resolve();
  }

  async mount(props) {
    console.log('[CavityMonitor] Mounting...');
    
    this.container = props.container;
    this.eventBus = props.eventBus;
    this.sharedState = props.sharedState;
    
    this.render();
    this.setupEventListeners();
    this.startMonitoring();
    
    return Promise.resolve();
  }

  async unmount() {
    console.log('[CavityMonitor] Unmounting...');
    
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
    console.log('[CavityMonitor] Updating...');
    
    if (props.cavityData) {
      this.cavityData = { ...this.cavityData, ...props.cavityData };
      this.updateDisplay();
    }
    
    return Promise.resolve();
  }

  render() {
    this.container.innerHTML = `
      <div class="cavity-monitor">
        <header class="monitor-header">
          <h2>模具型腔监测</h2>
          <div class="status-indicator" id="cavity-status">
            <span class="status-dot"></span>
            <span class="status-text">正常</span>
          </div>
        </header>
        
        <div class="monitor-content">
          <div class="canvas-container">
            <canvas id="cavity-canvas" width="400" height="300"></canvas>
            <div class="canvas-overlay">
              <div class="legend">
                <div class="legend-item">
                  <span class="legend-color" style="background: #ff4444;"></span>
                  <span>高风险区域</span>
                </div>
                <div class="legend-item">
                  <span class="legend-color" style="background: #ffaa00;"></span>
                  <span>中风险区域</span>
                </div>
                <div class="legend-item">
                  <span class="legend-color" style="background: #44ff44;"></span>
                  <span>低风险区域</span>
                </div>
              </div>
            </div>
          </div>
          
          <div class="data-panel">
            <div class="data-section">
              <h3>实时数据</h3>
              <div class="data-grid">
                <div class="data-item">
                  <span class="data-label">最高温度</span>
                  <span class="data-value" id="cavity-temp">-- °C</span>
                </div>
                <div class="data-item">
                  <span class="data-label">最大应力</span>
                  <span class="data-value" id="cavity-stress">-- MPa</span>
                </div>
                <div class="data-item">
                  <span class="data-label">累计损伤</span>
                  <span class="data-value" id="cavity-damage">-- %</span>
                </div>
                <div class="data-item">
                  <span class="data-label">剩余寿命</span>
                  <span class="data-value" id="cavity-life">-- 次</span>
                </div>
              </div>
            </div>
            
            <div class="data-section">
              <h3>监测区域</h3>
              <div class="region-list" id="region-list">
                ${this.monitoringRegions.map(region => `
                  <div class="region-item" data-region="${region.id}">
                    <span class="region-name">${region.name}</span>
                    <span class="region-severity" id="severity-${region.id}">--</span>
                  </div>
                `).join('')}
              </div>
            </div>
            
            <div class="data-section">
              <h3>裂纹监测</h3>
              <div class="crack-list" id="crack-list">
                <div class="no-cracks">暂无裂纹信息</div>
              </div>
            </div>
          </div>
        </div>
        
        <div class="history-chart">
          <h3>应力历史曲线</h3>
          <canvas id="history-canvas" width="800" height="150"></canvas>
        </div>
      </div>
    `;
    
    this.canvas = this.container.querySelector('#cavity-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.historyCanvas = this.container.querySelector('#history-canvas');
    this.historyCtx = this.historyCanvas.getContext('2d');
    
    this.drawCavity();
  }

  drawCavity() {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, width, height);
    
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 20) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    
    const cavityX = 80;
    const cavityY = 60;
    const cavityW = 240;
    const cavityH = 180;
    const radius = 30;
    
    ctx.fillStyle = '#2a2a4a';
    ctx.beginPath();
    ctx.moveTo(cavityX + radius, cavityY);
    ctx.lineTo(cavityX + cavityW - radius, cavityY);
    ctx.quadraticCurveTo(cavityX + cavityW, cavityY, cavityX + cavityW, cavityY + radius);
    ctx.lineTo(cavityX + cavityW, cavityY + cavityH - radius);
    ctx.quadraticCurveTo(cavityX + cavityW, cavityY + cavityH, cavityX + cavityW - radius, cavityY + cavityH);
    ctx.lineTo(cavityX + radius, cavityY + cavityH);
    ctx.quadraticCurveTo(cavityX, cavityY + cavityH, cavityX, cavityY + cavityH - radius);
    ctx.lineTo(cavityX, cavityY + radius);
    ctx.quadraticCurveTo(cavityX, cavityY, cavityX + radius, cavityY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#666';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    this.monitoringRegions.forEach(region => {
      const x = cavityX + (region.x / 80) * cavityW - 20;
      const y = cavityY + (region.y / 60) * cavityH - 15;
      
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fillStyle = region.severity > 0.7 ? '#ff4444' : 
                       region.severity > 0.4 ? '#ffaa00' : '#44ff44';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  setupEventListeners() {
    this.unsubscribers = [];
    
    this.unsubscribers.push(
      this.eventBus.on('temperature:update', (data) => {
        this.cavityData.temperature = data.maxTemp;
        this.updateRegionSeverity();
      })
    );
    
    this.unsubscribers.push(
      this.eventBus.on('stress:update', (data) => {
        this.cavityData.stress = data.maxStress;
        this.updateRegionSeverity();
      })
    );
    
    this.unsubscribers.push(
      this.eventBus.on('damage:update', (data) => {
        this.cavityData.damage = data.totalDamage;
        this.cavityData.crackLocations = data.cracks || [];
        this.updateCrackDisplay();
      })
    );
    
    this.unsubscribers.push(
      this.eventBus.on('life:update', (data) => {
        this.cavityData.lifePrediction = data.remainingLife;
        this.updateLifeDisplay();
      })
    );
    
    this.unsubscribers.push(
      this.sharedState.subscribe('cavity:hotspots', (hotspots) => {
        this.cavityData.hotSpots = hotspots;
        this.updateHotspotDisplay();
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
    const tempEl = this.container.querySelector('#cavity-temp');
    const stressEl = this.container.querySelector('#cavity-stress');
    const damageEl = this.container.querySelector('#cavity-damage');
    const lifeEl = this.container.querySelector('#cavity-life');
    
    if (tempEl) {
      tempEl.textContent = `${this.cavityData.temperature.toFixed(1)} °C`;
      tempEl.className = `data-value ${this.cavityData.temperature > this.thresholds.temperatureHigh ? 'warning' : ''}`;
    }
    
    if (stressEl) {
      stressEl.textContent = `${(this.cavityData.stress / 1e6).toFixed(1)} MPa`;
      stressEl.className = `data-value ${Math.abs(this.cavityData.stress) > this.thresholds.stressHigh ? 'warning' : ''}`;
    }
    
    if (damageEl) {
      damageEl.textContent = `${(this.cavityData.damage * 100).toFixed(2)} %`;
      damageEl.className = `data-value ${this.cavityData.damage > this.thresholds.damageCritical ? 'danger' : this.cavityData.damage > 0.4 ? 'warning' : ''}`;
    }
    
    if (lifeEl) {
      lifeEl.textContent = `${this.cavityData.lifePrediction} 次`;
      lifeEl.className = `data-value ${this.cavityData.lifePrediction < this.thresholds.lifeCritical ? 'danger' : ''}`;
    }
    
    this.updateStatus();
  }

  updateStatus() {
    const statusEl = this.container.querySelector('#cavity-status');
    if (!statusEl) return;
    
    const statusText = statusEl.querySelector('.status-text');
    const statusDot = statusEl.querySelector('.status-dot');
    
    if (this.cavityData.damage > this.thresholds.damageCritical || 
        this.cavityData.lifePrediction < this.thresholds.lifeCritical) {
      statusText.textContent = '危险';
      statusDot.className = 'status-dot danger';
    } else if (this.cavityData.temperature > this.thresholds.temperatureHigh ||
               Math.abs(this.cavityData.stress) > this.thresholds.stressHigh) {
      statusText.textContent = '警告';
      statusDot.className = 'status-dot warning';
    } else {
      statusText.textContent = '正常';
      statusDot.className = 'status-dot normal';
    }
  }

  updateRegionSeverity() {
    this.monitoringRegions.forEach(region => {
      const severityEl = this.container.querySelector(`#severity-${region.id}`);
      if (severityEl) {
        const severity = Math.random() * 0.5 + (this.cavityData.damage * 0.5);
        region.severity = severity;
        severityEl.textContent = `${(severity * 100).toFixed(0)}%`;
        severityEl.className = `region-severity ${severity > 0.7 ? 'danger' : severity > 0.4 ? 'warning' : 'normal'}`;
      }
    });
    
    this.drawCavity();
  }

  updateCrackDisplay() {
    const crackList = this.container.querySelector('#crack-list');
    if (!crackList) return;
    
    if (this.cavityData.crackLocations.length === 0) {
      crackList.innerHTML = '<div class="no-cracks">暂无裂纹信息</div>';
      return;
    }
    
    crackList.innerHTML = this.cavityData.crackLocations.map(crack => `
      <div class="crack-item">
        <div class="crack-location">位置: (${crack.x}, ${crack.y})</div>
        <div class="crack-severity">严重度: ${(crack.severity * 100).toFixed(0)}%</div>
        <div class="crack-length">长度: ${(crack.length * 1000).toFixed(2)} mm</div>
      </div>
    `).join('');
  }

  updateLifeDisplay() {
    const lifeEl = this.container.querySelector('#cavity-life');
    if (lifeEl) {
      lifeEl.textContent = `${this.cavityData.lifePrediction} 次`;
    }
  }

  updateHotspotDisplay() {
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
    
    this.cavityData.history.push({
      time: Date.now(),
      stress: this.cavityData.stress,
      temp: this.cavityData.temperature
    });
    
    if (this.cavityData.history.length > 100) {
      this.cavityData.history.shift();
    }
    
    if (this.cavityData.history.length > 1) {
      ctx.strokeStyle = '#ff6600';
      ctx.lineWidth = 2;
      ctx.beginPath();
      
      this.cavityData.history.forEach((point, index) => {
        const x = (index / (this.cavityData.history.length - 1)) * width;
        const y = height - (point.stress / 600e6) * height * 0.8 - height * 0.1;
        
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

const cavityMonitor = new CavityMonitor();

window['cavity-monitor'] = {
  bootstrap: () => cavityMonitor.bootstrap(),
  mount: (props) => cavityMonitor.mount(props),
  unmount: () => cavityMonitor.unmount(),
  update: (props) => cavityMonitor.update(props)
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = CavityMonitor;
}
