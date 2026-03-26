// Старт без загруженных данных — пользователь загрузит файл
let demoData = { materials: [], sheets: [], orders: [], parts: [], layouts: [] };

const state = {
  selectedLayoutId: demoData.layouts[0]?.id || null,
  selectedPlacementId: null,
  zoom: 2,
  zoom2: 2.5,
  selectedOrderId: "",
  procAccepted: {},
  role: null,
  currentUser: null,
  dataFileName: null,
  sortamentStatus: { loaded: false, error: null, count: 0, file: "sortament.xlsx" },
  lastParsedV2: null,
  limits: {
    maxThickness: Infinity,
    maxWidth: Infinity,
    maxHeight: Infinity
  }
};
let cachedSortament = null;

const Roles = {
  TECH: "Технологический отдел",
  PROC: "Отдел закупки",
  MANAGER: "Руководитель",
  ADMIN: "СисАдмин"
};

const userDb = {
  [Roles.ADMIN]:   { nick: "Admin",      password: "adm_576" },
  [Roles.PROC]:    { nick: "Zakupshik",  password: "zak_576" },
  [Roles.TECH]:    { nick: "Technolog",  password: "tech_576" },
  [Roles.MANAGER]: { nick: "Manager",    password: "man_576" }
};

const authedRoles = new Set();

function isAdmin() { return state.role === Roles.ADMIN; }
function canProcure() { return state.role === Roles.PROC || isAdmin(); }
function canPlan() { return state.role === Roles.TECH || isAdmin(); }
function isReadOnly() { return state.role === Roles.MANAGER; }
function isAuthed() { return state.role && authedRoles.has(state.role); }

let partById = {};
let sheetById = {};
let orderById = {};
let unplaced = [];

rebuildIndexes();

function randomColor(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) & 0xffff;
  const hue = (h % 360);
  return `hsl(${hue},70%,60%)`;
}

const statusLabels = {
  draft: "Черновик",
  final: "Готово"
};

document.addEventListener("DOMContentLoaded", () => {
  renderLayoutList();
  renderStockList();
  renderProcurementList();
  renderUnplacedList();
  renderSelectedLayout();
  renderSelectedLayout2();
  renderExecutionFilters();
  renderExecutionDetails();
  renderPlacementList();
  renderLegend();
  renderLegend2();
  renderLayoutSelector();
  initZoomControl();
  initZoomControl2();
  initLegendToggle();
  renderMainScreen();
  renderMaterialsScreen();
  initTabs();
  initUpload();
  initSortamentUpload();
  initExecutionFiltersIfNeeded();
  initRoleControl();
  initLoginButton();
  initLimitControls();
  initExportButton();
});

function rebuildIndexes() {
  partById = Object.fromEntries((demoData.parts || []).map(p => [p.id, p]));
  sheetById = Object.fromEntries((demoData.sheets || []).map(s => [s.id, s]));
  orderById = Object.fromEntries((demoData.orders || []).map(o => [o.id, o]));
  (demoData.layouts || []).forEach(l => { delete l._ordersCache; });
  unplaced = demoData.unplaced || [];
}

function layoutLabel(layout) {
  const sheet = sheetById[layout.sheetId];
  if (!sheet) return layout.name || layout.id;
  const t = materialById(sheet.materialId)?.thickness ?? sheet.thickness ?? "?";
  return `${sheet.id} · ${sheet.width}×${sheet.height}×${t} мм`;
}

function renderLayoutList() {
  const container = document.getElementById("layout-list");
  if (!container) return;
  const list = document.createElement("div");
  list.className = "table";

  (demoData.layouts || []).forEach(layout => {
    const stats = layoutStats(layout);
    const row = document.createElement("div");
    row.className = `row ${layout.id === state.selectedLayoutId ? "active" : ""}`;
    row.addEventListener("click", () => {
      state.selectedLayoutId = layout.id;
      state.selectedPlacementId = null;
      renderLayoutList();
      renderSelectedLayout();
      renderStockList();
      renderLegend();
    });

    row.innerHTML = `
      <div class="cell strong">${layoutLabel(layout)}</div>
      <div class="cell">Лист: ${stats.sheet.width}×${stats.sheet.height}×${materialById(stats.sheet.materialId)?.thickness ?? "?"} мм</div>
      <div class="cell badge ${layout.status}">${statusLabels[layout.status] || layout.status}</div>
      <div class="cell util">Использование: ${stats.utilization.toFixed(1)}%</div>
    `;
    list.appendChild(row);
  });

  container.innerHTML = `
    <div class="panel-title">Карты раскроя</div>
    ${list.outerHTML}
  `;
}

function renderStockList() {
  const container = document.getElementById("stock-list");
  if (!container) return;
  const list = document.createElement("div");
  list.className = "table compact";

  (demoData.sheets || []).forEach(sheet => {
    const isUsed = (demoData.layouts || []).some(l => l.sheetId === sheet.id && l.id === state.selectedLayoutId);
    const row = document.createElement("div");
    row.className = `row ${isUsed ? "active" : ""}`;
    row.innerHTML = `
      <div class="cell strong">${sheet.id}</div>
      <div class="cell">${sheet.width}×${sheet.height} мм</div>
      <div class="cell">Толщ. ${materialById(sheet.materialId)?.thickness ?? "?"} мм</div>
      <div class="cell badge status-${sheet.status}">${labelSheetStatus(sheet.status)}</div>
      <div class="cell subtle">${sheet.location}</div>
    `;
    list.appendChild(row);
  });

  container.innerHTML = `
    <div class="panel-title">Склад листов</div>
    ${list.outerHTML}
  `;
}

function renderProcurementList() {
  const host = document.getElementById("procurement-panel");
  const existing = host || document.createElement("div");
  existing.className = "panel";
  existing.id = "procurement-panel";

  const items = demoData.procurement || [];
  if (!items.length) {
    if (host) host.remove();
    return;
  }

  const table = document.createElement("div");
  table.className = "table compact";

  items.forEach(item => {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `
      <div class="cell strong">${item.materialId} · ${item.thickness} мм</div>
      <div class="cell">${item.width}×${item.height} мм</div>
      <div class="cell">Поставщик: ${item.supplierId || "—"}</div>
      <div class="cell util">К закупке: ${item.qty} шт</div>
      <div class="cell">${item.price ? `Цена: ${item.price}` : ""}</div>
      <div class="cell">${item.leadTime ? `LT: ${item.leadTime} дн` : ""}</div>
    `;
    table.appendChild(row);
  });

  existing.innerHTML = `
    <div class="panel-title">Потребность к закупке</div>
    ${table.outerHTML}
  `;

  const left = document.querySelector("section.left");
  if (left && !host) left.appendChild(existing);
}

function renderUnplacedList() {
  const host = document.getElementById("unplaced-panel");
  const existing = host || document.createElement("div");
  existing.className = "panel";
  existing.id = "unplaced-panel";

  const items = unplaced || demoData.unplaced || [];
  if (!items.length) {
    if (host) host.remove();
    return;
  }

  const table = document.createElement("div");
  table.className = "table compact";
  items.forEach(item => {
    const part = partById[item.partId] || { name: item.partId };
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `
      <div class="cell strong">${part.name}</div>
      <div class="cell">${item.reason}</div>
    `;
    table.appendChild(row);
  });

  existing.innerHTML = `
    <div class="panel-title">Неразмещённые детали</div>
    ${table.outerHTML}
  `;

  const left = document.querySelector("section.left");
  if (left && !host) left.appendChild(existing);
}

function computeGlobalStats() {
  const layouts = demoData.layouts || [];
  let sheetAreaSum = 0;
  let partsAreaSum = 0;
  layouts.forEach(l => {
    const stats = layoutStats(l);
    sheetAreaSum += stats.sheetArea;
    partsAreaSum += stats.partsArea;
  });
  const utilization = sheetAreaSum ? (partsAreaSum / sheetAreaSum * 100) : 0;
  return { layoutsCount: layouts.length, sheetAreaSum, partsAreaSum, utilization };
}

