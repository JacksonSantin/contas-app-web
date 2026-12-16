// Gráficos em SVG (barras, rosca e anel de progresso), sem bibliotecas.

import { formatarMoeda } from './core.js';

export function anelProgresso(progresso, texto) {
  const p = Math.max(0, Math.min(1, Number(progresso) || 0));
  const r = 44;
  const c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 110 110" role="img" aria-label="${Math.round(p * 100)}%">
    <circle cx="55" cy="55" r="${r}" fill="none" class="ring-track" stroke-width="12"/>
    <circle cx="55" cy="55" r="${r}" fill="none" class="ring-fill" stroke-width="12" stroke-linecap="round"
      stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - p)).toFixed(2)}" transform="rotate(-90 55 55)"/>
    <text x="55" y="55" text-anchor="middle" dominant-baseline="central" class="ring-text">${texto}</text>
  </svg>`;
}

export function graficoBarras(dados) {
  const W = 600;
  const H = 224;
  const topo = 10;
  const alturaPlot = 170;
  const baseY = topo + alturaPlot;
  const max = Math.max(1, ...dados.map((d) => Number(d.pago) + Number(d.pendente)));
  const grupoW = W / Math.max(1, dados.length);
  const barraW = Math.min(44, grupoW * 0.46);

  let svg = `<svg class="bar-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Gráfico dos últimos 6 meses">`;
  for (let i = 1; i <= 3; i++) {
    const y = baseY - (alturaPlot * i) / 4;
    svg += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" class="chart-grid"/>`;
  }
  dados.forEach((d, i) => {
    const cx = i * grupoW + grupoW / 2;
    const x = cx - barraW / 2;
    const hPago = alturaPlot * (Number(d.pago) / max);
    const hPend = alturaPlot * (Number(d.pendente) / max);
    if (hPago > 0) {
      svg += `<rect x="${x.toFixed(1)}" y="${(baseY - hPago).toFixed(1)}" width="${barraW.toFixed(1)}" height="${hPago.toFixed(1)}" rx="5" class="bar-pago"><title>${d.rotulo}: pago ${formatarMoeda(d.pago)}</title></rect>`;
    }
    if (hPend > 0) {
      svg += `<rect x="${x.toFixed(1)}" y="${(baseY - hPago - hPend).toFixed(1)}" width="${barraW.toFixed(1)}" height="${hPend.toFixed(1)}" rx="5" class="bar-pendente"><title>${d.rotulo}: pendente ${formatarMoeda(d.pendente)}</title></rect>`;
    }
    svg += `<text x="${cx.toFixed(1)}" y="${baseY + 28}" text-anchor="middle" class="chart-label">${d.rotulo}</text>`;
  });
  svg += '</svg>';
  return svg;
}

export function graficoRosca(fatias, centro = '') {
  const total = fatias.reduce((s, f) => s + (Number(f.valor) || 0), 0);
  const cx = 80;
  const cy = 80;
  const r = 60;
  const C = 2 * Math.PI * r;
  let svg = `<svg class="donut" viewBox="0 0 160 160" role="img" aria-label="Gráfico por categoria">`;
  svg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--surface-variant)" stroke-width="18"/>`;
  if (total > 0) {
    let inicio = 0; // em graus
    fatias.forEach((f) => {
      const varredura = 360 * ((Number(f.valor) || 0) / total);
      const arco = Math.max(0.5, varredura - 2);
      const dash = (arco / 360) * C;
      const offset = -(inicio / 360) * C;
      svg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${f.cor}" stroke-width="18" stroke-dasharray="${dash.toFixed(2)} ${(C - dash).toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${f.rotulo}: ${formatarMoeda(f.valor)}</title></circle>`;
      inicio += varredura;
    });
  }
  svg += `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" class="donut-text">${centro}</text>`;
  svg += '</svg>';
  return svg;
}
