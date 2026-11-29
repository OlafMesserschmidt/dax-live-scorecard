const ids = {
  dateInput: document.querySelector('#dateInput'),
  refreshButton: document.querySelector('#refreshButton'),
  closeValue: document.querySelector('#closeValue'),
  dataStatus: document.querySelector('#dataStatus'),
  decisionPanel: document.querySelector('#decisionPanel'),
  radialStage: document.querySelector('#radialStage'),
  connectorSvg: document.querySelector('#connectorSvg'),
  decisionGauge: document.querySelector('#decisionGauge'),
  decisionText: document.querySelector('#decisionText'),
  scoreValue: document.querySelector('#scoreValue'),
  tradingDayStatus: document.querySelector('#tradingDayStatus'),
  decisionDate: document.querySelector('#decisionDate'),
  investmentScore: document.querySelector('#investmentScore'),
  investmentRing: document.querySelector('#investmentRing'),
  marketOutlookScore: document.querySelector('#marketOutlookScore'),
  marketOutlookRing: document.querySelector('#marketOutlookRing'),
  tradingScore: document.querySelector('#tradingScore'),
  tradingRing: document.querySelector('#tradingRing'),
  timingScore: document.querySelector('#timingScore'),
  timingRing: document.querySelector('#timingRing'),
  positiveCount: document.querySelector('#positiveCount'),
  negativeCount: document.querySelector('#negativeCount'),
  neutralCount: document.querySelector('#neutralCount'),
  investmentGrid: document.querySelector('#investmentGrid'),
  marketOutlookGrid: document.querySelector('#marketOutlookGrid'),
  tradingGrid: document.querySelector('#tradingGrid'),
  timingGrid: document.querySelector('#timingGrid'),
  driversBody: document.querySelector('#driversBody')
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

// Maximal erreichbare Punktzahl je Gruppe (Anzahl Strategien × Gewicht).
// Dient als Normalisierungsbasis für die Ring-Gauges der Score-Verteilung.
const GROUP_MAX = {
  investment: 6,     // 6 Strategien × Gewicht 1
  marketOutlook: 5,  // 5 Strategien × Gewicht 1
  trading: 14,       // 7 Strategien × Gewicht 2
  timing: 4          // 2 Strategien × Gewicht 2
};

// > Annahme: Für die zentrale Tagesentscheidung-Gauge wird der Gesamtscore
// auf ±8 normiert (statt des theoretischen Maximums ±29) — das hält die
// Ring-Füllung bei den in der Praxis üblichen Tageswerten (-5…+5) informativ,
// ohne dass der Ring bei Normalwerten fast leer wirkt.
const DECISION_GAUGE_MAX = 8;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function signalClass(signal) {
  if (signal === 'positive') return 'is-positive';
  if (signal === 'negative') return 'is-negative';
  return 'is-neutral';
}

function signed(value) {
  return value > 0 ? `+${value}` : String(value);
}

function scoreColorClass(value) {
  if (value > 0) return 'score-pos';
  if (value < 0) return 'score-neg';
  return 'score-neu';
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function applyRing(ringEl, value, maxAbs) {
  if (!ringEl) return;
  const pct = Math.round(((clamp(value, -maxAbs, maxAbs) + maxAbs) / (2 * maxAbs)) * 100);
  const colorVar = value > 0 ? '--green' : value < 0 ? '--red' : '--gray';
  ringEl.style.setProperty('--pct', String(pct));
  ringEl.style.setProperty('--ring-color', `var(${colorVar})`);
}

function renderStrategies(container, strategies) {
  container.replaceChildren(
    ...strategies.map((strategy) => {
      const card = document.createElement('article');
      card.className = `strategy-card ${signalClass(strategy.signal)}`;
      card.innerHTML = `
        <h3>${strategy.name}</h3>
        <p class="signal">${strategy.label}</p>
        <p class="reason">${strategy.reason}</p>
      `;
      return card;
    })
  );
}

function renderDrivers(drivers) {
  if (!drivers.length) {
    ids.driversBody.innerHTML = '<tr><td colspan="5" style="color:var(--muted);text-align:center;padding:16px">Keine aktiven Treiber — alle Strategien neutral.</td></tr>';
    return;
  }

  ids.driversBody.innerHTML = drivers.map((driver) => `
    <tr>
      <td style="font-weight:600;color:var(--muted);white-space:nowrap">${driver.group}</td>
      <td style="font-weight:700;white-space:nowrap">${driver.name}</td>
      <td><span class="${signalClass(driver.signal)} text-signal">${driver.label}</span></td>
      <td class="numeric ${scoreColorClass(driver.points)}">${signed(driver.points)}</td>
      <td style="color:var(--muted)">${driver.reason}</td>
    </tr>
  `).join('');
}

// Zeichnet die animierten Verbindungslinien (Bezier-Kurven + wandernder Punkt)
// zwischen den Satelliten-Ringen und dem zentralen Gauge. Positionen werden
// per getBoundingClientRect live gemessen, da das Layout responsiv ist.
function renderConnectors() {
  const svg = ids.connectorSvg;
  const stage = ids.radialStage;
  if (!svg || !stage || getComputedStyle(svg).display === 'none') return;

  svg.replaceChildren();

  const stageRect = stage.getBoundingClientRect();
  const hubRect = ids.decisionGauge.getBoundingClientRect();
  if (stageRect.width === 0 || hubRect.width === 0) return;

  const hubCenter = {
    x: hubRect.left + hubRect.width / 2 - stageRect.left,
    y: hubRect.top + hubRect.height / 2 - stageRect.top
  };
  const hubRadius = hubRect.width / 2;

  const sides = [
    { rings: [ids.investmentRing, ids.marketOutlookRing], side: 'left' },
    { rings: [ids.tradingRing, ids.timingRing], side: 'right' }
  ];

  sides.forEach(({ rings, side }) => {
    rings.forEach((ringEl, index) => {
      if (!ringEl) return;
      const ringRect = ringEl.getBoundingClientRect();
      const start = {
        x: (side === 'left' ? ringRect.right : ringRect.left) - stageRect.left,
        y: ringRect.top + ringRect.height / 2 - stageRect.top
      };
      const spread = (index - (rings.length - 1) / 2) * 16;
      const end = {
        x: hubCenter.x + (side === 'left' ? -hubRadius : hubRadius),
        y: hubCenter.y + spread
      };
      const midX = start.x + (end.x - start.x) * 0.55;
      const pathId = `connector-${side}-${index}`;

      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('id', pathId);
      path.setAttribute('class', 'connector-path');
      path.setAttribute('d', `M ${start.x} ${start.y} C ${midX} ${start.y}, ${midX} ${end.y}, ${end.x} ${end.y}`);
      svg.appendChild(path);

      const dotColor = ringEl.style.getPropertyValue('--ring-color') || 'var(--gray)';
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('r', '3');
      dot.setAttribute('class', 'connector-dot');
      dot.style.color = dotColor;
      dot.style.fill = dotColor;

      const animateMotion = document.createElementNS(SVG_NS, 'animateMotion');
      animateMotion.setAttribute('dur', `${2.6 + index * 0.5}s`);
      animateMotion.setAttribute('repeatCount', 'indefinite');
      const mpath = document.createElementNS(SVG_NS, 'mpath');
      mpath.setAttributeNS(XLINK_NS, 'href', `#${pathId}`);
      mpath.setAttribute('href', `#${pathId}`);
      animateMotion.appendChild(mpath);
      dot.appendChild(animateMotion);
      svg.appendChild(dot);
    });
  });
}

const STATUS_LABELS = {
  delayed: 'verzögert (15 Min)',
  local: 'lokale Datei',
  'snapshot-fallback': 'Screenshot-Fallback'
};

function renderDashboard(data) {
  ids.closeValue.textContent = data.market.closeFormatted;

  const statusLabel = STATUS_LABELS[data.market.status] ?? data.market.status;
  let statusLine = `${data.market.sourceLabel} · ${statusLabel} · Stand ${data.market.asOf}`;
  if (data.market.warning) {
    statusLine += ` · ${data.market.warning}`;
  }
  ids.dataStatus.textContent = statusLine;

  ids.decisionText.textContent = data.summary.decision;
  ids.scoreValue.textContent = signed(data.summary.totalScore);
  ids.tradingDayStatus.textContent = data.date.tradingDayStatus;
  ids.decisionDate.textContent = `Entscheidungsdatum: ${data.date.decisionDate}`;
  ids.decisionPanel.className = `panel decision-panel ${data.summary.totalScore >= 1 ? 'positive-panel' : data.summary.totalScore <= -1 ? 'negative-panel' : 'neutral-panel'}`;
  applyRing(ids.decisionGauge, data.summary.totalScore, DECISION_GAUGE_MAX);

  const setScore = (el, ringEl, value, maxAbs) => {
    el.textContent = signed(value);
    el.className = scoreColorClass(value);
    applyRing(ringEl, value, maxAbs);
  };

  setScore(ids.investmentScore, ids.investmentRing, data.summary.investmentScore, GROUP_MAX.investment);
  setScore(ids.marketOutlookScore, ids.marketOutlookRing, data.summary.marketOutlookScore, GROUP_MAX.marketOutlook);
  setScore(ids.tradingScore, ids.tradingRing, data.summary.tradingScore, GROUP_MAX.trading);
  setScore(ids.timingScore, ids.timingRing, data.summary.timingScore, GROUP_MAX.timing);

  ids.positiveCount.textContent = data.summary.positiveCount;
  ids.negativeCount.textContent = data.summary.negativeCount;
  ids.neutralCount.textContent = data.summary.neutralCount;

  renderStrategies(ids.investmentGrid, data.investment);
  renderStrategies(ids.marketOutlookGrid, data.marketOutlook);
  renderStrategies(ids.tradingGrid, data.trading);
  renderStrategies(ids.timingGrid, data.timing);
  renderDrivers(data.activeDrivers);

  // Erst nach dem Layout-Paint messen, sonst sind Ring-Positionen veraltet
  requestAnimationFrame(renderConnectors);
}

async function loadDashboard() {
  ids.refreshButton.disabled = true;
  ids.refreshButton.textContent = 'Lädt';
  try {
    const url = `/api/dashboard?date=${encodeURIComponent(ids.dateInput.value)}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`API Fehler ${response.status}`);
    renderDashboard(await response.json());
  } catch (error) {
    ids.dataStatus.textContent = error.message;
  } finally {
    ids.refreshButton.disabled = false;
    ids.refreshButton.textContent = 'Aktualisieren';
  }
}

ids.dateInput.value = todayIso();
ids.refreshButton.addEventListener('click', loadDashboard);
ids.dateInput.addEventListener('change', loadDashboard);

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(renderConnectors, 150);
});

loadDashboard();