function renderMainScreen() {
  const kpiHost = document.getElementById("main-kpi");
  if (!kpiHost) return;
  const stats = computeGlobalStats();
  const fileInfo = document.getElementById("data-file-info");
  if (fileInfo) {
    const dataLine = state.dataFileName ? `Файл данных: ${state.dataFileName}` : "Файл не загружен";
    const supLine = state.sortamentStatus.loaded
      ? `Поставщик: sortament.xlsx (${state.sortamentStatus.count} позиций)`
      : `Поставщик: ${state.sortamentStatus.error ? "не загружен (" + state.sortamentStatus.error + ")" : "ожидает загрузки"}`;
    fileInfo.textContent = `${dataLine} · ${supLine}`;
  }
  const alertsHost = document.getElementById("main-alerts");
  if (alertsHost) {
    const critical = (unplaced || []).filter(u => typeof u.reason === "string" && u.reason.startsWith("!"));
    if (critical.length) {
      const rows = critical.map(u => {
        const part = partById[u.partId];
        const [orderId, base] = String(u.partId).includes("::") ? u.partId.split("::") : ["", u.partId];
        const title = part?.name || base;
        const order = part?.orderId || orderId || "—";
        const dim = part ? `${part.w}×${part.h} мм` : "";
        const reason = u.reason.replace(/^!\s*/, "");
        return `
          <div class="alert-row">
            <span class="alert-icon">!</span>
            <span class="alert-name">${title} ${dim}</span>
            <span class="alert-order">Заказ: ${order}</span>
            <span class="alert-reason">- ${reason}</span>
          </div>
        `;
      }).join("");
      alertsHost.innerHTML = `<div class="alert-block">${rows}</div>`;
      alertsHost.style.display = "block";
    } else {
      alertsHost.innerHTML = "";
      alertsHost.style.display = "none";
    }
  }
  kpiHost.innerHTML = `
    <div class="panel-title">Основные показатели</div>
    <div class="kpi-grid metrics-row">
      <div class="kpi"><div class="kpi-label">Карт раскроя</div><div class="kpi-value">${stats.layoutsCount}</div></div>
      <div class="kpi"><div class="kpi-label">Использование</div><div class="kpi-value">${stats.utilization.toFixed(1)}%</div><div class="kpi-sub">Цель ≥ 82%</div></div>
      <div class="kpi"><div class="kpi-label">Площадь деталей</div><div class="kpi-value">${(stats.partsAreaSum/1_000_000).toFixed(2)} м²</div></div>
      <div class="kpi"><div class="kpi-label">Площадь листов</div><div class="kpi-value">${(stats.sheetAreaSum/1_000_000).toFixed(2)} м²</div></div>
    </div>
  `;

  const actions = document.getElementById("main-actions");
  if (actions) {
    // Панель быстрых действий удалена как дублирующая верхние кнопки
    actions.remove();
  }
}

function renderMaterialsScreen() {
  const stockHost = document.getElementById("materials-stock");
  if (stockHost) {
    // utilization and заказ по каждому листу
    const utilBySheet = {};
    (demoData.layouts || []).forEach(l => {
      const st = layoutStats(l);
      utilBySheet[l.sheetId] = st.utilization;
    });
    const orderBySheet = {};
    (demoData.layouts || []).forEach(l => {
      const st = layoutStats(l);
      orderBySheet[l.sheetId] = st.orders.map(o => o.id).join(", ");
    });
    const header = `
      <div class="row header">
        <div class="cell strong">Материал</div>
        <div class="cell">Габариты</div>
        <div class="cell">Место</div>
        <div class="cell">Статус</div>
        <div class="cell">Использование</div>
        <div class="cell">Коммерческий заказ</div>
      </div>`;
    const rows = (demoData.sheets || []).map(s => `
      <div class="row">
        <div class="cell strong">${s.id}</div>
        <div class="cell">${s.width}×${s.height} · ${materialById(s.materialId)?.thickness || "?"} мм</div>
        <div class="cell">${s.location || ""}</div>
        <div class="cell badge status-${s.status}">${labelSheetStatus(s.status)}</div>
        <div class="cell util">${(utilBySheet[s.id] ?? 0).toFixed(1)}%</div>
        <div class="cell">${orderBySheet[s.id] || "—"}</div>
      </div>`).join("");
    stockHost.innerHTML = `<div class="panel-title">Материалы</div><div class="table compact table-scroll cols-6">${header}${rows || "<div class='row'><div class='cell'>Нет данных</div></div>"}</div>`;
  }

  const procHost = document.getElementById("materials-proc");
  if (procHost) {
    const canEdit = canProcure();
    const rows = (demoData.procurement || []).map((p, idx) => {
      const key = procurementKeyLocal(p, idx);
      const checked = state.procAccepted[key] ? "checked" : "";
      const ordersStr = Array.isArray(p.orders) ? p.orders.join(", ") : (p.orders ? Array.from(p.orders).join(", ") : "");
      return `
      <div class="row">
        <div class="cell"><input type="checkbox" class="proc-accept" data-key="${key}" ${checked} ${canEdit ? "" : "disabled"}></div>
        <div class="cell strong">${p.materialId} · ${p.thickness} мм</div>
        <div class="cell">${p.width}×${p.height}</div>
        <div class="cell">Поставщик: ${p.supplierId || "—"}</div>
        <div class="cell util">К закупке: ${p.qty}</div>
        <div class="cell">${ordersStr || "—"}</div>
      </div>`;
    }).join("");
    procHost.innerHTML = `
      <div class="panel-title">Позиции к закупке</div>
      <div class="table compact table-scroll cols-6">
        <div class="row header">
          <div class="cell">Ок</div><div class="cell strong">Материал</div><div class="cell">Габариты</div><div class="cell">Поставщик</div><div class="cell">К закупке</div><div class="cell">Заказы</div>
        </div>
        ${rows || "<div class='row'><div class='cell'>Закупок не требуется</div></div>"}
      </div>
      <div style="margin-top:10px;">
        <button class="btn" id="btn-po" ${canEdit ? "" : "disabled"}>Сформировать поручение (PDF)</button>
      </div>
    `;
    initProcurementControls();
  }
}

function initTabs() {
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.getAttribute("data-screen");
      document.querySelectorAll(".screen").forEach(sc => sc.classList.remove("active"));
      const el = document.getElementById(target);
      if (el) el.classList.add("active");
    });
  });
}

function procurementKeyLocal(p, idx) {
  return `${p.materialId}|${p.thickness}|${p.width}x${p.height}|${p.supplierId || "sup"}|${idx}`;
}

function initProcurementControls() {
  const canEdit = canProcure();
  document.querySelectorAll(".proc-accept").forEach(inp => {
    if (!canEdit) {
      inp.disabled = true;
      return;
    }
    inp.addEventListener("change", (e) => {
      const key = e.target.dataset.key;
      if (e.target.checked) state.procAccepted[key] = true;
      else delete state.procAccepted[key];
    });
  });
  const btn = document.getElementById("btn-po");
  if (btn) {
    btn.disabled = !canEdit;
    btn.onclick = () => {
      if (!canEdit) return;
      const accepted = (demoData.procurement || []).filter((p, idx) => state.procAccepted[procurementKeyLocal(p, idx)]);
      if (!accepted.length) {
        alert("Нет акцептованных позиций.");
        return;
      }
      const rows = accepted.map(p => `<tr><td>${p.materialId}</td><td>${p.thickness} мм</td><td>${p.width}×${p.height}</td><td>${p.qty}</td><td>${p.supplierId || "—"}</td></tr>`).join("");
      const html = `
        <html><head><title>Поручение на закуп</title>
        <style>body{font-family:Arial;margin:24px;} table{border-collapse:collapse;width:100%;} th,td{border:1px solid #333;padding:6px 8px;font-size:12px;}</style>
        </head><body>
        <h3>Поручение на закуп материалов</h3>
        <p>Дата: ${new Date().toLocaleDateString()}</p>
        <table>
          <tr><th>Материал</th><th>Толщина</th><th>Габариты</th><th>Кол-во</th><th>Поставщик</th></tr>
          ${rows}
        </table>
        </body></html>`;
      const w = window.open("", "_blank");
      w.document.write(html);
      w.document.close();
      w.focus();
      w.print();
    };
  }
}

function renderSelectedLayout() {
  const layout = currentLayout();
  if (!layout) {
    const svg = document.getElementById("sheet-canvas");
    if (svg) svg.innerHTML = "";
    const metrics = document.getElementById("metrics");
    if (metrics) metrics.innerHTML = `<div class="panel-title">Метрики</div><div class="cell">Нет выбранной карты.</div>`;
    renderLayoutSelector();
    return;
  }
  const stats = layoutStats(layout);
  renderMetricsPanel("metrics", stats, layout, false);
  renderCanvas("sheet-canvas", layout, stats, state.zoom || 1);
  renderPlacementList();
  renderLayoutSelector();
  renderLayoutSelector2();
}

function renderSelectedLayout2() {
  const svgExists = document.getElementById("sheet-canvas2");
  if (!svgExists) return;
  const layout = currentLayout();
  if (!layout) {
    svgExists.innerHTML = "";
    const metrics = document.getElementById("metrics2");
    if (metrics) metrics.innerHTML = `<div class="panel-title">Метрики</div><div class="cell">Нет выбранной карты.</div>`;
    renderLayoutSelector2();
    return;
  }
  const stats = layoutStats(layout);
  renderMetricsPanel("metrics2", stats, layout, true);
  renderCanvas("sheet-canvas2", layout, stats, state.zoom2 || 1);
  renderLayoutSelector2();
}

function renderMetricsPanel(targetId, stats, layout, vertical = false) {
  const metrics = document.getElementById(targetId);
  if (!metrics) return;
  if (!stats || !layout) {
    metrics.innerHTML = `<div class="panel-title">Метрики</div><div class="cell">Нет данных</div>`;
    return;
  }
  const rows = [
    { label: "Использование листа", value: `${stats.utilization.toFixed(1)}%`, sub: "Цель ≥ 82%" },
    { label: "Площадь деталей", value: `${(stats.partsArea / 1_000_000).toFixed(2)} м²`, sub: `Лист: ${(stats.sheetArea / 1_000_000).toFixed(2)} м²` },
    { label: "Кол-во деталей", value: `${stats.count}`, sub: `Уникальных: ${stats.uniqueCount}` },
    { label: "Примерная длина реза", value: `${(stats.cutLength / 1000).toFixed(1)} м`, sub: `Kerf ${layout.kerf} мм · Зазор ${layout.gap} мм` }
  ];
  const body = rows.map(r => `
    <div class="kpi">
      <div class="kpi-row">
        <div class="kpi-label">${r.label}</div>
        <div class="kpi-value">${r.value}</div>
      </div>
      <div class="kpi-sub">${r.sub}</div>
    </div>`).join("");
  metrics.innerHTML = `<div class="kpi-grid ${vertical ? "vertical" : "metrics-row"}">${body}</div>`;
}

