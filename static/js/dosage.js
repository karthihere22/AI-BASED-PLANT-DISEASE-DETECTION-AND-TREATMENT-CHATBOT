/* ═══════════════════════════════════════
   LeafAI Pro — Dosage Calculator
   Treatment shopping list + dosage
   ═══════════════════════════════════════ */

const TREATMENT_DB = {
  // Fungal diseases
  "early blight":       { chemicals:[{name:"Mancozeb 75WP",dose:2.5,unit:"g",per:"L",type:"chemical"},{name:"Copper Oxychloride",dose:3,unit:"g",per:"L",type:"chemical"}], organic:[{name:"Neem Oil",dose:5,unit:"ml",per:"L",type:"organic"},{name:"Baking Soda",dose:5,unit:"g",per:"L",type:"organic"}], frequency:"Every 7 days", safety:"Wear gloves & mask" },
  "late blight":        { chemicals:[{name:"Ridomil Gold MZ",dose:2,unit:"g",per:"L",type:"chemical"},{name:"Metalaxyl+Mancozeb",dose:2.5,unit:"g",per:"L",type:"chemical"}], organic:[{name:"Copper Sulphate",dose:3,unit:"g",per:"L",type:"organic"},{name:"Compost Tea",dose:100,unit:"ml",per:"L",type:"organic"}], frequency:"Every 5 days", safety:"Do not apply before rain" },
  "powdery mildew":     { chemicals:[{name:"Sulphur 80WP",dose:3,unit:"g",per:"L",type:"chemical"},{name:"Hexaconazole",dose:1,unit:"ml",per:"L",type:"chemical"}], organic:[{name:"Neem Oil",dose:5,unit:"ml",per:"L",type:"organic"},{name:"Potassium Bicarbonate",dose:5,unit:"g",per:"L",type:"organic"}], frequency:"Every 10 days", safety:"Avoid applying in >30°C heat" },
  "downy mildew":       { chemicals:[{name:"Cymoxanil+Mancozeb",dose:2,unit:"g",per:"L",type:"chemical"},{name:"Copper Hydroxide",dose:3,unit:"g",per:"L",type:"chemical"}], organic:[{name:"Copper Sulphate",dose:4,unit:"g",per:"L",type:"organic"},{name:"Garlic Extract",dose:10,unit:"ml",per:"L",type:"organic"}], frequency:"Every 7 days", safety:"Wear protective clothing" },
  "septoria leaf spot": { chemicals:[{name:"Chlorothalonil",dose:2,unit:"ml",per:"L",type:"chemical"},{name:"Mancozeb 75WP",dose:2.5,unit:"g",per:"L",type:"chemical"}], organic:[{name:"Neem Oil",dose:5,unit:"ml",per:"L",type:"organic"},{name:"Copper Soap",dose:4,unit:"ml",per:"L",type:"organic"}], frequency:"Every 7–10 days", safety:"Keep away from water bodies" },
  "rust":               { chemicals:[{name:"Propiconazole",dose:1,unit:"ml",per:"L",type:"chemical"},{name:"Trifloxystrobin",dose:0.5,unit:"ml",per:"L",type:"chemical"}], organic:[{name:"Sulphur Dust",dose:3,unit:"g",per:"L",type:"organic"},{name:"Neem Oil",dose:5,unit:"ml",per:"L",type:"organic"}], frequency:"Every 14 days", safety:"Avoid inhalation" },
  "leaf blight":        { chemicals:[{name:"Streptomycin Sulphate",dose:0.5,unit:"g",per:"L",type:"chemical"},{name:"Copper Oxychloride",dose:3,unit:"g",per:"L",type:"chemical"}], organic:[{name:"Copper Sulphate",dose:3,unit:"g",per:"L",type:"organic"},{name:"Turmeric Extract",dose:5,unit:"ml",per:"L",type:"organic"}], frequency:"Every 7 days", safety:"Rotate chemicals to avoid resistance" },
  "default":            { chemicals:[{name:"Mancozeb 75WP",dose:2.5,unit:"g",per:"L",type:"chemical"},{name:"Copper Oxychloride",dose:3,unit:"g",per:"L",type:"chemical"}], organic:[{name:"Neem Oil",dose:5,unit:"ml",per:"L",type:"organic"},{name:"Garlic Spray",dose:10,unit:"ml",per:"L",type:"organic"}], frequency:"Every 10 days", safety:"Always read label before use" }
};

function getDiseaseKey(diseaseName) {
  if (!diseaseName) return 'default';
  const lower = diseaseName.toLowerCase();
  for (const key of Object.keys(TREATMENT_DB)) {
    if (lower.includes(key)) return key;
  }
  return 'default';
}

