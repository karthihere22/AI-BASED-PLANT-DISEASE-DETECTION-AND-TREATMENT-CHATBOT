/* ═══════════════════════════════════════
   LeafAI Pro — Community Disease Heatmap
   Regional outbreak mapping
   ═══════════════════════════════════════ */

class DiseaseHeatmap {
  constructor(containerId) {
    this.containerId = containerId;
    this.reports     = JSON.parse(localStorage.getItem('leafai_community') || '[]');
    this.userLat     = null;
    this.userLng     = null;
  }

  async init() {
    await this.getUserLocation();
    this.render();
    this.checkOutbreaks();
  }

  getUserLocation() {
    return new Promise(resolve => {
      if (!navigator.geolocation) { resolve(); return; }
      navigator.geolocation.getCurrentPosition(
        pos => { this.userLat = pos.coords.latitude; this.userLng = pos.coords.longitude; resolve(); },
        () => resolve(),
        { timeout: 5000 }
      );
    });
  }

  // Add a new scan report to community data
  addReport(disease, confidence, lat, lng) {
    const report = {
      id: Date.now(),
      disease: disease,
      confidence: confidence,
      lat: lat || this.userLat || 11.0168 + (Math.random()-0.5)*0.5,
      lng: lng || this.userLng || 76.9558 + (Math.random()-0.5)*0.5,
      date: new Date().toISOString(),
      area: this.getAreaName(lat || this.userLat, lng || this.userLng)
    };
    this.reports.unshift(report);
    if (this.reports.length > 200) this.reports = this.reports.slice(0, 200);
    localStorage.setItem('leafai_community', JSON.stringify(this.reports));
    return report;
  }

  getAreaName(lat, lng) {
    // Simple Tamil Nadu area approximation
    if (!lat || !lng) return 'Tamil Nadu';
    const areas = [
      { name:'Coimbatore', lat:11.0168, lng:76.9558, r:0.5 },
      { name:'Chennai',    lat:13.0827, lng:80.2707, r:0.5 },
      { name:'Madurai',    lat:9.9252,  lng:78.1198, r:0.4 },
      { name:'Salem',      lat:11.6643, lng:78.1460, r:0.4 },
      { name:'Trichy',     lat:10.7905, lng:78.7047, r:0.4 },
      { name:'Erode',      lat:11.3410, lng:77.7172, r:0.3 },
    ];
    for (const a of areas) {
      if (Math.abs(lat-a.lat) < a.r && Math.abs(lng-a.lng) < a.r) return a.name;
    }
    return 'Tamil Nadu Region';
  }

  // Group reports by disease + area
  getOutbreakSummary() {
    const groups = {};
    this.reports.forEach(r => {
      const key = `${r.disease}|${r.area}`;
      if (!groups[key]) groups[key] = { disease: r.disease, area: r.area, count: 0, latest: r.date };
      groups[key].count++;
      if (r.date > groups[key].latest) groups[key].latest = r.date;
    });
    return Object.values(groups).sort((a,b) => b.count - a.count);
  }

  checkOutbreaks() {
    const summary = this.getOutbreakSummary();
    const serious  = summary.filter(s => s.count >= 3);
    if (serious.length && 'Notification' in window) {
      Notification.requestPermission().then(perm => {
        if (perm === 'granted') {
          serious.slice(0,1).forEach(s => {
            new Notification('🌿 LeafAI Outbreak Alert', {
              body: `${s.count} reports of ${s.disease} in ${s.area} this week!`,
              icon: '/static/icons/icon-192.png'
            });
          });
        }
      });
    }
  }

  render() {
    const el = document.getElementById(this.containerId);
    if (!el) return;

    const summary = this.getOutbreakSummary();
    const total   = this.reports.length;

    // Add some demo data if empty
    if (total === 0) {
      const demoData = [
        { disease:'Powdery Mildew', area:'Coimbatore', count:7 },
        { disease:'Early Blight',   area:'Erode',      count:4 },
        { disease:'Leaf Blight',    area:'Salem',      count:3 },
        { disease:'Rust Disease',   area:'Madurai',    count:2 },
      ];
      el.innerHTML = this._renderMap(demoData, true);
    } else {
      el.innerHTML = this._renderMap(summary, false);
    }
  }