function renderCanvas(svgId, layout, stats, zoomValue) {
  const svg = document.getElementById(svgId);
  if (!svg) return;
  const sheet = stats.sheet;
  if (!sheet) return;
  svg.setAttribute("viewBox", `0 0 ${sheet.width} ${sheet.height}`);
  svg.innerHTML = "";
  // доп. масштабирование, чтобы лист помещался в видимую область
  const padding = 6;
  const containerW = svg.clientWidth || 1;
  const containerH = svg.clientHeight || 1;
  const baseW = 3000;
  const baseH = 1500;
  let scale = Math.min(
    (containerW - padding * 2) / baseW,
    (containerH - padding * 2) / baseH
  );
  // усиливаем масштаб с учётом пользовательского выбора, но не больше 3.5x
  scale = Math.min(scale * (zoomValue || 1), 3.5);
  svg.style.transformOrigin = "top left";
  svg.style.transform = `scale(${scale}) translate(${padding / scale}px, ${padding / scale}px)`;

  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  const pattern = document.createElementNS("http://www.w3.org/2000/svg", "pattern");
  pattern.setAttribute("id", "grid");
  pattern.setAttribute("width", "100");
  pattern.setAttribute("height", "100");
  pattern.setAttribute("patternUnits", "userSpaceOnUse");
  const gridLine = document.createElementNS("http://www.w3.org/2000/svg", "path");
  gridLine.setAttribute("d", "M 100 0 L 0 0 0 100");
  gridLine.setAttribute("fill", "none");
  gridLine.setAttribute("stroke", "#6a6f7d");
  gridLine.setAttribute("stroke-width", "1");
  gridLine.setAttribute("opacity", "0.35");
  pattern.appendChild(gridLine);
  defs.appendChild(pattern);
  svg.appendChild(defs);

  const sheetRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  sheetRect.setAttribute("x", "0");
  sheetRect.setAttribute("y", "0");
  sheetRect.setAttribute("width", sheet.width);
  sheetRect.setAttribute("height", sheet.height);
  sheetRect.setAttribute("class", "sheet-rect");
  sheetRect.setAttribute("fill", "url(#grid)");
  svg.appendChild(sheetRect);

  (layout.placements || []).forEach(place => {
    const part = partById[place.partId];
    if (!part) return;
    const dim = rotatedDims(part, place.rotation);

    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", `placement ${state.selectedPlacementId === place.id ? "selected" : ""}`);
    g.addEventListener("click", evt => {
      evt.stopPropagation();
      state.selectedPlacementId = place.id;
      renderSelectedLayout();
    });

    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", place.x);
    rect.setAttribute("y", place.y);
    rect.setAttribute("width", dim.w);
    rect.setAttribute("height", dim.h);
    rect.setAttribute("rx", "6");
    rect.setAttribute("ry", "6");
    rect.setAttribute("fill", part.color || "#7fb4ff");
    rect.setAttribute("opacity", "0.92");
    rect.setAttribute("stroke", "#0f192d");
    rect.setAttribute("stroke-width", "3");
    rect.setAttribute("stroke-linejoin", "round");

    const badge = document.createElementNS("http://www.w3.org/2000/svg", "text");
    badge.setAttribute("x", place.x + dim.w - 24);
    badge.setAttribute("y", place.y + dim.h - 24);
    badge.setAttribute("class", "part-badge");
    badge.textContent = part.orderId.replace("order-", "").toUpperCase();

    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = `${part.name} (${part.id}) · ${dim.w}×${dim.h} мм · заказ ${part.orderId}`;

    g.appendChild(rect);
    g.appendChild(badge);
    g.appendChild(title);
    svg.appendChild(g);
  });

  svg.addEventListener("click", () => {
    state.selectedPlacementId = null;
    renderSelectedLayout();
  });
}

function renderLegend() {
  const layout = currentLayout();
  if (!layout) return;
  const legend = document.getElementById("legend");
  buildLegend(layout, legend);
}

function renderLegend2() {
  const layout = currentLayout();
  if (!layout) return;
  const legend = document.getElementById("legend2");
  buildLegend(layout, legend);
}

function buildLegend(layout, legend) {
  if (!legend) return;
  const list = (layout.placements || []).map(p => {
    const part = partById[p.partId];
    const dim = rotatedDims(part, p.rotation);
    return `
      <div class="legend-item ${state.selectedPlacementId === p.id ? "active" : ""}" data-pl="${p.id}">
        <span class="swatch" style="background:${part.color};"></span>
        <span class="legend-text">${part.name} · ${dim.w}×${dim.h} мм · ${p.rotation}°</span>
      </div>
    `;
  }).join("");

  legend.innerHTML = `
    ${list}
  `;

  legend.querySelectorAll(".legend-item").forEach(node => {
    node.addEventListener("click", evt => {
      const plId = evt.currentTarget.dataset.pl;
      state.selectedPlacementId = plId;
      renderSelectedLayout();
      renderSelectedLayout2();
    });
  });
}

function renderPlacementList() {
  const host = document.getElementById("placement-list");
  if (!host) return;
  const layout = currentLayout();
  if (!layout) {
    host.innerHTML = `<div class="panel-title">Детали на листе</div><div class="cell">Нет выбранной карты.</div>`;
    return;
  }
  const rows = (layout.placements || []).map(pl => {
    const part = partById[pl.partId];
    const dim = part ? rotatedDims(part, pl.rotation) : { w: 0, h: 0 };
    const area = dim.w * dim.h;
    return `
      <div class="row compact">
        <div class="cell strong">${part?.name || pl.partId}</div>
        <div class="cell">${dim.w}×${dim.h} мм</div>
        <div class="cell">Площадь ${(area/1_000_000).toFixed(3)} м²</div>
        <div class="cell">Поворот ${pl.rotation}°</div>
      </div>
    `;
  }).join("");
  host.innerHTML = `<div class="panel-title">Детали на листе</div><div class="table compact">${rows || "<div class='row'><div class='cell'>Нет деталей</div></div>"}</div>`;
}

function renderLayoutSelector() {
  const select = document.getElementById("layout-select");
  if (!select) return;
  const list = layoutsByOrder(state.selectedOrderId);
  const placeholder = `<option value="" ${state.selectedLayoutId ? "" : "selected"}>Выберите лист</option>`;
  const opts = list.map(l => `<option value="${l.id}" ${l.id === state.selectedLayoutId ? "selected" : ""}>${layoutLabel(l)}</option>`).join("");
  select.innerHTML = placeholder + opts;
  select.onchange = evt => {
    state.selectedLayoutId = evt.target.value || null;
    state.selectedPlacementId = null;
    renderLayoutList();
    renderStockList();
    renderSelectedLayout();
    renderExecutionDetails();
    renderLegend();
  };
}

function initZoomControl() {
  const zoomSel = document.getElementById("canvas-zoom");
  if (!zoomSel) return;
  zoomSel.value = String(state.zoom || 1);
  zoomSel.onchange = e => {
    const val = parseFloat(e.target.value);
    state.zoom = Number.isFinite(val) ? val : 1;
    renderSelectedLayout();
  };
}

function initExecutionFiltersIfNeeded() {
  if (!document.getElementById("order-filter")) return;
  renderExecutionFilters();
  renderExecutionDetails();
}
function renderExecutionFilters() {
  const orderSel = document.getElementById("order-filter");
  const layoutSel = document.getElementById("layout-select");
  const orderSel2 = document.getElementById("order-filter-2");
  const layoutSel2 = document.getElementById("layout-select-2");
  if (orderSel) {
    const orders = demoData.orders || [];
    orderSel.innerHTML = `<option value="">Все заказы</option>` + orders.map(o => `<option value="${o.id}" ${o.id === state.selectedOrderId ? "selected" : ""}>${o.id}</option>`).join("");
    orderSel.onchange = e => {
      state.selectedOrderId = e.target.value;
      const list = layoutsByOrder(state.selectedOrderId);
      state.selectedLayoutId = null;
      renderLayoutSelector();
      renderLayoutSelector2();
      renderExecutionDetails();
      renderMetricsPanel("metrics", currentLayout() ? layoutStats(currentLayout()) : null, currentLayout(), false);
      renderSelectedLayout();
    };
  }
  if (orderSel2) {
    const orders = demoData.orders || [];
    orderSel2.innerHTML = `<option value="">Все заказы</option>` + orders.map(o => `<option value="${o.id}" ${o.id === state.selectedOrderId ? "selected" : ""}>${o.id}</option>`).join("");
    orderSel2.onchange = e => {
      state.selectedOrderId = e.target.value;
      state.selectedLayoutId = null;
      renderLayoutSelector();
      renderLayoutSelector2();
      renderSelectedLayout();
      renderSelectedLayout2();
    };
  }
  if (layoutSel) renderLayoutSelector();
  if (layoutSel2) renderLayoutSelector2();
}

