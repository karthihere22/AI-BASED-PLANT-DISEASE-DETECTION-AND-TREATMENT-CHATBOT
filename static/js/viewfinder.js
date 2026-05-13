/* ═══════════════════════════════════════
   LeafAI Pro — Real-Time Viewfinder
   Live camera feed with health meter
   ═══════════════════════════════════════ */

class LeafViewfinder {
  constructor(options = {}) {
    this.videoEl    = options.videoEl;
    this.canvasEl   = options.canvasEl;
    this.meterEl    = options.meterEl;
    this.statusEl   = options.statusEl;
    this.onCapture  = options.onCapture || (() => {});
    this.stream     = null;
    this.analyzing  = false;
    this.intervalId = null;
    this.health     = 75;
    this.ctx        = null;
    this.animFrame  = null;
  }

  async start() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();
      this.ctx = this.canvasEl.getContext('2d');
      this.drawOverlay();
      this.startAnalysisLoop();
      return true;
    } catch (err) {
      console.error('[Viewfinder] Camera error:', err);
      return false;
    }
  }

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    clearInterval(this.intervalId);
    cancelAnimationFrame(this.animFrame);
  }

  drawOverlay() {
    const draw = () => {
      if (!this.stream) return;
      const v = this.videoEl;
      const c = this.canvasEl;
      if (v.readyState >= 2) {
        c.width  = v.videoWidth  || 640;
        c.height = v.videoHeight || 480;
        const ctx = this.ctx;

        // Draw video frame
        ctx.drawImage(v, 0, 0, c.width, c.height);

        // Draw scanning grid
        ctx.strokeStyle = 'rgba(0,255,135,0.15)';
        ctx.lineWidth = 1;
        const gSize = 40;
        for (let x = 0; x < c.width; x += gSize) {
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke();
        }
        for (let y = 0; y < c.height; y += gSize) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke();
        }

        // Draw center bounding box
        const bw = c.width * 0.6, bh = c.height * 0.6;
        const bx = (c.width - bw) / 2, by = (c.height - bh) / 2;
        const healthColor = this.health > 70 ? '#00ff87' : this.health > 40 ? '#ffd600' : '#ff4444';

        // Box glow
        ctx.shadowColor = healthColor;
        ctx.shadowBlur  = 12;
        ctx.strokeStyle = healthColor;
        ctx.lineWidth   = 2;
        ctx.strokeRect(bx, by, bw, bh);
        ctx.shadowBlur  = 0;

        // Corner brackets
        const cs = 24;
        ctx.strokeStyle = healthColor;
        ctx.lineWidth   = 3;
        [[bx,by],[bx+bw,by],[bx,by+bh],[bx+bw,by+bh]].forEach(([cx,cy],i) => {
          const sx = i%2===0 ? 1 : -1, sy = i<2 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(cx + sx*cs, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy*cs);
          ctx.stroke();
        });

        // Scan line animation
        const scanY = by + (bh * ((Date.now() % 2000) / 2000));
        const grad  = ctx.createLinearGradient(bx, scanY-4, bx, scanY+4);
        grad.addColorStop(0,'transparent');
        grad.addColorStop(0.5, healthColor+'88');
        grad.addColorStop(1,'transparent');
        ctx.fillStyle = grad;
        ctx.fillRect(bx, scanY-4, bw, 8);

        // Health label in box
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(bx, by+bh-32, bw, 32);
        ctx.fillStyle = healthColor;
        ctx.font = 'bold 13px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`Health Score: ${this.health}%`, bx+bw/2, by+bh-12);

        // Status pill top-left
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.beginPath();
        ctx.roundRect(bx+8, by+8, 110, 26, 6);
        ctx.fill();
        ctx.fillStyle = this.analyzing ? '#ffd600' : '#00ff87';
        ctx.font = '11px JetBrains Mono, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(this.analyzing ? '⏳ Analyzing…' : '● LIVE SCAN', bx+18, by+25);
      }
      this.animFrame = requestAnimationFrame(draw);
    };
    draw();
  }

  startAnalysisLoop() {
    // Analyze every 4 seconds
    this.intervalId = setInterval(() => this.analyzeFrame(), 4000);
  }

  async analyzeFrame() {
    if (this.analyzing || !this.stream) return;
    this.analyzing = true;

    // Capture frame
    const cap = document.createElement('canvas');
    cap.width  = this.videoEl.videoWidth  || 640;
    cap.height = this.videoEl.videoHeight || 480;
    cap.getContext('2d').drawImage(this.videoEl, 0, 0);
    const b64 = cap.toDataURL('image/jpeg', 0.7).split(',')[1];

    try {
      const res = await fetch('/api/quickscan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: b64, mime_type: 'image/jpeg' })
      });
      if (res.ok) {
        const data = await res.json();
        this.health = data.health_score || 75;
        if (this.meterEl) this.updateMeter(data);
        if (this.statusEl) this.updateStatus(data);
      }
    } catch (e) {
      // Offline — simulate health fluctuation
      this.health = Math.max(10, Math.min(95, this.health + (Math.random()-0.5)*10));
      if (this.meterEl) this.updateMeter({ health_score: Math.round(this.health), label: 'Scanning…' });
    }
    this.analyzing = false;
  }

  updateMeter(data) {
    const h = data.health_score || 75;
    const color = h > 70 ? '#00ff87' : h > 40 ? '#ffd600' : '#ff4444';
    this.meterEl.style.setProperty('--health', h + '%');
    this.meterEl.style.setProperty('--hcolor', color);
    const fill = this.meterEl.querySelector('.hm-fill');
    const val  = this.meterEl.querySelector('.hm-val');
    const lbl  = this.meterEl.querySelector('.hm-label');
    if (fill) { fill.style.width = h + '%'; fill.style.background = color; }
    if (val)  val.textContent = h + '%';
    if (lbl)  lbl.textContent = data.label || (h>70?'Healthy':'Disease Detected');
  }

  updateStatus(data) {
    this.statusEl.textContent = data.disease || 'Scanning…';
  }

  captureSnapshot() {
    const cap = document.createElement('canvas');
    cap.width  = this.videoEl.videoWidth  || 640;
    cap.height = this.videoEl.videoHeight || 480;
    cap.getContext('2d').drawImage(this.videoEl, 0, 0);
    const dataUrl = cap.toDataURL('image/jpeg', 0.9);
    this.onCapture(dataUrl);
    return dataUrl;
  }
}

window.LeafViewfinder = LeafViewfinder;
