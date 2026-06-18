/**
 * =====================================================
 *  CALCULADORA — CICLO ABSORCIÓN LiBr-H₂O
 *  Correlaciones ASHRAE
 *  script.js  (versión corregida)
 * =====================================================
 */

/* -------------------------------------------------------
   1. PRESIÓN DE SATURACIÓN DEL AGUA PURA
      log P = 7.05 - 1596.49/T - 104095.5/T²
      T en Kelvin, P en kPa
   ------------------------------------------------------- */

  function pvs(T_C) {
  const T = 273 + T_C;
  return Math.pow(10, 7.05 - 1596.49 / T - 104095.5 / (T * T));
}


/* -------------------------------------------------------
   2. COEFICIENTES ASHRAE PARA EQUILIBRIO LiBr-H₂O
      t_solucion = B(X) + t_refrigerante * A(X)
      X en % LiBr, temperaturas en °C
      NOTA: B2 = +0.152286 (positivo, según tabla ASHRAE original)
   ------------------------------------------------------- */
function coefA(X) {
  return -2.00755 + 0.16976 * X - 0.003133362 * X * X + 0.0000197668 * X * X * X;
}
function coefB(X) {
  return 124.937 - 7.71649 * X + 0.152286 * X * X - 0.000795090 * X * X * X;
}


/* -------------------------------------------------------
   3. HALLAR CONCENTRACIÓN X
      Método: barrido numérico fino (0.001% de paso)
      Ecuación: coefB(X) + t_ref * coefA(X) = t_sol
      Rango físico: 45–70 % LiBr
   ------------------------------------------------------- */
function hallarConcentracion(t_sol, t_ref) {
  let bestX = NaN, bestErr = 1e9;
  for (let X = 45; X <= 70; X += 0.001) {
    const err = Math.abs(coefB(X) + t_ref * coefA(X) - t_sol);
    if (err < bestErr) { bestErr = err; bestX = X; }
  }
  return (bestErr < 2.0) ? bestX : NaN;
}

/* -------------------------------------------------------
   4. ENTALPÍA DE LA SOLUCIÓN LiBr-H₂O (ASHRAE Fig. 30)
      H = A(X) + B(X)*T + C(X)*T²
      T en °C, X en % LiBr, H en kJ/kg-solución
      Rango: 40 < X < 70 %, 15 < T < 165 °C
   ------------------------------------------------------- */
function entalpiaLiBr(X, T) {
  const An = [-2024.33, 163.309, -4.88161, 0.06302948, -2.913705e-4];
  const Bn = [18.2829, -1.1691757, 3.248041e-2, -4.0341814e-4, 1.8520569e-6];
  const Cn = [-3.70008214e-2, 2.8877666e-3, -8.1313015e-5, 9.9116628e-7, -4.4441207e-9];
  let AA = 0, BB = 0, CC = 0;
  for (let n = 0; n < 5; n++) {
    const Xn = Math.pow(X, n);
    AA += An[n] * Xn;
    BB += Bn[n] * Xn;
    CC += Cn[n] * Xn;
  }
  return AA + BB * T + CC * T * T;
}

/* -------------------------------------------------------
   5. ENTALPÍAS DEL AGUA PURA
   ------------------------------------------------------- */
function entalpiaLiq(T) { return 4.19 * T; }         // kJ/kg  (líquido)
function entalpiaVap(T) { return 2501 + 1.88 * T; }  // kJ/kg  (vapor)

/* -------------------------------------------------------
   6. FUNCIÓN PRINCIPAL — CALCULAR
   ------------------------------------------------------- */