function layoutsByOrder(orderId) {
  const all = demoData.layouts || [];
  if (!orderId) return all;
  return all.filter(layout =>
    (layout.placements || []).some(pl => {
      if (pl.orderId && pl.orderId === orderId) return true;
      const part = partById[pl.partId];
      return part && part.orderId === orderId;
    })
  );
}

function renderExecutionDetails() {
  const host = document.getElementById("execution-details");
  if (!host) return;
  const layout = currentLayout();
  if (!layout) { host.innerHTML = "Нет выбранной карты."; return; }
  const canEdit = canPlan();
  const rows = (layout.placements || []).map(pl => {
    const part = partById[pl.partId];
    const dim = rotatedDims(part, pl.rotation);
    const checked = state.procAccepted[pl.id] ? "checked" : "";
    return `
      <div class="row">
        <div class="cell"><input type="checkbox" class="pl-accept" data-pl="${pl.id}" ${checked} ${canEdit ? "" : "disabled"} /></div>
        <div class="cell strong">${part.name}</div>
        <div class="cell">${dim.w}×${dim.h} мм</div>
        <div class="cell">Поворот ${pl.rotation}°</div>
        <div class="cell subtle">${part.orderId}</div>
      </div>
    `;
  }).join("");
  host.innerHTML = `
    <div class="panel-title">Детали на листе</div>
    <div class="table compact execution-table">
      <div class="row header">
        <div class="cell">Ок</div>
        <div class="cell strong">Деталь</div>
        <div class="cell">Габариты</div>
        <div class="cell">Поворот</div>
        <div class="cell">Заказ</div>
      </div>
      ${rows || "<div class='row'><div class='cell'>Нет деталей</div></div>"}
    </div>
  `;
  host.querySelectorAll(".pl-accept").forEach(inp => {
    inp.onchange = e => {
      if (!canPlan()) return;
      const id = e.target.dataset.pl;
      state.procAccepted[id] = e.target.checked;
    };
  });
  const btn = document.getElementById("btn-print");
  if (btn) {
    btn.disabled = !canEdit;
    btn.onclick = () => {
      if (!canEdit) return;
      generatePdf(layout);
    };
  }
}

function generatePdf(layout) {
  if (!layout) return;
  const sheet = sheetById[layout.sheetId];
  const accepted = (layout.placements || []).filter(pl => state.procAccepted[pl.id]);
  if (!accepted.length) {
    alert("Отметьте детали для согласования.");
    return;
  }
  const rows = accepted.map(pl => {
    const part = partById[pl.partId];
    const dim = rotatedDims(part, pl.rotation);
    const area = (dim.w * dim.h / 1_000_000).toFixed(3);
    const order = orderById[part.orderId];
    return `<tr>
      <td>${part.name}</td>
      <td>${dim.w}×${dim.h} мм</td>
      <td>${pl.rotation}°</td>
      <td>${area} м²</td>
      <td>${order ? order.id : part.orderId}</td>
    </tr>`;
  }).join("");

  const orderSet = [...new Set(accepted.map(pl => {
    const part = partById[pl.partId];
    return part?.orderId;
  }))].map(id => orderById[id]).filter(Boolean);

  const ordersBlock = orderSet.length
    ? `<p><strong>Коммерческие заказы:</strong> ${orderSet.map(o => `${o.id} (${o.customer || ""})`).join("; ")}</p>`
    : "";

  const html = `
    <html><head><title>Задание на раскрой</title>
    <style>
      body { font-family: Arial, sans-serif; margin: 24px; color: #111; }
      h2 { margin: 0 0 6px; }
      table { border-collapse: collapse; width: 100%; margin-top: 12px; }
      th, td { border: 1px solid #444; padding: 6px 8px; font-size: 12px; }
      th { background: #f2f4f8; }
      .meta { margin-top: 8px; }
    </style>
    </head><body>
      <h2>Производственное задание на раскрой металла</h2>
      <div class="meta">
        <p><strong>Дата:</strong> ${new Date().toLocaleDateString()}</p>
        <p><strong>Лист:</strong> ${sheet ? `${sheet.id} · ${sheet.width}×${sheet.height} мм · ${materialById(sheet.materialId)?.thickness || "?"} мм` : layout.sheetId}</p>
        ${ordersBlock}
      </div>
      <table>
        <tr><th>Деталь</th><th>Габариты</th><th>Поворот</th><th>Площадь</th><th>Заказ</th></tr>
        ${rows}
      </table>
      <p style="margin-top:16px;">Ответственный: ______________________</p>
    </body></html>`;
  const w = window.open("", "_blank");
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
}

function initRoleControl() {
  const sel = document.getElementById("role-select");
  if (!sel) return;
  sel.value = state.role || "";
  sel.disabled = true;
}

async function requireAuth(role, silent) {
  if (!role) return false;
  if (authedRoles.has(role)) return true;
  const creds = userDb[role];
  if (!creds) return false;
  const ok = await showAuthModal(role, creds);
  if (ok) {
    authedRoles.add(role);
    state.currentUser = { role, nick: creds.nick };
    return true;
  }
  return false;
}

function updateUploadState() {
  const btn = document.getElementById("upload-btn");
  if (!btn) return;
  const allowed = canPlan() && isAuthed();
  btn.disabled = !allowed;
  const roleSel = document.getElementById("role-select");
  if (roleSel) roleSel.value = state.role || "";
}

function showAuthModal(role, creds) {
  return new Promise(resolve => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const win = document.createElement("div");
    win.className = "modal-window";
    win.innerHTML = `
      <div class="modal-title">Вход · ${role}</div>
      <div class="modal-row">
        <label>Ник</label>
        <input class="modal-input" id="auth-nick" autocomplete="off" />
      </div>
      <div class="modal-row">
        <label>Пароль</label>
        <input class="modal-input" id="auth-pass" type="password" />
        <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#9db2c3;margin-top:6px;">
          <input type="checkbox" id="auth-show" /> Показать пароль
        </label>
      </div>
      <div class="modal-error" id="auth-error" style="display:none;"></div>
      <div class="modal-actions">
        <button class="btn ghost" id="auth-cancel">Отмена</button>
        <button class="btn" id="auth-ok">Войти</button>
      </div>
    `;
    backdrop.appendChild(win);
    document.body.appendChild(backdrop);

    const nickInput = win.querySelector("#auth-nick");
    const passInput = win.querySelector("#auth-pass");
    const showInput = win.querySelector("#auth-show");
    const err = win.querySelector("#auth-error");
    nickInput.focus();

    if (showInput) {
      showInput.onchange = () => {
        passInput.type = showInput.checked ? "text" : "password";
      };
    }

    const close = (result) => {
      document.body.removeChild(backdrop);
      resolve(result);
    };

    win.querySelector("#auth-cancel").onclick = () => close(false);
    win.querySelector("#auth-ok").onclick = () => {
      const nick = nickInput.value.trim();
      const pass = passInput.value;
      if (nick === creds.nick && pass === creds.password) {
        close(true);
      } else {
        err.style.display = "block";
        err.textContent = "Неверный ник или пароль";
      }
    };
    win.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        win.querySelector("#auth-ok").click();
      }
      if (e.key === "Escape") {
        e.preventDefault();
        close(false);
      }
    });
  });
}

function showToast(message) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3200);
}

function initExportButton() {
  const btn = document.getElementById("export-btn");
  if (!btn) return;
  btn.addEventListener("click", exportToExcel);
}

