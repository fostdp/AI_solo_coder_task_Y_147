class DieCastingSimulator {
  constructor() {
    this.thermalModel = new ThermalModel(80, 60);
    this.stressModel = new StressModel(this.thermalModel);
    this.fatigueModel = new FatigueModel(this.stressModel);

    this.currentView = 'temperature';
    this.isRunning = false;
    this.isPaused = false;
    this.simSpeed = 2;
    this.animationId = null;
    this.currentParamId = null;

    this.cyclePhase = 'idle';
    this.cycleTime = 0;
    this.stageStartTime = 0;
    this.totalCycleTime = 0;
    this.tempHistory = [];
    this.stressHistory = [];

    this.tempMaxHistory = [];
    this.stressMaxHistory = [];

    this.initCanvas();
    this.initControls();
    this.initEventListeners();
    this.loadSavedParams();
    this.render();
  }

  initCanvas() {
    this.moldCanvas = document.getElementById('moldCanvas');
    this.moldCtx = this.moldCanvas.getContext('2d');
    this.tempChart = document.getElementById('tempChart');
    this.tempChartCtx = this.tempChart.getContext('2d');
    this.stressChart = document.getElementById('stressChart');
    this.stressChartCtx = this.stressChart.getContext('2d');

    this.cellWidth = this.moldCanvas.width / this.thermalModel.gridSizeX;
    this.cellHeight = this.moldCanvas.height / this.thermalModel.gridSizeY;
  }

  initControls() {
    this.pouringTempSlider = document.getElementById('pouringTemp');
    this.coolingTimeSlider = document.getElementById('coolingTime');
    this.moldInitTempSlider = document.getElementById('moldInitTemp');
    this.ejectionTempSlider = document.getElementById('ejectionTemp');
    this.simSpeedSlider = document.getElementById('simSpeed');

    this.startBtn = document.getElementById('startBtn');
    this.pauseBtn = document.getElementById('pauseBtn');
    this.resetBtn = document.getElementById('resetBtn');
    this.stepBtn = document.getElementById('stepBtn');
    this.saveBtn = document.getElementById('saveBtn');
    this.loadBtn = document.getElementById('loadBtn');
    this.snapshotBtn = document.getElementById('snapshotBtn');

    this.paramNameInput = document.getElementById('paramName');
    this.paramsList = document.getElementById('paramsList');
  }

  initEventListeners() {
    this.pouringTempSlider.addEventListener('input', () => this.updateParamDisplay());
    this.coolingTimeSlider.addEventListener('input', () => this.updateParamDisplay());
    this.moldInitTempSlider.addEventListener('input', () => this.updateParamDisplay());
    this.ejectionTempSlider.addEventListener('input', () => this.updateParamDisplay());
    this.simSpeedSlider.addEventListener('input', () => {
      this.simSpeed = parseFloat(this.simSpeedSlider.value);
      document.getElementById('simSpeedValue').textContent = this.simSpeed + 'x';
    });

    this.startBtn.addEventListener('click', () => this.startSimulation());
    this.pauseBtn.addEventListener('click', () => this.togglePause());
    this.resetBtn.addEventListener('click', () => this.resetSimulation());
    this.stepBtn.addEventListener('click', () => this.stepSimulation());
    this.saveBtn.addEventListener('click', () => this.saveParams());
    this.loadBtn.addEventListener('click', () => this.loadSavedParams());
    this.snapshotBtn.addEventListener('click', () => this.saveSnapshot());

    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        this.currentView = e.target.dataset.view;
        this.updateColorBar();
        this.render();
      });
    });

    this.updateParamDisplay();
  }

  updateParamDisplay() {
    document.getElementById('pouringTempValue').textContent = this.pouringTempSlider.value;
    document.getElementById('coolingTimeValue').textContent = this.coolingTimeSlider.value;
    document.getElementById('moldInitTempValue').textContent = this.moldInitTempSlider.value;
    document.getElementById('ejectionTempValue').textContent = this.ejectionTempSlider.value;

    this.thermalModel.setParams({
      pouringTemp: parseFloat(this.pouringTempSlider.value),
      coolingTime: parseFloat(this.coolingTimeSlider.value),
      moldInitTemp: parseFloat(this.moldInitTempSlider.value),
      ejectionTemp: parseFloat(this.ejectionTempSlider.value)
    });
  }

  startSimulation() {
    if (this.isRunning && !this.isPaused) return;

    if (!this.isRunning) {
      this.isRunning = true;
      this.startNewCycle();
    }

    this.isPaused = false;
    this.startBtn.disabled = true;
    this.pauseBtn.disabled = false;
    this.animate();
  }

  togglePause() {
    this.isPaused = !this.isPaused;
    this.pauseBtn.textContent = this.isPaused ? '▶ 继续' : '⏸ 暂停';
    if (!this.isPaused) {
      this.animate();
    }
  }

  resetSimulation() {
    this.stopAnimation();
    this.isRunning = false;
    this.isPaused = false;
    this.cyclePhase = 'idle';
    this.cycleTime = 0;
    this.tempHistory = [];
    this.stressHistory = [];
    this.tempMaxHistory = [];
    this.stressMaxHistory = [];

    this.thermalModel.initGrid();
    this.fatigueModel.reset();

    this.startBtn.disabled = false;
    this.pauseBtn.disabled = true;
    this.pauseBtn.textContent = '⏸ 暂停';

    this.updateCycleIndicator();
    this.updateDataDisplay();
    this.render();
  }

  stepSimulation() {
    if (!this.isRunning) {
      this.isRunning = true;
      this.startNewCycle();
    }
    this.simulateStep();
    this.render();
  }

  stopAnimation() {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
  }

  animate() {
    if (!this.isRunning || this.isPaused) return;

    this.simulateStep();
    this.render();

    const delay = 16 / this.simSpeed;
    setTimeout(() => {
      this.animationId = requestAnimationFrame(() => this.animate());
    }, delay);
  }

  startNewCycle() {
    this.cyclePhase = 'pouring';
    this.cycleTime = 0;
    this.stageStartTime = 0;
    this.totalCycleTime = 0;

    this.fatigueModel.startNewCycle();
    this.thermalModel.startCasting();

    this.stressModel.calculateStress();

    this.updateCycleIndicator();
  }

  simulateStep() {
    const dt = 0.05 * this.simSpeed;
    this.cycleTime += dt;
    this.stageStartTime += dt;
    this.totalCycleTime += dt;

    const coolingTime = this.thermalModel.params.coolingTime;
    const stageDurations = {
      pouring: 1.0,
      filling: 1.5,
      cooling: coolingTime,
      ejection: 1.0,
      spraying: 1.5
    };

    this.thermalModel.update();
    const stressInfo = this.stressModel.calculateStress(dt);
    this.fatigueModel.updateCycleStress();

    const currentTemp = this.thermalModel.getCavitySurfaceTemp();
    const surfaceMaxTemp = this.thermalModel.maxTemp;
    const surfaceMinTemp = this.thermalModel.minTemp;

    this.tempMaxHistory.push({ time: this.totalCycleTime, value: surfaceMaxTemp });
    this.stressMaxHistory.push({ time: this.totalCycleTime, value: stressInfo.maxStress });

    if (this.tempMaxHistory.length > 500) {
      this.tempMaxHistory.shift();
      this.stressMaxHistory.shift();
    }

    if (this.stageStartTime >= stageDurations[this.cyclePhase]) {
      this.transitionToNextStage();
    }

    if (this.cyclePhase === 'cooling' && currentTemp <= this.thermalModel.params.ejectionTemp) {
      this.transitionToStage('ejection');
    }

    this.updateDataDisplay();
  }

  transitionToNextStage() {
    const phases = ['pouring', 'filling', 'cooling', 'ejection', 'spraying'];
    const currentIndex = phases.indexOf(this.cyclePhase);

    if (currentIndex < phases.length - 1) {
      this.transitionToStage(phases[currentIndex + 1]);
    } else {
      this.completeCycle();
    }
  }

  transitionToStage(stage) {
    this.cyclePhase = stage;
    this.stageStartTime = 0;

    if (stage === 'ejection') {
      this.thermalModel.ejectCasting();
    } else if (stage === 'spraying') {
      this.thermalModel.sprayCooling(1.0);
    }

    this.updateCycleIndicator();
  }

  completeCycle() {
    const cycleResult = this.fatigueModel.endCycle();
    this.updateDataDisplay();

    if (this.fatigueModel.remainingLife !== null && this.fatigueModel.remainingLife <= 0) {
      this.stopAnimation();
      this.isRunning = false;
      alert('⚠️ 模具已达到疲劳寿命极限！建议更换模具。');
      this.startBtn.disabled = false;
      this.pauseBtn.disabled = true;
      return;
    }

    this.startNewCycle();
  }

  updateCycleIndicator() {
    const phases = ['pouring', 'filling', 'cooling', 'ejection', 'spraying'];
    const currentIndex = phases.indexOf(this.cyclePhase);

    phases.forEach((phase, index) => {
      const stageEl = document.getElementById(`stage-${phase}`);
      const prevLine = index > 0 ? document.querySelectorAll('.stage-line')[index - 1] : null;

      stageEl.classList.remove('active', 'completed');
      if (prevLine) prevLine.classList.remove('completed');

      if (index < currentIndex) {
        stageEl.classList.add('completed');
        if (prevLine) prevLine.classList.add('completed');
      } else if (index === currentIndex) {
        stageEl.classList.add('active');
      }
    });

    const phaseNames = {
      idle: '待机',
      pouring: '浇注',
      filling: '充型',
      cooling: '冷却',
      ejection: '顶出',
      spraying: '喷涂'
    };
    document.getElementById('cyclePhase').textContent = phaseNames[this.cyclePhase] || '待机';
  }

  updateDataDisplay() {
    document.getElementById('cycleCount').textContent = this.fatigueModel.cycleCount;
    document.getElementById('maxTemp').textContent = this.thermalModel.maxTemp.toFixed(1) + ' °C';
    document.getElementById('minTemp').textContent = this.thermalModel.minTemp.toFixed(1) + ' °C';
    document.getElementById('maxStress').textContent = this.stressModel.maxStress.toFixed(1) + ' MPa';
    document.getElementById('stressRange').textContent = (this.stressModel.maxStress - this.stressModel.minStress).toFixed(1) + ' MPa';
    document.getElementById('fatigueDamage').textContent = (this.fatigueModel.totalDamage * 100).toFixed(2) + '%';

    const remaining = this.fatigueModel.remainingLife;
    document.getElementById('remainingLife').textContent = remaining !== null ? remaining + ' 次' : '-- 次';

    this.updateCrackWarning();
    this.updateColorBar();
  }

  updateCrackWarning() {
    const warningEl = document.getElementById('crackWarning');
    const cracks = this.fatigueModel.getCriticalCracks();

    if (cracks.length === 0) {
      warningEl.innerHTML = '<p class="no-crack">暂无裂纹萌生</p>';
      return;
    }

    let html = '';
    cracks.slice(0, 3).forEach((crack, index) => {
      const locationName = this.getCrackLocationName(crack);
      html += `
        <div class="crack-item">
          <span class="crack-location">📍 ${locationName}</span>
          <div>严重度: ${(crack.severity * 100).toFixed(0)}%</div>
          <div>最大应力: ${Math.abs(crack.maxStress).toFixed(1)} MPa</div>
          <div>萌生于第 ${crack.initiatedAt} 次循环</div>
        </div>
      `;
    });

    if (cracks.length > 3) {
      html += `<p style="color:#e74c3c;font-size:11px;margin-top:5px;">还有 ${cracks.length - 3} 处其他裂纹...</p>`;
    }

    warningEl.innerHTML = html;
  }

  getCrackLocationName(crack) {
    const centerX = this.thermalModel.gridSizeX / 2;
    const centerY = this.thermalModel.gridSizeY / 2;

    let location = '';
    if (crack.x < centerX - 5) location += '左';
    else if (crack.x > centerX + 5) location += '右';
    else location += '中';

    if (crack.y < centerY - 3) location += '上';
    else if (crack.y > centerY + 3) location += '下';
    else location += '部';

    location += '圆角';
    return location;
  }

  updateColorBar() {
    const titleEl = document.getElementById('colorBarTitle');
    const minEl = document.getElementById('colorBarMin');
    const midEl = document.getElementById('colorBarMid');
    const maxEl = document.getElementById('colorBarMax');

    switch(this.currentView) {
      case 'temperature':
        titleEl.textContent = '温度 (°C)';
        minEl.textContent = Math.round(this.thermalModel.minTemp);
        maxEl.textContent = Math.round(this.thermalModel.maxTemp);
        midEl.textContent = Math.round((this.thermalModel.minTemp + this.thermalModel.maxTemp) / 2);
        break;
      case 'stress':
        titleEl.textContent = '应力 (MPa)';
        minEl.textContent = Math.round(this.stressModel.minStress);
        maxEl.textContent = Math.round(this.stressModel.maxStress);
        midEl.textContent = Math.round((this.stressModel.minStress + this.stressModel.maxStress) / 2);
        break;
      case 'fatigue':
        titleEl.textContent = '疲劳损伤';
        minEl.textContent = '0%';
        maxEl.textContent = '100%';
        midEl.textContent = '50%';
        break;
      case 'crack':
        titleEl.textContent = '裂纹严重度';
        minEl.textContent = '0';
        maxEl.textContent = '100%';
        midEl.textContent = '50%';
        break;
    }
  }

  getColor(value, min, max) {
    const ratio = Math.max(0, Math.min(1, (value - min) / (max - min + 0.001)));

    if (ratio < 0.25) {
      const t = ratio / 0.25;
      return `rgb(${Math.round(52 + (46 - 52) * t)}, ${Math.round(152 + (204 - 152) * t)}, ${Math.round(219 + (111 - 219) * t)})`;
    } else if (ratio < 0.5) {
      const t = (ratio - 0.25) / 0.25;
      return `rgb(${Math.round(46 + (241 - 46) * t)}, ${Math.round(204 + (196 - 204) * t)}, ${Math.round(111 + (15 - 111) * t)})`;
    } else if (ratio < 0.75) {
      const t = (ratio - 0.5) / 0.25;
      return `rgb(${Math.round(241 + (230 - 241) * t)}, ${Math.round(196 + (126 - 196) * t)}, ${Math.round(15 + (34 - 15) * t)})`;
    } else {
      const t = (ratio - 0.75) / 0.25;
      return `rgb(${Math.round(230 + (231 - 230) * t)}, ${Math.round(126 + (76 - 126) * t)}, ${Math.round(34 + (60 - 34) * t)})`;
    }
  }

  render() {
    this.renderMoldCanvas();
    this.renderCharts();
  }

  renderMoldCanvas() {
    const ctx = this.moldCtx;
    const { gridSizeX, gridSizeY, temperature, moldMask, cavityMask, castingMask } = this.thermalModel;

    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, this.moldCanvas.width, this.moldCanvas.height);

    let field, min, max;

    switch(this.currentView) {
      case 'temperature':
        field = temperature;
        min = this.thermalModel.minTemp;
        max = this.thermalModel.maxTemp;
        break;
      case 'stress':
        field = this.stressModel.stressField;
        min = this.stressModel.minStress;
        max = this.stressModel.maxStress;
        break;
      case 'fatigue':
        field = this.fatigueModel.damageField;
        min = 0;
        max = 1;
        break;
      case 'crack':
        field = this.fatigueModel.damageField;
        min = 0;
        max = 1;
        break;
    }

    for (let y = 0; y < gridSizeY; y++) {
      for (let x = 0; x < gridSizeX; x++) {
        const px = x * this.cellWidth;
        const py = y * this.cellHeight;

        if (cavityMask[y][x]) {
          if (castingMask[y][x]) {
            ctx.fillStyle = this.getColor(temperature[y][x], 500, 800);
          } else {
            ctx.fillStyle = '#0a0a15';
          }
        } else if (moldMask[y][x]) {
          const value = this.currentView === 'stress' ? field[y][x] / 1e6 : field[y][x];
          ctx.fillStyle = this.getColor(value, min, max);
        } else {
          ctx.fillStyle = '#2a2a4e';
        }

        ctx.fillRect(px, py, this.cellWidth + 0.5, this.cellHeight + 0.5);
      }
    }

    ctx.strokeStyle = '#e94560';
    ctx.lineWidth = 2;
    for (let y = 0; y < gridSizeY; y++) {
      for (let x = 0; x < gridSizeX; x++) {
        if (cavityMask[y][x]) {
          const px = x * this.cellWidth;
          const py = y * this.cellHeight;

          let isBoundary = false;
          const dirs = [[0,1],[0,-1],[1,0],[-1,0]];
          for (let [dx, dy] of dirs) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && nx < gridSizeX && ny >= 0 && ny < gridSizeY) {
              if (!cavityMask[ny][nx]) {
                isBoundary = true;
                break;
              }
            }
          }

          if (isBoundary) {
            ctx.strokeRect(px, py, this.cellWidth, this.cellHeight);
          }
        }
      }
    }

    if (this.currentView === 'crack') {
      const cracks = this.fatigueModel.crackLocations;
      cracks.forEach(crack => {
        const px = crack.x * this.cellWidth + this.cellWidth / 2;
        const py = crack.y * this.cellHeight + this.cellHeight / 2;
        const size = 5 + crack.severity * 15;

        ctx.strokeStyle = `rgba(231, 76, 60, ${0.5 + crack.severity * 0.5})`;
        ctx.lineWidth = 2 + crack.severity * 3;

        ctx.beginPath();
        ctx.moveTo(px - size, py - size * 0.5);
        ctx.lineTo(px + size * 0.3, py + size * 0.3);
        ctx.moveTo(px + size * 0.3, py - size * 0.3);
        ctx.lineTo(px - size * 0.2, py + size);
        ctx.stroke();

        ctx.fillStyle = '#e74c3c';
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    if (this.currentView === 'stress') {
      const critical = this.stressModel.getCriticalLocations();
      critical.slice(0, 5).forEach(loc => {
        const px = loc.x * this.cellWidth + this.cellWidth / 2;
        const py = loc.y * this.cellHeight + this.cellHeight / 2;

        ctx.strokeStyle = 'rgba(255, 215, 0, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 15, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 215, 0, 0.9)';
        ctx.font = 'bold 10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(loc.maxStress.toFixed(0) + ' MPa', px, py - 20);
      });
    }

    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '12px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('模具本体', 20, 30);
    ctx.fillStyle = '#e94560';
    ctx.fillRect(100, 25, 15, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('型腔/铸件', 125, 30);
    if (castingMask.some(row => row.some(v => v))) {
      ctx.fillStyle = '#f39c12';
      ctx.fillRect(200, 25, 15, 12);
    }
  }

  renderCharts() {
    this.renderTempChart();
    this.renderStressChart();
  }

  renderTempChart() {
    const ctx = this.tempChartCtx;
    const w = this.tempChart.width;
    const h = this.tempChart.height;

    ctx.fillStyle = '#0f0f23';
    ctx.fillRect(0, 0, w, h);

    if (this.tempMaxHistory.length < 2) return;

    const data = this.tempMaxHistory;
    const minT = Math.min(...data.map(d => d.value)) - 20;
    const maxT = Math.max(...data.map(d => d.value)) + 20;
    const rangeT = maxT - minT;

    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = h - (i / 4) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '10px Arial';
      ctx.textAlign = 'right';
      ctx.fillText(Math.round(minT + (i / 4) * rangeT) + '°', w - 5, y - 2);
    }

    ctx.strokeStyle = '#e74c3c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    data.forEach((point, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((point.value - minT) / rangeT) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, 'rgba(231, 76, 60, 0.3)');
    gradient.addColorStop(1, 'rgba(231, 76, 60, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    data.forEach((point, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((point.value - minT) / rangeT) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  }

  renderStressChart() {
    const ctx = this.stressChartCtx;
    const w = this.stressChart.width;
    const h = this.stressChart.height;

    ctx.fillStyle = '#0f0f23';
    ctx.fillRect(0, 0, w, h);

    if (this.stressMaxHistory.length < 2) return;

    const data = this.stressMaxHistory;
    const minS = Math.min(...data.map(d => d.value)) - 50;
    const maxS = Math.max(...data.map(d => d.value)) + 50;
    const rangeS = maxS - minS;

    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = h - (i / 4) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '10px Arial';
      ctx.textAlign = 'right';
      ctx.fillText(Math.round(minS + (i / 4) * rangeS) + ' MPa', w - 5, y - 2);
    }

    const zeroY = h - ((0 - minS) / rangeS) * h;
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(0, zeroY);
    ctx.lineTo(w, zeroY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#3498db';
    ctx.lineWidth = 2;
    ctx.beginPath();
    data.forEach((point, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((point.value - minS) / rangeS) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, 'rgba(52, 152, 219, 0.3)');
    gradient.addColorStop(1, 'rgba(52, 152, 219, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    data.forEach((point, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((point.value - minS) / rangeS) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  }

  async saveParams() {
    const name = this.paramNameInput.value.trim();
    if (!name) {
      alert('请输入工艺方案名称');
      return;
    }

    const params = {
      name,
      pouring_temperature: parseFloat(this.pouringTempSlider.value),
      cooling_time: parseFloat(this.coolingTimeSlider.value),
      mold_initial_temp: parseFloat(this.moldInitTempSlider.value),
      ejection_temp: parseFloat(this.ejectionTempSlider.value),
      cycle_count: this.fatigueModel.cycleCount
    };

    try {
      let response;
      if (this.currentParamId) {
        response = await fetch(`/api/params/${this.currentParamId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params)
        });
      } else {
        response = await fetch('/api/params', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params)
        });
      }

      if (response.ok) {
        const data = await response.json();
        this.currentParamId = data.id;
        alert('✅ 工艺参数保存成功！');
        this.loadSavedParams();
      }
    } catch (err) {
      console.error('保存失败:', err);
      alert('保存失败，请检查服务器连接');
    }
  }

  async loadSavedParams() {
    try {
      const response = await fetch('/api/params');
      if (response.ok) {
        const params = await response.json();
        this.renderParamsList(params);
      }
    } catch (err) {
      console.error('加载失败:', err);
    }
  }

  renderParamsList(params) {
    if (params.length === 0) {
      this.paramsList.innerHTML = '<p style="color:#a0a0a0;font-size:12px;text-align:center;padding:10px;">暂无保存的方案</p>';
      return;
    }

    let html = '';
    params.forEach(param => {
      html += `
        <div class="param-item" data-id="${param.id}">
          <div class="param-item-info">
            <span class="param-item-name">${param.name}</span>
            <span class="param-item-details">
              浇注:${param.pouring_temperature}°C | 冷却:${param.cooling_time}s
            </span>
          </div>
          <button class="param-item-delete" data-id="${param.id}">删除</button>
        </div>
      `;
    });

    this.paramsList.innerHTML = html;

    this.paramsList.querySelectorAll('.param-item').forEach(item => {
      item.addEventListener('click', (e) => {
        if (!e.target.classList.contains('param-item-delete')) {
          this.loadParam(parseInt(item.dataset.id));
        }
      });
    });

    this.paramsList.querySelectorAll('.param-item-delete').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.deleteParam(parseInt(btn.dataset.id));
      });
    });
  }

  async loadParam(id) {
    try {
      const response = await fetch(`/api/params/${id}`);
      if (response.ok) {
        const param = await response.json();
        this.currentParamId = param.id;
        this.paramNameInput.value = param.name;
        this.pouringTempSlider.value = param.pouring_temperature;
        this.coolingTimeSlider.value = param.cooling_time;
        this.moldInitTempSlider.value = param.mold_initial_temp;
        this.ejectionTempSlider.value = param.ejection_temp;
        this.updateParamDisplay();
        alert('✅ 工艺方案加载成功！');
      }
    } catch (err) {
      console.error('加载失败:', err);
    }
  }

  async deleteParam(id) {
    if (!confirm('确定要删除这个工艺方案吗？')) return;

    try {
      const response = await fetch(`/api/params/${id}`, { method: 'DELETE' });
      if (response.ok) {
        if (this.currentParamId === id) {
          this.currentParamId = null;
        }
        this.loadSavedParams();
      }
    } catch (err) {
      console.error('删除失败:', err);
    }
  }

  async saveSnapshot() {
    if (!this.currentParamId) {
      alert('请先保存工艺参数方案');
      return;
    }

    const snapshot = {
      cycle_number: this.fatigueModel.cycleCount,
      max_temperature: this.thermalModel.maxTemp,
      min_temperature: this.thermalModel.minTemp,
      max_stress: this.stressModel.maxStress,
      min_stress: this.stressModel.minStress,
      fatigue_damage: this.fatigueModel.totalDamage,
      remaining_life: this.fatigueModel.remainingLife || 0,
      crack_locations: this.fatigueModel.getCrackLocations(),
      temperature_field: this.thermalModel.getTemperatureField(),
      stress_field: this.stressModel.getStressField()
    };

    try {
      const response = await fetch(`/api/params/${this.currentParamId}/snapshots`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot)
      });

      if (response.ok) {
        alert('✅ 寿命快照保存成功！');
      }
    } catch (err) {
      console.error('保存快照失败:', err);
      alert('保存快照失败');
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.simulator = new DieCastingSimulator();
});
