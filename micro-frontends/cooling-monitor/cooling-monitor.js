class CoolingMonitor {
  constructor() {
    this.container = null;
    this.eventBus = null;
    this.sharedState = null;
    this.canvas = null;
    this.ctx = null;
    this.animationId = null;
    
    this.coolingData = {
      coolantTemp: 25,
      coolantFlow: 0,
      coolantPressure: 0,
      heatTransferCoeff: 0,
      coolingRate: 0,
      channelStatus: [],
      history: []
    };
    
    this.coolingChannels = [
      { id: 'ch-1', name: '通道1', x: 20, y: 15, status: 'normal', temp: 30 },
      { id: 'ch-2', name: '通道2', x: 80, y: 15, status: 'normal', temp: 30 },
      { id: 'ch-3', name: '通道3', x: 20, y: 85, status: 'normal', temp: 30 },
      { id: 'ch-4', name: '通道4', x: 80, y: 85, status: 'normal', temp: 30 },
      { id: 'ch-5', name: '中心通道', x: 50, y: 50, status: 'normal', temp: 35 }
    ];
    
    this.thresholds = {
      tempHigh: 60,
      flowLow: 0.5,
      efficiencyCritical: 0.7
    };
  }

  async bootstrap() {
    console.log('[CoolingMonitor] Bootstrap...');
    return Promise.resolve();
  }

  async mount(props) {
    console.log('[CoolingMonitor] Mounting...');
    
    this.container = props.container;
    this.eventBus = props.eventBus;
    this.sharedState = props.sharedState;
    
    this.render();
    this.setupEventListeners();
    this.startMonitoring();
    
    return Promise.resolve();
  }

  async unmount() {
    console.log('[CoolingMonitor] Unmounting...');
    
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
    console.log('[CoolingMonitor] Updating...');
    
    if (props.coolingData) {
      this.coolingData = { ...this.coolingData, ...props.coolingData };
      this.updateDisplay();
    }
    
    return Promise.resolve();
  }

  render() {
    this.container.innerHTML = `
      <div class="cooling-monitor">
        <header class="monitor-header">
          <h2>冷却系统监测</h2>
          <div class="status-indicator" id="cooling-status">
            <span class="status-dot"></span>
            <span class="status-text">正常</span>
          </div>
        </header>
        
        <div class="monitor-content">
          <div class="canvas-container">
            <canvas id="cooling-canvas" width="400" height="250"></canvas>
          </div>
          
          <div class="data-panel">
            <div class="data-section">
              <h3>冷却液参数</h3>
              <div class="data-grid">
                <div class="data-item">
                  <span class="data-label">入口温度</span>
                  <span class="data-value" id="coolant-temp-in">-- °C</span>
                </div>
                <div class="data-item">
                  <span class="data-label">出口温度</span>
                  <span class="data-value" id="coolant-temp-out">-- °C</span>
                </div>
                <div class="data-item">
                  <span class="data-label">流量</span>
                  <span class="data-value" id="coolant-flow">-- L/min</span>
                </div>
                <div class="data-item">
                  <span class="data-label">压力</span>
                  <span class="data-value" id="coolant-pressure">-- MPa</span>
                </div>
              </div>
            </div>
            
            <div class="data-section">
              <h3>冷却效率</h3>
              <div class="efficiency-display">
                <div class="efficiency-bar">
                  <div class="efficiency-fill" id="efficiency-fill"></div>
                </div>
                <span class="efficiency-value" id="efficiency-value">-- %</span>
              </div>
              <div class="cooling-rate">
                <span class="rate-label">冷却速率:</span>
                <span class="rate-value" id="cooling-rate">-- °C/s</span>
              </div>
            </div>
            
            <div class="data-section">
              <h3>冷却通道状态</h3>
              <div class="channel-list" id="channel-list">
                ${this.coolingChannels.map(channel => `
                  <div class="channel-item" data-channel="${channel.id}">
                    <span class="channel-name">${channel.name}</span>
                    <span class="channel-status" id="status-${channel.id}">正常</span>
                    <span class="channel-temp" id="temp-${channel.id}">-- °C</span>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
        
        <div class="history-chart">
          <h3>冷却温度历史</h3>
          <canvas id="cooling-history-canvas" width="800" height="120"></canvas>
        </div>
      </div>
    `;
    
    this.canvas = this.container.querySelector('#cooling-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.historyCanvas = this.container.querySelector('#cooling-history-canvas');
    this.historyCtx = this.historyCanvas.getContext('2d');
    
    this.drawCoolingSystem();
  }

  drawCoolingSystem() {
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
    
    ctx.strokeStyle = '#4488ff';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    
    this.coolingChannels.forEach((channel, index) => {
      const x = (channel.x / 100) * width;
      const y = (channel.y / 100) * height;
      
      if (index < this.coolingChannels.length - 1) {
        const nextChannel = this.coolingChannels[(index + 1) % this.coolingChannels.length];
        const nextX = (nextChannel.x / 100) * width;
        const nextY = (nextChannel.y / 100) * height;
        
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(nextX, nextY);
        ctx.stroke();
      }
    });
    
    this.coolingChannels.forEach(channel => {
      const x = (channel.x / 100) * width;
      const y = (channel.y / 100) * height;
      
      ctx.beginPath();
      ctx.arc(x, y, 12, 0, Math.PI * 2);
      ctx.fillStyle = channel.status === 'warning' ? '#ffaa00' : 
                       channel.status === 'critical' ? '#ff4444' : '#4488ff';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
    
    ctx.beginPath();
    ctx.ellipse(width / 2, height / 2, 60, 45, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#666';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  setupEventListeners() {
    this.unsubscribers = [];
    
    this.unsubscribers.push(
      this.eventBus.on('cooling:update', (data) => {
        this.coolingData.coolantTemp = data.inletTemp || 0;
        this.coolingData.coolantFlow = data.flowRate || 0;
        this.coolingData.coolantPressure = data.pressure || 0;
        this.coolingData.heatTransferCoeff = data.heatTransfer || 0;
        this.coolingData.coolingRate = data.coolingRate || 0;
      })
    );
    
    this.unsubscribers.push(
      this.eventBus.on('cooling:channelStatus', (data) => {
        if (data.channels) {
          data.channels.forEach(channelData => {
            const channel = this.coolingChannels.find(c => c.id === channelData.id);
            if (channel) {
              channel.status = channelData.status || 'normal';
              channel.temp = channelData.temp || 30;
            }
          });
          this.updateChannelDisplay();
        }
      })
    );
    
    this.unsubscribers.push(
      this.sharedState.subscribe('cooling:efficiency', (efficiency) => {
        this.updateEfficiencyDisplay(efficiency);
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
    const tempInEl = this.container.querySelector('#coolant-temp-in');
    const tempOutEl = this.container.querySelector('#coolant-temp-out');
    const flowEl = this.container.querySelector('#coolant-flow');
    const pressureEl = this.container.querySelector('#coolant-pressure');
    
    if (tempInEl) {
      tempInEl.textContent = `${this.coolingData.coolantTemp.toFixed(1)} °C`;
    }
    
    if (tempOutEl) {
      const tempOut = this.coolingData.coolantTemp + Math.random() * 20 + 10;
      tempOutEl.textContent = `${tempOut.toFixed(1)} °C`;
    }
    
    if (flowEl) {
      flowEl.textContent = `${(this.coolingData.coolantFlow * 60).toFixed(1)} L/min`;
      flowEl.className = `data-value ${this.coolingData.coolantFlow < this.thresholds.flowLow ? 'warning' : ''}`;
    }
    
    if (pressureEl) {
      pressureEl.textContent = `${(this.coolingData.coolantPressure / 1e6).toFixed(2)} MPa`;
    }
    
    const efficiency = this.calculateEfficiency();
    this.updateEfficiencyDisplay(efficiency);
    
    const rateEl = this.container.querySelector('#cooling-rate');
    if (rateEl) {
      rateEl.textContent = `${this.coolingData.coolingRate.toFixed(1)} °C/s`;
    }
    
    this.updateStatus();
  }

  calculateEfficiency() {
    if (this.coolingData.coolantFlow < 0.1) return 0;
    
    const tempDiff = 20;
    const theoreticalMax = 100;
    const actualHeat = this.coolingData.coolantFlow * 4186 * tempDiff;
    
    return Math.min(100, (actualHeat / (theoreticalMax * 1000)) * 100);
  }

  updateEfficiencyDisplay(efficiency) {
    const fillEl = this.container.querySelector('#efficiency-fill');
    const valueEl = this.container.querySelector('#efficiency-value');
    
    if (fillEl) {
      fillEl.style.width = `${efficiency}%`;
      fillEl.className = `efficiency-fill ${efficiency < 50 ? 'low' : efficiency < 80 ? 'medium' : 'high'}`;
    }
    
    if (valueEl) {
      valueEl.textContent = `${efficiency.toFixed(1)} %`;
    }
  }

  updateStatus() {
    const statusEl = this.container.querySelector('#cooling-status');
    if (!statusEl) return;
    
    const statusText = statusEl.querySelector('.status-text');
    const statusDot = statusEl.querySelector('.status-dot');
    
    const criticalChannel = this.coolingChannels.find(c => c.status === 'critical');
    const warningChannel = this.coolingChannels.find(c => c.status === 'warning');
    
    if (criticalChannel) {
      statusText.textContent = '危险';
      statusDot.className = 'status-dot danger';
    } else if (warningChannel) {
      statusText.textContent = '警告';
      statusDot.className = 'status-dot warning';
    } else {
      statusText.textContent = '正常';
      statusDot.className = 'status-dot normal';
    }
  }

  updateChannelDisplay() {
    this.coolingChannels.forEach(channel => {
      const statusEl = this.container.querySelector(`#status-${channel.id}`);
      const tempEl = this.container.querySelector(`#temp-${channel.id}`);
      
      if (statusEl) {
        const statusText = {
          normal: '正常',
          warning: '警告',
          critical: '危险'
        };
        statusEl.textContent = statusText[channel.status] || '正常';
        statusEl.className = `channel-status ${channel.status}`;
      }
      
      if (tempEl) {
        tempEl.textContent = `${channel.temp.toFixed(1)} °C`;
      }
    });
    
    this.drawCoolingSystem();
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
    
    this.coolingData.history.push({
      time: Date.now(),
      tempIn: this.coolingData.coolantTemp,
      tempOut: this.coolingData.coolantTemp + 15
    });
    
    if (this.coolingData.history.length > 100) {
      this.coolingData.history.shift();
    }
    
    if (this.coolingData.history.length > 1) {
      ctx.strokeStyle = '#00aaff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      
      this.coolingData.history.forEach((point, index) => {
        const x = (index / (this.coolingData.history.length - 1)) * width;
        const y = height - (point.tempIn / 100) * height * 0.8 - height * 0.1;
        
        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      
      ctx.stroke();
      
      ctx.strokeStyle = '#ff6600';
      ctx.beginPath();
      
      this.coolingData.history.forEach((point, index) => {
        const x = (index / (this.coolingData.history.length - 1)) * width;
        const y = height - (point.tempOut / 100) * height * 0.8 - height * 0.1;
        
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

const coolingMonitor = new CoolingMonitor();

window['cooling-monitor'] = {
  bootstrap: () => coolingMonitor.bootstrap(),
  mount: (props) => coolingMonitor.mount(props),
  unmount: () => coolingMonitor.unmount(),
  update: (props) => coolingMonitor.update(props)
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = CoolingMonitor;
}