function exportToExcel() {
  if (typeof XLSX === "undefined") {
    alert("XLSX library not loaded");
    return;
  }
  const header = [
    "order_id", "part_id", "название", "material_id", "толщина_мм",
    "w_mm", "h_mm", "Площадь S_m2",
    "sheet metal_id", "material_id2", "толщина_мм3", "длина_мм", "ширина_мм",
    "партия", "место", "статус", "остаток"
  ];

  const rows = [];

  const addRow = (part, sheet) => {
    const row = [
      part.orderId || "",
      part.basePartId || part.id,
      part.name || part.id,
      part.materialId || "",
      part.thickness ?? "",
      part.w ?? "",
      part.h ?? "",
      null, // формула поставим позже
      sheet?.id || "",
      sheet?.materialId || "",
      sheet?.thickness ?? "",
      sheet?.width ?? "",
      sheet?.height ?? "",
      sheet?.batch || "",
      sheet?.location || "",
      sheet?.status || (sheet ? "" : "not_placed"),
      sheet ? (sheet.leftover === true || String(sheet.leftover).toLowerCase() === "true") : ""
    ];
    rows.push(row);
  };

  // размещённые детали
  (demoData.layouts || []).forEach(layout => {
    const sheet = sheetById[layout.sheetId];
    (layout.placements || []).forEach(pl => {
      const part = partById[pl.partId];
      if (!part) return;
      addRow(part, sheet);
    });
  });

  // неразмещённые
  (demoData.unplaced || []).forEach(u => {
    const part = partById[u.partId] || { id: u.partId, orderId: "", basePartId: u.partId };
    addRow(part, null);
  });

  const aoa = [header, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // формулы площади
  for (let i = 0; i < rows.length; i++) {
    const r = i + 2; // 1-based header + data
    const cell = XLSX.utils.encode_cell({ r: r - 1, c: 7 }); // column H index 7
    ws[cell] = { t: "n", f: `F${r}*G${r}/1000000` };
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "export");
  XLSX.writeFile(wb, "nesting_export.xlsx");
  showToast("Выгрузка Excel создана");
}

function setRole(role) {
  state.role = role;
  if (role) authedRoles.add(role);
  const creds = userDb[role];
  state.currentUser = creds ? { role, nick: creds.nick } : null;
  updateUploadState();
  renderMaterialsScreen();
  renderExecutionDetails();
}

function initLoginButton() {
  const btn = document.getElementById("login-btn");
  if (!btn) return;
  btn.addEventListener("click", () => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const win = document.createElement("div");
    win.className = "modal-window";
    win.innerHTML = `
      <div class="modal-title">Вход</div>
      <div class="modal-row">
        <label>Ник</label>
        <input id="login-nick" class="modal-input" autofocus />
      </div>
      <div class="modal-row">
        <label>Пароль</label>
        <input id="login-pass" type="password" class="modal-input" />
        <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#9db2c3;margin-top:6px;">
          <input type="checkbox" id="login-show" /> Показать пароль
        </label>
      </div>
      <div class="modal-error" id="login-error" style="display:none;"></div>
      <div class="modal-actions">
        <button class="btn ghost" id="login-cancel">Отмена</button>
        <button class="btn" id="login-ok">Войти</button>
      </div>
    `;
    document.body.appendChild(backdrop);
    backdrop.appendChild(win);
    const nick = win.querySelector("#login-nick");
    const pass = win.querySelector("#login-pass");
    const show = win.querySelector("#login-show");
    const err = win.querySelector("#login-error");
    const close = () => backdrop.remove();
    if (show) show.onchange = () => { pass.type = show.checked ? "text" : "password"; };
    const attempt = () => {
      const n = nick.value.trim();
      const p = pass.value;
      let found = null;
      for (const [role, creds] of Object.entries(userDb)) {
        if (creds.nick === n && creds.password === p) {
          found = role;
          break;
        }
      }
      if (!found) {
        err.style.display = "block";
        err.textContent = "Неверный ник или пароль";
        return;
      }
      setRole(found);
      const sel = document.getElementById("role-select");
      if (sel) {
        sel.value = found;
      }
      close();
      showToast(`Вход выполнен: ${found}`);
    };
    win.querySelector("#login-ok").onclick = attempt;
    win.querySelector("#login-cancel").onclick = close;
    win.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); attempt(); }
      if (e.key === "Escape") { e.preventDefault(); close(); }
    });
  });
}

function recalcFromLastV2(reason) {
  if (!state.lastParsedV2) return;
  try {
    const normalized = maybeConvertV2(state.lastParsedV2);
    validateData(normalized);
    demoData = normalized;
    rebuildIndexes();
    state.selectedLayoutId = null;
    state.selectedPlacementId = null;
    renderLayoutList();
    renderStockList();
    renderProcurementList();
    renderUnplacedList();
    renderSelectedLayout();
    renderSelectedLayout2();
    renderExecutionFilters();
    renderExecutionDetails();
    renderPlacementList();
    renderLegend();
    renderLegend2();
    renderMainScreen();
    renderMaterialsScreen();
    updateUploadState();
    if (reason) showToast(reason);
  } catch (err) {
    console.error("Recalc failed", err);
    showToast("Ошибка пересчёта: " + err.message);
  }
}

async function loadSortamentAsSupplier() {
  // 0) Используем загруженный пользователем файл, если он есть
  if (Array.isArray(cachedSortament) && cachedSortament.length) {
    state.sortamentStatus = { loaded: true, error: null, count: cachedSortament.length, file: state.sortamentStatus.file || "sortament.xlsx" };
    return cachedSortament;
  }
  try {
    const buf = await (async () => {
      // 1) обычный fetch (работает при http/https)
      try {
        const r = await fetch("sortament.xlsx");
        if (r.ok) return await r.arrayBuffer();
      } catch (_) {}
      // 2) XHR‑fallback — чаще срабатывает при file://
      try {
        const xhr = new XMLHttpRequest();
        const done = new Promise((resolve, reject) => {
          xhr.open("GET", "sortament.xlsx");
          xhr.responseType = "arraybuffer";
          xhr.onload = () => {
            if (xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) resolve();
            else reject(new Error("xhr status " + xhr.status));
          };
          xhr.onerror = () => reject(new Error("xhr error"));
          xhr.send();
        });
        await done;
        return xhr.response || null;
      } catch (e) {
        console.warn("XHR fallback failed", e);
      }
      return null;
    })();
    if (!buf) throw new Error("sortament.xlsx not accessible");
    const wb = XLSX.read(buf, { type: "array" });
    const sheetName = wb.SheetNames[0];
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: "" });
    const result = [];
    rows.forEach(r => {
      const th = Number(r["Толщина, мм"] || r["Толщина"] || 0);
      const width = Number(r["Ширина, мм"] || r["Ширина"] || 0); // у производителя: ширина
      const lenMin = Number(r["Длина мин, мм"] || r["Длина мин"] || 0);
      const lenMax = Number(r["Длина макс, мм"] || r["Длина макс"] || 0);
      if (!th || !width || !lenMax) return;
      for (let L = lenMin; L <= lenMax; L += 200) {
        // внутренние размеры: width_mm = длина, height_mm = ширина
        result.push({
          supplier_id: "sortament",
          material_id: `steel-s355-${th}`,
          thickness_mm: th,
          std_width_mm: L,
          std_height_mm: width,
          price_per_sheet: null,
          direction: "0°"
        });
      }
    });
    state.sortamentStatus = { loaded: true, error: null, count: result.length, file: "sortament.xlsx" };
    console.log("sortament.xlsx loaded", result.length, "rows");
    return result;
  } catch (e) {
    console.warn("Не удалось загрузить sortament.xlsx", e);
    state.sortamentStatus = { loaded: false, error: e.message, count: 0, file: "sortament.xlsx" };
    showToast("Не удалось загрузить sortament.xlsx — виртуальные листы недоступны");
    return [];
  }
}

function parseSortamentRows(rows) {
  const result = [];
  rows.forEach(r => {
    const th = Number(r["Толщина, мм"] || r["Толщина"] || 0);
    const width = Number(r["Ширина, мм"] || r["Ширина"] || 0);
    const lenMin = Number(r["Длина мин, мм"] || r["Длина мин"] || 0);
    const lenMax = Number(r["Длина макс, мм"] || r["Длина макс"] || 0);
    if (!th || !width || !lenMax) return;
    for (let L = lenMin; L <= lenMax; L += 200) {
      result.push({
        supplier_id: "sortament",
        material_id: `steel-s355-${th}`,
        thickness_mm: th,
        std_width_mm: L,
        std_height_mm: width,
        price_per_sheet: null,
        direction: "0°"
      });
    }
  });
  return result;
}
function initLegendToggle() {
  const btn = document.getElementById("legend-toggle-btn");
  const legend = document.getElementById("legend");
  if (!btn || !legend) return;
  btn.onclick = () => {
    legend.classList.toggle("hidden");
    btn.textContent = legend.classList.contains("hidden") ? "Легенда ▲" : "Легенда ▼";
  };
}

function renderLayoutSelector2() {
  const select = document.getElementById("layout-select-2");
  if (!select) return;
  const list = layoutsByOrder(state.selectedOrderId);
  const placeholder = `<option value="" ${state.selectedLayoutId ? "" : "selected"}>Выберите лист</option>`;
  const opts = list.map(l => `<option value="${l.id}" ${l.id === state.selectedLayoutId ? "selected" : ""}>${layoutLabel(l)}</option>`).join("");
  select.innerHTML = placeholder + opts;
  select.onchange = evt => {
    state.selectedLayoutId = evt.target.value || null;
    state.selectedPlacementId = null;
    renderSelectedLayout2();
    renderLegend2();
  };
}

function initZoomControl2() {
  const zoomSel = document.getElementById("canvas-zoom-2");
  if (!zoomSel) return;
  zoomSel.value = String(state.zoom2 || 1);
  zoomSel.onchange = e => {
    const val = parseFloat(e.target.value);
    state.zoom2 = Number.isFinite(val) ? val : 1;
    renderSelectedLayout2();
  };
}

function initLegendToggle() {
  // кнопка легенды удалена в новой версии; оставляем заглушку
}
function initFitWidth() {
  // кнопка удалена
}

function initLimitControls() {
  const th = document.getElementById("limit-thickness");
  const len = document.getElementById("limit-length");
  const wid = document.getElementById("limit-width");
  if (!th || !len || !wid) return;
  const apply = () => {
    const t = parseFloat(th.value);
    const l = parseFloat(len.value);
    const w = parseFloat(wid.value);
    state.limits.maxThickness = Number.isFinite(t) ? t : Infinity;
    state.limits.maxWidth = Number.isFinite(l) ? l : Infinity;
    state.limits.maxHeight = Number.isFinite(w) ? w : Infinity;
    recalcFromLastV2("Раскрой пересчитан с новыми ограничениями");
  };
  [th, len, wid].forEach(inp => inp.addEventListener("change", apply));
  // установить дефолты из значений в инпутах
  apply();
}