function renderDosageCalculator(diseaseName, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const key  = getDiseaseKey(diseaseName);
  const data = TREATMENT_DB[key] || TREATMENT_DB['default'];

  container.innerHTML = `
    <div class="dos-header">
      <div class="dos-icon">⚗️</div>
      <div>
        <div class="dos-title">Treatment Dosage Calculator</div>
        <div class="dos-sub">For: <strong>${diseaseName || 'General treatment'}</strong></div>
      </div>
    </div>

    <div class="dos-inputs">
      <div class="dos-input-group">
        <label class="dos-label">Garden Area</label>
        <div class="dos-input-row">
          <input type="number" id="dos-area" value="10" min="1" max="10000" oninput="recalcDose()" class="dos-input"/>
          <select id="dos-area-unit" onchange="recalcDose()" class="dos-select">
            <option value="sqm">sq.m</option>
            <option value="sqft">sq.ft</option>
            <option value="acre">acres</option>
            <option value="hectare">hectares</option>
          </select>
        </div>
      </div>
      <div class="dos-input-group">
        <label class="dos-label">Water Volume</label>
        <div class="dos-input-row">
          <input type="number" id="dos-water" value="10" min="1" max="1000" oninput="recalcDose()" class="dos-input"/>
          <select id="dos-water-unit" onchange="recalcDose()" class="dos-select">
            <option value="L">Liters</option>
            <option value="mL">mL</option>
            <option value="gallon">Gallons</option>
          </select>
        </div>
      </div>
    </div>

    <div class="dos-toggle">
      <button class="dos-tab active" id="tab-chem" onclick="switchTab('chemical')">🧪 Chemical</button>
      <button class="dos-tab" id="tab-org"  onclick="switchTab('organic')">🌱 Organic</button>
    </div>

    <div class="dos-results" id="dos-results"></div>

    <div class="dos-info">
      <div class="dos-info-row"><span>⏰</span><span><strong>Frequency:</strong> ${data.frequency}</span></div>
      <div class="dos-info-row"><span>⚠️</span><span><strong>Safety:</strong> ${data.safety}</span></div>
    </div>
  `;

  // Store data globally for recalc
  window._dosData = data;
  window._dosTab  = 'chemical';
  recalcDose();
}

function switchTab(type) {
  window._dosTab = type;
  document.getElementById('tab-chem').classList.toggle('active', type === 'chemical');
  document.getElementById('tab-org').classList.toggle('active',  type === 'organic');
  recalcDose();
}

function recalcDose() {
  const data = window._dosData;
  if (!data) return;

  let waterL = parseFloat(document.getElementById('dos-water')?.value || 10);
  const wUnit = document.getElementById('dos-water-unit')?.value || 'L';
  if (wUnit === 'mL') waterL /= 1000;
  if (wUnit === 'gallon') waterL *= 3.785;

  const items = window._dosTab === 'chemical' ? data.chemicals : data.organic;
  const res = document.getElementById('dos-results');
  if (!res) return;

  res.innerHTML = items.map(item => {
    const amount = (item.dose * waterL).toFixed(1);
    const color  = item.type === 'organic' ? '#00ff87' : '#ffd600';
    return `
      <div class="dos-item">
        <div class="dos-item-left">
          <div class="dos-item-icon" style="background:${color}22;border-color:${color}44;color:${color};">
            ${item.type === 'organic' ? '🌿' : '🧪'}
          </div>
          <div>
            <div class="dos-item-name">${item.name}</div>
            <div class="dos-item-type">${item.type === 'organic' ? 'Organic · Safe' : 'Chemical · Effective'}</div>
          </div>
        </div>
        <div class="dos-item-right">
          <div class="dos-item-amount">${amount} ${item.unit}</div>
          <div class="dos-item-per">per ${waterL.toFixed(0)}L water</div>
        </div>
      </div>`;
  }).join('');
}

function findNearbyShops(lat, lng) {
  // Opens Google Maps with agricultural shops query
  const query = encodeURIComponent('agricultural fertilizer pesticide shop near me');
  const url = lat && lng
    ? `https://www.google.com/maps/search/${query}/@${lat},${lng},14z`
    : `https://www.google.com/maps/search/${query}`;
  window.open(url, '_blank');
}

function getNearbyShopsWithLocation() {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      pos => findNearbyShops(pos.coords.latitude, pos.coords.longitude),
      ()  => findNearbyShops(null, null)
    );
  } else {
    findNearbyShops(null, null);
  }
}

window.renderDosageCalculator = renderDosageCalculator;
window.recalcDose             = recalcDose;
window.switchTab              = switchTab;
window.getNearbyShopsWithLocation = getNearbyShopsWithLocation;