function calcular() {
  // Leer entradas
  const T_evap  = parseFloat(document.getElementById('T_evap').value);
  const T_cond  = parseFloat(document.getElementById('T_cond').value);
  const T_abs   = parseFloat(document.getElementById('T_abs').value);
  const T_gen   = parseFloat(document.getElementById('T_gen').value);
  const Pe      = parseFloat(document.getElementById('Pe').value);
  const DeltaT  = parseFloat(document.getElementById('DeltaT_int').value);

  if ([T_evap, T_cond, T_abs, T_gen, Pe, DeltaT].some(isNaN)) {
    alert('Por favor ingrese todos los valores numéricos.');
    return;
  }

  // --- Presiones de saturación ---
  const P8 = pvs(T_evap);   // Pevap
  const P6 = pvs(T_cond);   // Pcond

  // --- Concentraciones (ASHRAE: t_sol = B(X) + t_ref * A(X)) ---
  // Generador: solución a T_gen, refrigerante (vapor) a T_cond
  const X2 = hallarConcentracion(T_gen, T_cond);
  // Absorbedor: solución a T_abs, refrigerante (vapor) a T_evap
  const X4 = hallarConcentracion(T_abs, T_evap);

  if (isNaN(X2) || isNaN(X4)) {
    alert('No se pudo calcular la concentración. Verifique los parámetros de entrada.');
    return;
  }

  // --- Entalpías del agua (refrigerante) ---
  const H6 = entalpiaLiq(T_cond);   // Punto 6 — condensado líquido
  const H8 = entalpiaVap(T_evap);   // Punto 8 — vapor del evaporador
  const H5 = entalpiaVap(T_gen);    // Punto 5 — vapor del generador

  // --- Flujo de refrigerante ---
  const m8 = (Pe * 3600) / (H8 - H6);   // kg/h

  // --- Relación de circulación ---
  const f  = X2 / (X2 - X4);            // m4/m8
  const m4 = f * m8;                    // solución fuerte [kg/h]
  const m3 = m4 - m8;                   // solución débil  [kg/h]
  const m2 = m3;                        // m2 = m3

  // --- Intercambiador de calor ---
  // T7 = T_abs + DeltaT  (temperatura de salida solución débil del intercambiador)
  const T7 = T_abs + DeltaT;
  const H4 = entalpiaLiBr(X4, T_abs);  // Punto 4 = Punto 1 (bomba despreciable)
  const H1 = H4;
  const H2 = entalpiaLiBr(X2, T_gen);  // Punto 2 — salida generador
  const H7 = entalpiaLiBr(X2, T7);     // Punto 7 — sol. débil enfriada
  const H3 = H7;                        // Punto 3 = Punto 7

  // Balance intercambiador → H9
  const H9 = H1 + (m2 / m4) * (H2 - H7);

  // --- Balances energéticos [kW] ---
  const Qgen  = (m2 * H2 + m8 * H5 - m4 * H9) / 3600;
  const Qcond = m8 * (H5 - H6) / 3600;
  const Qabs  = (m3 * H7 + m8 * H8 - m4 * H4) / 3600;
  const Qint  = m2 * (H2 - H7) / 3600;

  const Qevap = Pe;

// Mostrar valores sobre la imagen
document.getElementById("vQcond").textContent = Qcond.toFixed(2);
document.getElementById("vQgen").textContent = Qgen.toFixed(2);
document.getElementById("vQevap").textContent = Qevap.toFixed(2);
document.getElementById("vQint").textContent = Qint.toFixed(2);
document.getElementById("vQabs").textContent = Qabs.toFixed(2);


  // --- Rendimiento ---
  const COP    = Pe / Math.abs(Qgen);
  const eta    = (Math.abs(T_gen - T7) / Math.abs(T_gen - T_abs)) ;
  const recirc = m4 / m8;

  // Verificación global (Wb ≈ 0)
  const Wb = Pe + Qgen - Qabs - Qcond;

  // =====================================================
  //  ACTUALIZAR DOM
  // =====================================================
  set('r_P8', P8.toFixed(3));
  set('r_P6', P6.toFixed(3));
  set('r_X2', X2.toFixed(2));
  set('r_X4', X4.toFixed(2));
  set('r_m8', m8.toFixed(2));
  set('r_m4', m4.toFixed(2));
  set('r_m3', m3.toFixed(2));
  set('r_Qgen',  Qgen.toFixed(3));
  set('r_Qcond', Qcond.toFixed(3));
  set('r_Qabs',  Qabs.toFixed(3));
  set('r_Qint',  Qint.toFixed(3));
  set('r_COP', COP.toFixed(3));
  set('r_eta', eta.toFixed(2));
  set('r_f',   recirc.toFixed(2));

  // Tabla de estados (9 puntos)
  const estados = [
    { pt:'1', P:P6,  T:T_abs,  X:X4,  H:H1,  m:m4 },
    { pt:'2', P:P6,  T:T_gen,  X:X2,  H:H2,  m:m2 },
    { pt:'3', P:P8,  T:' ',    X:X2,  H:H3,  m:m2 },
    { pt:'4', P:P8,  T:T_abs,  X:X4,  H:H4,  m:m4 },
    { pt:'5', P:P6,  T:T_gen,  X:'0', H:H5,  m:m8 },
    { pt:'6', P:P6,  T:T_cond, X:'0', H:H6,  m:m8 },
    { pt:'7', P:P6,  T:T7,     X:X2,  H:H7,  m:m2 },
    { pt:'8', P:P8,  T:T_evap, X:'0', H:H8,  m:m8 },
    { pt:'9', P:P6,  T:' ',    X:X4,  H:H9,  m:m4 },
  ];

  const tbody = document.getElementById('tbodyEstados');
  tbody.innerHTML = '';
  estados.forEach(e => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${e.pt}</td>
      <td>${typeof e.P==='number' ? e.P.toFixed(3) : e.P}</td>
      <td>${typeof e.T==='number' ? e.T.toFixed(1) : e.T}</td>
      <td>${typeof e.X==='number' ? e.X.toFixed(2) : e.X}</td>
      <td>${typeof e.H==='number' ? e.H.toFixed(2) : e.H}</td>
      <td>${typeof e.m==='number' ? e.m.toFixed(2) : e.m}</td>
    `;
    tbody.appendChild(tr);
  });



  // Balance global
  const balEl = document.getElementById('balanceCheck');
  if (Math.abs(Wb) < 0.15) {
    balEl.className = 'balance-check ok';
    balEl.textContent = `✓  Balance global verificado: Ẇb = ${Wb.toFixed(4)} kW ≈ 0  (bomba despreciable)`;
  } else {
    balEl.className = 'balance-check warn';
    balEl.textContent = `⚠  Balance global: Ẇb = ${Wb.toFixed(4)} kW — Revisar parámetros`;
  }

  document.getElementById('resultSection').style.display = 'block';
  document.getElementById('resultSection').scrollIntoView({ behavior: 'smooth' });
}

function set(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}


window.addEventListener('DOMContentLoaded', () => { calcular(); });