function layoutStats(layout) {
  const sheet = sheetById[layout.sheetId];
  if (!sheet) return {
    sheet: { width: 1, height: 1, materialId: "unknown" },
    sheetArea: 1,
    partsArea: 0,
    cutLength: 0,
    utilization: 0,
    orders: [],
    count: 0,
    uniqueCount: 0
  };
  const sheetArea = sheet.width * sheet.height;
  let partsArea = 0;
  let cutLength = 0;
  const orderIds = new Set();
  const uniqueParts = new Set();

  (layout.placements || []).forEach(p => {
    const part = partById[p.partId];
    if (!part) return;
    const dim = rotatedDims(part, p.rotation);
    partsArea += dim.w * dim.h;
    cutLength += 2 * (dim.w + dim.h);
    orderIds.add(part.orderId || p.orderId);
    uniqueParts.add(part.id);
  });

  const utilization = partsArea / sheetArea * 100;
  const orders = Array.from(orderIds).map(id => orderById[id]).filter(Boolean);

  return {
    sheet,
    sheetArea,
    partsArea,
    cutLength,
    utilization,
    orders,
    count: (layout.placements || []).length,
    uniqueCount: uniqueParts.size
  };
}

function rotatedDims(part, rotation) {
  const rot = ((rotation % 180) + 180) % 180;
  return rot === 90 ? { w: part.h, h: part.w } : { w: part.w, h: part.h };
}

function currentLayout() {
  return (demoData.layouts || []).find(l => l.id === state.selectedLayoutId);
}

function materialById(id) {
  return (demoData.materials || []).find(m => m.id === id);
}

function labelSheetStatus(status) {
  if (status === "available") return "Свободен";
  if (status === "reserved") return "Зарезерв.";
  if (status === "leftover") return "Остаток";
  return status;
}

function initUpload() {
  const btn = document.getElementById("upload-btn");
  const input = document.getElementById("file-input");
  if (!btn || !input) return;

  btn.addEventListener("click", () => {
    if (btn.disabled) {
      alert("Загрузить файл может только авторизованный Технологический отдел или СисАдмин.");
      return;
    }
    input.click();
  });
  input.addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!(canPlan() && isAuthed())) {
      alert("Нет прав для загрузки данных. Авторизуйтесь как Технологический отдел или СисАдмин.");
      input.value = "";
      return;
    }
    try {
      let parsed;
      if (/\.(xlsx?|xls)$/i.test(file.name)) {
        parsed = await parseExcel(file);
      } else {
        const text = await file.text();
        parsed = JSON.parse(text);
      }
      // запомним исходные данные v2, чтобы пересчитать после загрузки сортамента
      const hasV2 = parsed.stock || parsed["склад"] || parsed.demand || parsed["потребность"];
      state.lastParsedV2 = hasV2 ? parsed : null;
      const normalized = maybeConvertV2(parsed);
      validateData(normalized);
      demoData = normalized;
      rebuildIndexes();
      state.selectedLayoutId = null;
      state.selectedPlacementId = null;
      state.dataFileName = file.name;
      state.unplaced = demoData.unplaced || [];
      renderLayoutList();
      renderStockList();
      renderProcurementList();
      renderUnplacedList();
      renderSelectedLayout();
      renderSelectedLayout2();
      renderExecutionFilters();
      renderExecutionDetails();
      renderPlacementList();
      renderLegend();
      renderLegend2();
      renderMainScreen();
      renderMaterialsScreen();
      updateUploadState();
      console.log("DATA LOADED", {
        orders: (demoData.orders || []).length,
        parts: (demoData.parts || []).length,
        sheets: (demoData.sheets || []).length,
        layouts: (demoData.layouts || []).length,
        unplaced: (demoData.unplaced || []).length
      });
    window.dumpState = () => ({
      orders: demoData.orders,
      parts: demoData.parts,
      sheets: demoData.sheets,
      layouts: demoData.layouts,
      unplaced: demoData.unplaced
    });
      showToast("Данные загружены успешно.");
  } catch (err) {
      console.error(err);
      const details = err && err.stack ? "\n\n" + err.stack : "";
      alert("Не удалось загрузить: " + err.message + details);
    } finally {
      input.value = "";
    }
  });
  updateUploadState();
}

function initSortamentUpload() {
  const btn = document.getElementById("sortament-btn");
  const input = document.getElementById("sortament-input");
  if (!btn || !input) return;

  btn.addEventListener("click", () => input.click());
  input.addEventListener("change", async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
      cachedSortament = parseSortamentRows(rows);
      state.sortamentStatus = { loaded: true, error: null, count: cachedSortament.length, file: file.name };
      showToast(`Сортамент загружен (${cachedSortament.length} позиций)`);
      // если уже загружены исходные данные v2 — пересчитаем раскрой с новым сортаментом
      if (state.lastParsedV2) {
        recalcFromLastV2("Раскрой пересчитан с новым сортаментом");
      } else {
        renderMainScreen();
      }
    } catch (err) {
      console.error("Sortament load failed", err);
      state.sortamentStatus = { loaded: false, error: err.message, count: 0, file: file.name };
      showToast("Не удалось загрузить сортамент: " + err.message);
    }
  });
}

function validateData(data) {
  if (!data || typeof data !== "object") throw new Error("Формат неверный");
  const required = ["materials", "sheets", "orders", "parts"];
  required.forEach(key => {
    if (!Array.isArray(data[key])) {
      throw new Error(`Отсутствует массив "${key}"`);
    }
  });
  if (!Array.isArray(data.layouts)) data.layouts = [];
}

// Detect v2 schema (stock/supplier_sheets/demand/constraints) and convert to demoData format
function maybeConvertV2(data) {
  const hasV2 = data.stock || data["склад"];
  const hasDemand = data.demand || data["потребность"];
  if (!hasV2 && !hasDemand) return data; // v1 or already normalized
  const val = (obj, keys, def = null) => {
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== "") return obj[k];
    }
    return def;
  };

  const stock = (data.stock || data["склад"] || []).flatMap(row => {
    const qty = Number(val(row, ["qty", "quantity", "количество"], 1));
    const base = {
      id: row.id,
      materialId: row.material_id,
      thickness: Number(val(row, ["thickness_mm", "толщина_мм", "thickness"], 0)),
      width: Number(val(row, ["width_mm", "ширина_мм", "width", "длина", "длина_мм"], 0)),
      height: Number(val(row, ["height_mm", "высота_мм", "height", "ширина", "ширина_мм"], 0)),
      batch: val(row, ["batch", "партия"], ""),
      status: (row.status ?? "available"),
      leftover: Boolean(val(row, ["leftover", "остаток"], false) === true || String(val(row, ["leftover", "остаток"], "")).toLowerCase() === "true" || Number(val(row, ["leftover", "остаток"], 0)) === 1),
      location: val(row, ["location", "место"], ""),
    };
    // expand by quantity into unique sheet IDs
    const arr = [];
    const count = Math.max(1, qty);
    for (let i = 0; i < count; i++) {
      arr.push({ ...base, id: count > 1 ? `${base.id}#${i + 1}` : base.id });
    }
    return arr;
  });

  const supplier = data.supplier_sheets || data["листы_поставщика"] || [];
  const demand = data.demand || data["потребность"] || [];
  const constraints = (data.constraints || data["ограничения"] || [])[0] || {};
  if (!supplier.length && state.sortamentStatus.loaded) {
    // keep previous status (загружали sortament)
  } else if (supplier.length) {
    state.sortamentStatus = { loaded: true, error: null, count: supplier.length, file: state.sortamentStatus.file || "supplier_sheets" };
  } else {
    state.sortamentStatus = { loaded: false, error: null, count: 0, file: "sortament.xlsx" };
  }
  const gap = Number(constraints.gap_mm ?? constraints.gap ?? 6);
  const kerf = Number(constraints.kerf_mm ?? constraints.kerf ?? 2);
  const useLeftoversFirst = constraints.use_leftovers_first === true || String(constraints.use_leftovers_first).toLowerCase() === "true";
  const maxWidth = Math.min(
    Number(constraints.max_width_mm ?? constraints.max_width ?? Infinity),
    state.limits.maxWidth ?? Infinity
  );
  const maxHeight = Math.min(
    Number(constraints.max_height_mm ?? constraints.max_height ?? Infinity),
    state.limits.maxHeight ?? Infinity
  );
  const maxThickness = Math.min(
    Number(constraints.max_thickness_mm ?? constraints.max_thickness ?? Infinity),
    state.limits.maxThickness ?? Infinity
  );
  const parseRotList = val => {
    if (Array.isArray(val)) return val.map(v => parseInt(v, 10)).filter(v => !Number.isNaN(v));
    if (typeof val === "number") return [val];
    if (typeof val === "string") {
      return val.split(",").map(x => parseInt(x.trim(), 10)).filter(x => !Number.isNaN(x));
    }
    return [];
  };

  const defaultRotation = parseRotList(constraints.default_rotation_allowed);
  if (!defaultRotation.length) defaultRotation.push(0, 90);

  // materials aggregation
  const materialSet = {};
  const addMat = (id, th, dir, grade = "") => {
    if (!id) return;
    if (!materialSet[id]) materialSet[id] = { id, grade, thickness: th, direction: dir || "0°" };
  };
  stock.forEach(s => addMat(s.materialId, s.thickness, "0°"));
  supplier.forEach(s => addMat(s.material_id, s.thickness_mm ?? s.thickness, s.direction));
  demand.forEach(d => addMat(d.material_id, d.thickness_mm ?? d.thickness, "0°"));
  const materials = Object.values(materialSet);

  // parts
  const parts = demand.map(p => {
    const rotParsed = parseRotList(p.rotation_allowed);
    const rot = rotParsed.length ? rotParsed : defaultRotation;
    const pid = `${p.order_id}::${p.part_id}`;
    return {
      id: pid,
      basePartId: p.part_id,
      orderId: p.order_id,
      name: p.name ?? p["название"] ?? p.part_id,
      qty: Number(p.qty ?? 1),
      materialId: p.material_id,
      thickness: Number(p.thickness_mm ?? p.thickness ?? 0),
      w: Number(p.w_mm ?? p.w ?? p["ширина_мм"] ?? 0),
      h: Number(p.h_mm ?? p.h ?? p["высота_мм"] ?? 0),
      rotation: rot,
      color: randomColor(p.part_id)
    };
  });

  // orders
  const ordersMap = {};
  demand.forEach(d => {
    const id = d.order_id;
    if (!ordersMap[id]) {
      ordersMap[id] = {
        id,
        customer: d.customer ?? d["заказчик"] ?? "",
        due: d.due_date ?? d["срок"] ?? "",
        priority: d.priority ?? "",
        note: ""
      };
    }
  });
  const orders = Object.values(ordersMap);

  // generate layouts via simple shelf packing
  let layoutsObj;
  try {
    console.log("generateLayoutsFromV2 input", {
      stock: stock.length,
      supplier: supplier.length,
      parts: parts.length,
      limits: { maxWidth, maxHeight, maxThickness }
    });
    layoutsObj = generateLayoutsFromV2(
      stock,
      supplier,
      parts,
      { gap, kerf, useLeftoversFirst, supplier, maxWidth, maxHeight, maxThickness }
    );
  } catch (e) {
    console.error("generateLayoutsFromV2 failed", e);
    throw new Error("Ошибка раскроя: " + e.message);
  }

  return {
    materials,
    sheets: stock.concat(layoutsObj.virtualSheets || []),
    orders,
    parts,
    layouts: layoutsObj.layouts,
    procurement: layoutsObj.procurement,
    unplaced: layoutsObj.unplaced
  };
}