  _renderMap(data, isDemo) {
    const severityColor = count => count >= 5 ? '#ff4444' : count >= 3 ? '#ffd600' : '#00ff87';
    const severityLabel = count => count >= 5 ? 'Outbreak' : count >= 3 ? 'Alert' : 'Detected';

    return `
      <div class="hmap-header">
        <div>
          <div class="hmap-title">🗺️ Regional Disease Map</div>
          <div class="hmap-sub">${isDemo ? 'Sample data — your scans will appear here' : `${this.reports.length} community reports`}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <div class="hmap-legend"><span style="color:#00ff87">●</span> Low</div>
          <div class="hmap-legend"><span style="color:#ffd600">●</span> Alert</div>
          <div class="hmap-legend"><span style="color:#ff4444">●</span> Outbreak</div>
        </div>
      </div>

      <div class="hmap-india">
        <div class="hmap-svg-wrap">
          ${this._renderSVGMap(data)}
        </div>
      </div>

      <div class="hmap-list">
        ${data.slice(0,6).map(d => `
          <div class="hmap-item">
            <div class="hmap-dot" style="background:${severityColor(d.count)};box-shadow:0 0 8px ${severityColor(d.count)}66;"></div>
            <div class="hmap-item-info">
              <div class="hmap-item-name">${d.disease}</div>
              <div class="hmap-item-area">📍 ${d.area}</div>
            </div>
            <div class="hmap-item-right">
              <div class="hmap-count">${d.count}</div>
              <div class="hmap-sev" style="color:${severityColor(d.count)}">${severityLabel(d.count)}</div>
            </div>
          </div>`).join('')}
        ${data.length === 0 ? '<div style="text-align:center;padding:20px;color:var(--text3);font-size:.82rem;">No community reports yet. Scan plants to contribute!</div>' : ''}
      </div>

      <button class="hmap-btn" onclick="window.open(\'https://www.google.com/maps/search/agricultural+disease+outbreak/@11.0168,76.9558,8z\',\'_blank\')">
        🌍 View Full Map
      </button>`;
  }

  _renderSVGMap(data) {
    // Tamil Nadu simplified SVG map with hotspots
    const hotspots = [
      { name:'Coimbatore', x:120, y:180 },
      { name:'Chennai',    x:290, y:80  },
      { name:'Madurai',    x:200, y:260 },
      { name:'Salem',      x:200, y:140 },
      { name:'Trichy',     x:210, y:200 },
      { name:'Erode',      x:150, y:155 },
    ];

    const severityColor = count => count >= 5 ? '#ff4444' : count >= 3 ? '#ffd600' : '#00ff87';

    const dots = hotspots.map(h => {
      const match = data.find(d => d.area === h.name);
      const color = match ? severityColor(match.count) : 'rgba(0,255,135,0.2)';
      const r = match ? Math.min(6 + match.count*2, 20) : 5;
      return `
        <circle cx="${h.x}" cy="${h.y}" r="${r+4}" fill="${color}" opacity="0.15"/>
        <circle cx="${h.x}" cy="${h.y}" r="${r}" fill="${color}" opacity="0.8"/>
        <text x="${h.x}" y="${h.y+r+12}" text-anchor="middle" font-size="8" fill="rgba(240,255,245,0.6)" font-family="JetBrains Mono">${h.name}</text>
        ${match ? `<text x="${h.x}" y="${h.y+4}" text-anchor="middle" font-size="9" fill="#020e06" font-weight="bold" font-family="JetBrains Mono">${match.count}</text>` : ''}`;
    }).join('');

    return `
      <svg viewBox="0 0 380 320" xmlns="http://www.w3.org/2000/svg" style="width:100%;max-height:220px;">
        <rect width="380" height="320" fill="rgba(3,13,6,0.4)" rx="12"/>
        <!-- Tamil Nadu outline (simplified) -->
        <path d="M100,60 L180,40 L280,55 L320,100 L310,160 L280,220 L240,290 L200,310 L160,285 L130,240 L100,190 L80,140 L90,90 Z"
              fill="rgba(0,255,135,0.05)" stroke="rgba(0,255,135,0.2)" stroke-width="1.5"/>
        ${dots}
        <text x="190" y="20" text-anchor="middle" font-size="10" fill="rgba(240,255,245,0.4)" font-family="JetBrains Mono">TAMIL NADU</text>
      </svg>`;
  }
}

window.DiseaseHeatmap = DiseaseHeatmap;
