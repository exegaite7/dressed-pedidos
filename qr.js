// =========================================================
// QR.JS — Dibuja un código QR, sin depender de ninguna página externa
// (nada pasa por servidores de terceros).
//
// Un QR es el texto convertido en ceros y unos, más datos repetidos para
// que se pueda leer aunque esté un poco tapado o sucio (corrección de
// errores "M": aguanta cerca del 15%). Alcanza para textos de hasta 106 letras.
// =========================================================
'use strict';

const qr = (() => {
  // Por tamaño (versión 1 a 6): casilleros totales, corrección por bloque y cantidad de bloques
  const TOTAL = [0, 26, 44, 70, 100, 134, 172];
  const CORRIGE = [0, 10, 16, 26, 18, 24, 16];
  const BLOQUES = [0, 1, 1, 1, 2, 2, 4];

  // Multiplicación especial que usa la corrección de errores (campo de Galois 256)
  const por = (x, y) => {
    let z = 0;
    for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
    return z;
  };
  function divisor(n) {
    const r = Array(n).fill(0);
    r[n - 1] = 1;
    let raiz = 1;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) { r[j] = por(r[j], raiz); if (j + 1 < n) r[j] ^= r[j + 1]; }
      raiz = por(raiz, 2);
    }
    return r;
  }
  function resto(datos, div) {
    const r = div.map(() => 0);
    for (const b of datos) { const k = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= por(c, k); }); }
    return r;
  }

  function codigo(texto) {
    const bytes = [...new TextEncoder().encode(texto)];
    let v = 1;
    while (v <= 6 && bytes.length + 2 > TOTAL[v] - CORRIGE[v] * BLOQUES[v]) v++;
    if (v > 6) throw new Error('Texto muy largo para el QR');

    // 1) El texto, en bits: tipo (4) + largo (8) + letras + relleno
    const lugar = TOTAL[v] - CORRIGE[v] * BLOQUES[v];
    let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map(b => b.toString(2).padStart(8, '0')).join('') + '0000';
    const palabras = bits.match(/.{8}/g).map(b => parseInt(b, 2));
    for (let x = 0xec; palabras.length < lugar; x ^= 0xec ^ 0x11) palabras.push(x);

    // 2) Se parte en bloques, se calcula la corrección y se mezclan
    const nb = BLOQUES[v], cortos = nb - (TOTAL[v] % nb), corto = Math.floor(TOTAL[v] / nb) - CORRIGE[v];
    const div = divisor(CORRIGE[v]);
    const bloques = [];
    for (let i = 0, k = 0; i < nb; i++) { const n = corto + (i < cortos ? 0 : 1); const d = palabras.slice(k, k += n); bloques.push([d, resto(d, div)]); }
    const final = [];
    for (let i = 0; i <= corto; i++) bloques.forEach(([d]) => { if (i < d.length) final.push(d[i]); });
    for (let i = 0; i < CORRIGE[v]; i++) bloques.forEach(([, e]) => final.push(e[i]));

    // 3) Las partes fijas: los tres cuadrados, el chico de abajo y las guías
    const lado = v * 4 + 17;
    const m = Array.from({ length: lado }, () => Array(lado).fill(false));
    const fijo = Array.from({ length: lado }, () => Array(lado).fill(false));
    const poner = (x, y, negro) => { if (x >= 0 && y >= 0 && x < lado && y < lado) { m[y][x] = negro; fijo[y][x] = true; } };
    for (let i = 0; i < lado; i++) { poner(6, i, i % 2 === 0); poner(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [lado - 4, 3], [3, lado - 4]])
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); poner(cx + x, cy + y, d !== 2 && d !== 4); }
    if (v > 1) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) poner(lado - 7 + x, lado - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    const formato = mascara => {
      let r = mascara; // nivel M = 00
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((mascara << 10) | r) ^ 0x5412;
      const bit = i => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) poner(8, i, bit(i));
      poner(8, 7, bit(6)); poner(8, 8, bit(7)); poner(7, 8, bit(8));
      for (let i = 9; i < 15; i++) poner(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) poner(lado - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) poner(8, lado - 15 + i, bit(i));
      poner(8, lado - 8, true);
    };
    formato(0);

    // 4) Los datos van en zigzag, de abajo a la derecha hacia arriba
    let i = 0;
    for (let der = lado - 1; der >= 1; der -= 2) {
      if (der === 6) der = 5;
      for (let paso = 0; paso < lado; paso++) for (let j = 0; j < 2; j++) {
        const x = der - j;
        const y = ((der + 1) & 2) === 0 ? lado - 1 - paso : paso;
        if (!fijo[y][x] && i < final.length * 8) { m[y][x] = ((final[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
      }
    }

    // 5) Se prueban las 8 "máscaras" y queda la que deja menos manchas grandes
    const MASCARAS = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
      (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];
    const aplicar = k => { for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) if (!fijo[y][x] && MASCARAS[k](x, y) === 0) m[y][x] = !m[y][x]; };
    const puntaje = () => {
      const filas = m.map(f => f.map(Number).join(''));
      const lineas = [...filas, ...filas.map((_, x) => filas.map(f => f[x]).join(''))];
      let p = 0;
      for (const l of lineas) {
        for (const t of l.match(/0{5,}|1{5,}/g) || []) p += t.length - 2;
        p += 40 * (l.match(/(?=00001011101|10111010000)/g) || []).length;
      }
      for (let y = 1; y < lado; y++) for (let x = 1; x < lado; x++) if (m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3;
      return p;
    };
    let mejor = 0, menos = Infinity;
    for (let k = 0; k < 8; k++) { aplicar(k); formato(k); const p = puntaje(); if (p < menos) { menos = p; mejor = k; } aplicar(k); }
    aplicar(mejor);
    formato(mejor);
    return m;
  }

  // Negro sobre blanco y con margen: los lectores lo necesitan así
  const svg = (texto, etiqueta) => {
    const m = codigo(texto);
    const lado = m.length + 8;
    const trazo = m.map((f, y) => f.map((negro, x) => (negro ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')).join('');
    return `<svg class="qr" viewBox="0 0 ${lado} ${lado}" role="img" aria-label="${etiqueta}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${lado}v${lado}H0z"/><path fill="#000" d="${trazo}"/></svg>`;
  };
  return { svg, matriz: codigo };
})();