// Simple greedy shelf packing to produce draft layouts
function generateLayoutsFromV2(stock, supplier, parts, opts) {
  const gap = opts.gap ?? 6;
  const kerf = opts.kerf ?? 2;
  const maxW = opts.maxWidth ?? Infinity;
  const maxH = opts.maxHeight ?? Infinity;
  const maxT = opts.maxThickness ?? Infinity;
  const useLeftoversFirst = opts.useLeftoversFirst ?? false;

  const stockPool = [...stock];
  const virtualSheets = [];
  const procurementMap = {};
  const layouts = [];
  const unplaced = [];

  const normRot = r => {
    if (Array.isArray(r)) return r.map(Number).filter(n => Number.isFinite(n));
    if (typeof r === "string") return r.split(",").map(x => parseInt(x.trim(), 10)).filter(n => !Number.isNaN(n));
    if (typeof r === "number") return [Number(r)];
    return [0, 90];
  };

  // expand parts by quantity, group by material+thickness
  const groups = new Map();
  (parts || []).forEach(p => {
    const w = Number(p.w ?? p.w_mm ?? 0);
    const h = Number(p.h ?? p.h_mm ?? 0);
    const th = Number(p.thickness ?? 0);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;
    const rotList = normRot(p.rotation);
    const key = `${p.materialId}|${th}`;
    if (!groups.has(key)) groups.set(key, []);
    for (let i = 0; i < (p.qty || 1); i++) {
      groups.get(key).push({ ...p, w, h, thickness: th, rotList, area: w * h, __uid: `${p.id}-${i}-${Math.random()}` });
    }
  });

  const procurementKey = vs => `${vs.supplierId}|${vs.materialId}|${vs.thickness}|${vs.width}x${vs.height}`;
  const adjustProcurement = (vs, delta, ordersUsed = []) => {
    if (!vs) return;
    const key = procurementKey(vs);
    if (!procurementMap[key]) {
      procurementMap[key] = {
        supplierId: vs.supplierId,
        materialId: vs.materialId,
        thickness: vs.thickness,
        width: vs.width,
        height: vs.height,
        qty: 0,
        price: vs.price,
        leadTime: vs.leadTime,
        orders: new Set()
      };
    }
    procurementMap[key].qty += delta;
    ordersUsed.forEach(o => procurementMap[key].orders.add(o));
    if (procurementMap[key].qty <= 0) delete procurementMap[key];
  };

  const bestCapacity = (sheet, part) => {
    const rotations = part.rotList && part.rotList.length ? part.rotList : [0];
    let best = 0;
    for (const r of rotations) {
      const dim = rotatedDims(part, r);
      const nx = Math.floor((sheet.width + gap) / (dim.w + gap));
      const ny = Math.floor((sheet.height + gap) / (dim.h + gap));
      const cap = Math.max(0, nx) * Math.max(0, ny);
      best = Math.max(best, cap);
    }
    return best;
  };

  const tryOrderPlacements = (sheet, orderedParts, layoutIdx) => {
    let x = 0, y = 0, rowH = 0;
    const placements = [];
    const used = new Set();
    const tryPlace = (p) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        for (const r of p.rotList || [0]) {
          const dim = rotatedDims(p, r);
          if (x + dim.w <= sheet.width && y + dim.h <= sheet.height) {
          placements.push({ id: `pl-${layoutIdx}-${placements.length + 1}`, partId: p.id, orderId: p.orderId, x, y, rotation: r });
            used.add(p.__uid);
            x += dim.w + gap;
            rowH = Math.max(rowH, dim.h);
            return true;
          }
        }
        x = 0;
        y += rowH + gap;
        rowH = 0;
      }
      return false;
    };
    orderedParts.forEach(tryPlace);
    const usedArea = placements.reduce((s, pl) => {
      const part = orderedParts.find(p => p.id === pl.partId && used.has(p.__uid));
      if (!part) return s;
      const dim = rotatedDims(part, pl.rotation);
      return s + dim.w * dim.h;
    }, 0);
    const util = usedArea / (sheet.width * sheet.height);
    return { placements, used, util };
  };

  const bestPackingForSheet = (sheet, pool, layoutIdx) => {
    // Берём только детали, которые в принципе помещаются на этот лист
    let candidates = pool.filter(p => bestCapacity(sheet, p) > 0);
    if (!candidates.length) return null;

    // counts per partId
    const cnt = {};
    candidates.forEach(p => { cnt[p.id] = (cnt[p.id] || 0) + 1; });

    const byArea = [...candidates].sort((a, b) => b.area - a.area);
    const byAreaRev = [...byArea].reverse();
    const byWidth = [...candidates].sort((a, b) => b.w - a.w || b.h - a.h);
    const byHeight = [...candidates].sort((a, b) => b.h - a.h || b.w - a.w);
    const byIdGroup = [...candidates].sort((a, b) => (a.id > b.id ? 1 : -1));
    const byCountArea = [...candidates].sort((a, b) => ( (cnt[b.id]*b.area) - (cnt[a.id]*a.area) ) || (b.area - a.area));

    const orders = [byArea, byAreaRev, byWidth, byHeight, byIdGroup, byCountArea];
    for (let i = 0; i < 250; i++) orders.push([...byArea].sort(() => Math.random() - 0.5));

    let best = null;
    for (const ord of orders) {
      const res = tryOrderPlacements(sheet, ord, layoutIdx);
      if (!best || res.util > best.util) best = res;
    }
    return best;
  };

  const fitsLimits = (s) => s.width <= maxW && s.height <= maxH && s.thickness <= maxT;

  for (const [key, groupParts] of groups.entries()) {
    const [materialId, thicknessStr] = key.split("|");
    const thickness = Number(thicknessStr);
    let remaining = groupParts.sort((a, b) => b.area - a.area);

    const stockCandidates = stockPool
      .filter(s => s.materialId === materialId && s.thickness === thickness && s.status !== "reserved" && fitsLimits(s))
      .sort((a, b) => {
        if (useLeftoversFirst && a.leftover !== b.leftover) return a.leftover ? -1 : 1;
        // крупные листы раньше, чтобы вместить большие панели
        return (b.width * b.height) - (a.width * a.height);
      });

    for (const sheet of stockCandidates) {
      if (!remaining.length) break;
      const best = bestPackingForSheet(sheet, remaining, layouts.length);
      if (!best || !best.placements.length) continue;
      layouts.push({ id: `layout-${layouts.length + 1}`, name: sheet.id, sheetId: sheet.id, status: "draft", kerf, gap, createdBy: "auto", placements: best.placements });
      remaining = remaining.filter(p => !best.used.has(p.__uid));
      stockPool.splice(stockPool.indexOf(sheet), 1);
    }

    while (remaining.length) {
      const candidates = (opts.supplier || supplier)
        .filter(sup => sup.material_id === materialId && Number(sup.thickness_mm ?? sup.thickness ?? thickness) === thickness)
        .map(sup => {
          const w = Number(sup.std_width_mm ?? sup.width_mm ?? sup.width ?? 0);
          const h = Number(sup.std_height_mm ?? sup.height_mm ?? sup.height ?? 0);
          // capacity of largest remaining part on this sheet
          const cap = bestCapacity({ width: w, height: h, thickness }, remaining[0]);
          return { sup, width: w, height: h, area: w * h, cap };
        })
        .filter(c => fitsLimits({ width: c.width, height: c.height, thickness }))
        .filter(c => c.cap > 0)
        .sort((a, b) => {
          if (b.cap !== a.cap) return b.cap - a.cap; // больше вместимость — выше
          return a.area - b.area; // при равной вместимости — меньшая площадь
        });

      const choice = candidates[0];
      if (!choice) {
        const bad = remaining.shift();
        if (bad) unplaced.push({ partId: bad.id, reason: "! Нет такого листа на складе и у поставщиков" });
        continue;
      }

      const sup = choice.sup;
      const vs = {
        id: `virt-${materialId}-${thickness}-${choice.width}x${choice.height}-${virtualSheets.length + 1}`,
        materialId,
        thickness,
        width: choice.width,
        height: choice.height,
        batch: "to_purchase",
        status: "virtual",
        leftover: false,
        location: "to_purchase",
        supplierId: sup.supplier_id || sup.supplier || "supplier",
        price: sup.price_per_sheet ?? sup.price ?? null,
        leadTime: sup.lead_time_days ?? sup.lead_time ?? null
      };
      virtualSheets.push(vs);
      const best = bestPackingForSheet(vs, remaining, layouts.length);
      const ordersUsed = best && best.placements ? Array.from(new Set(best.placements.map(pl => pl.orderId))) : [];
      adjustProcurement(vs, +1, ordersUsed);

      if (best && best.placements.length) {
        layouts.push({ id: `layout-${layouts.length + 1}`, name: vs.id, sheetId: vs.id, status: "draft", kerf, gap, createdBy: "auto", placements: best.placements });
        remaining = remaining.filter(p => !best.used.has(p.__uid));
      } else {
        remaining.forEach(p => unplaced.push({ partId: p.id, reason: "Не удалось разместить на листе поставщика" }));
        remaining = [];
      }
    }
  }

  const procurement = Object.values(procurementMap);
  return { layouts, virtualSheets, procurement, unplaced };
}
function findThickness(materialId, stock, supplier) {
  const s = stock.find(x => x.materialId === materialId);
  if (s) return s.thickness;
  const sup = supplier.find(x => x.material_id === materialId);
  if (sup) return Number(sup.thickness_mm ?? sup.thickness ?? 0);
  return 0;
}

async function parseExcel(file) {
  if (typeof XLSX === "undefined") throw new Error("XLSX library not loaded");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheetByAlias = names => {
    const lower = Object.fromEntries(Object.keys(wb.Sheets).map(k => [k.toLowerCase(), k]));
    for (const n of names) {
      const real = lower[n.toLowerCase()];
      if (real) return wb.Sheets[real];
    }
    return null;
  };
  const table = aliases => {
    const ws = sheetByAlias(Array.isArray(aliases) ? aliases : [aliases]);
    return ws ? XLSX.utils.sheet_to_json(ws, { defval: "" }) : [];
  };

  const canonicalKey = key => {
    const k = String(key).trim().toLowerCase().replace(/\s+/g, "_");
    const map = {
      "ид": "id",
      "id": "id",
      "марка": "grade",
      "толщина": "thickness_mm",
      "толщина_мм": "thickness_mm",
      "направление": "direction",
      "материал_id": "material_id",
      "материал": "material_id",
      "длина": "width_mm",
      "длина_мм": "width_mm",
      "длина_листа": "width_mm",
      "width": "width_mm",
      "width_mm": "width_mm",
      "ширина": "height_mm",
      "ширина_мм": "height_mm",
      "ширина_листа": "height_mm",
      "стд_ширина_мм": "std_width_mm",
      "std_ширина_мм": "std_width_mm",
      "стд_высота_мм": "std_height_mm",
      "std_высота_мм": "std_height_mm",
      "стд_ширина": "std_width_mm",
      "стд_высота": "std_height_mm",
      "высота": "height_mm",
      "высота_мм": "height_mm",
      "партия": "batch",
      "статус": "status",
      "остаток": "leftover",
      "место": "location",
      "местонахождение": "location",
      "заказчик": "customer",
      "срок": "due",
      "приоритет": "priority",
      "примечание": "note",
      "order_id": "order_id",
      "заказ": "order_id",
      "название": "name",
      "имя": "name",
      "количество": "qty",
      "кол-во": "qty",
      "quantity": "qty",
      "w": "w_mm",
      "h": "h_mm",
      "w_мм": "w_mm",
      "h_мм": "h_mm",
      "ширина_детали": "w_mm",
      "высота_детали": "h_mm",
      "поворот": "rotation",
      "поворот_допустим": "rotation_allowed",
      "цвет": "color",
      "sheet_id": "sheet_id",
      "лист_id": "sheet_id",
      "лист": "sheet_id",
      "kerf": "kerf_mm",
      "kerf_mm": "kerf_mm",
      "gap": "gap_mm",
      "gap_mm": "gap_mm",
      "создал": "created_by",
      "layout_id": "layout_id",
      "карта_id": "layout_id",
      "карта": "layout_id",
      "part_id": "part_id",
      "деталь_id": "part_id",
      "деталь": "part_id",
      "x": "x_mm",
      "x_мм": "x_mm",
      "y": "y_mm",
      "y_мм": "y_mm"
    };
    return map[k] || k;
  };

  const normalizeRow = row =>
    Object.fromEntries(
      Object.entries(row).map(([k, v]) => [
        canonicalKey(String(k)),
        v
      ])
    );

  // v2 sheets (raw) -------------------------------------------------
  const v2Stock = table(["stock", "склад"]).map(normalizeRow);
  let v2Supplier = table(["supplier_sheets", "листы_поставщика"]).map(normalizeRow);
  const v2Demand = table(["demand", "потребность"]).map(normalizeRow);
  const v2Constraints = table(["constraints", "ограничения"]).map(normalizeRow);

  if (!v2Supplier.length) {
    v2Supplier = await loadSortamentAsSupplier();
  }

  // If v2 structure present, return it directly (maybeConvertV2 will normalize)
  if (v2Stock.length || v2Supplier.length || v2Demand.length || v2Constraints.length) {
    return {
      stock: v2Stock,
      supplier_sheets: v2Supplier,
      demand: v2Demand,
      constraints: v2Constraints
    };
  }

  // v1 structure ----------------------------------------------------
  const materials = table(["materials", "материалы"]).map(normalizeRow).map(m => ({
    id: m.id,
    grade: m.grade,
    thickness: Number(m.thickness_mm ?? m.thickness ?? 0),
    direction: m.direction || "0°"
  }));

  const sheets = table(["sheets", "листы"]).map(normalizeRow).map(s => ({
    id: s.id,
    materialId: s.material_id,
    width: Number(s.width_mm ?? s.width ?? 0),
    height: Number(s.height_mm ?? s.height ?? 0),
    batch: s.batch || "",
    status: s.status || "available",
    leftover: s.leftover === true || String(s.leftover).toLowerCase() === "true" || Number(s.leftover) === 1,
    location: s.location || ""
  }));

  const orders = table(["orders", "заказы"]).map(normalizeRow).map(o => ({
    id: o.id,
    customer: o.customer || "",
    due: o.due || "",
    priority: o.priority || "",
    note: o.note || ""
  }));

  const parts = table(["parts", "детали"]).map(normalizeRow).map(p => ({
    id: p.id,
    orderId: p.order_id,
    name: p.name || p.id,
    qty: Number(p.qty ?? 1),
    materialId: p.material_id,
    w: Number(p.w_mm ?? p.w ?? 0),
    h: Number(p.h_mm ?? p.h ?? 0),
    rotation: typeof p.rotation === "string"
      ? p.rotation.split(",").map(x => parseInt(x.trim(), 10)).filter(x => !Number.isNaN(x))
      : Array.isArray(p.rotation) ? p.rotation : [],
    color: p.color || ""
  }));

  const layouts = table(["layouts", "карты"]).map(normalizeRow).map(l => ({
    id: l.id,
    name: l.name || l.id,
    sheetId: l.sheet_id || l.sheetid || l.sheet,
    status: l.status || "draft",
    kerf: Number(l.kerf_mm ?? l.kerf ?? 0),
    gap: Number(l.gap_mm ?? l.gap ?? 0),
    createdBy: l.created_by || "",
    placements: []
  }));

  const placementsRaw = table(["placements", "размещения"]).map(normalizeRow).map(p => ({
    id: p.id,
    layoutId: p.layout_id || p.layoutid || p.layout,
    partId: p.part_id || p.partid || p.part,
    x: Number(p.x_mm ?? p.x ?? 0),
    y: Number(p.y_mm ?? p.y ?? 0),
    rotation: Number(p.rotation ?? 0)
  }));

  const byLayout = {};
  placementsRaw.forEach(p => {
    if (!byLayout[p.layoutId]) byLayout[p.layoutId] = [];
    byLayout[p.layoutId].push(p);
  });

  layouts.forEach(l => {
    l.placements = byLayout[l.id] || [];
  });

  // v2 sheets (optional)
  const stock = table(["stock", "склад"]);
  let supplier_sheets = table(["supplier_sheets", "листы_поставщика"]);
  if (!supplier_sheets.length) supplier_sheets = await loadSortamentAsSupplier();
  const demand = table(["demand", "потребность"]);
  const constraints = table(["constraints", "ограничения"]);

  return { materials, sheets, orders, parts, layouts, stock, supplier_sheets, demand, constraints };
}
