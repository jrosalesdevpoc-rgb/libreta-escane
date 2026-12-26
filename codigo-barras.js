/* ---------- Leer un código de barras de una foto: EAN-13, EAN-8 y UPC-A ----------
 * La cámara en vivo no se puede usar dentro de Apps Script (el marco de Google no da el permiso): se saca una foto
 * con la cámara del teléfono y se lee aquí. Donde el navegador trae BarcodeDetector (Chrome en Android) se usa ese
 * (escaner.js); este lector es para los demás (iPhone). Sin librerías: los códigos de los productos del comercio
 * son EAN-13 (un UPC-A es un EAN-13 que empieza con 0) o EAN-8.
 * Cómo: recorre la foto por varias líneas (horizontales y verticales, en los dos sentidos), pasa cada línea a tramos
 * oscuros y claros, y busca las guardas y los dígitos por el ancho de cada tramo. Una foto puede traer varios códigos
 * (los productos del cliente juntos): vale cada código que leen al menos MIN_LINEAS líneas distintas y, si ninguno
 * llega, el más leído. El dígito verificador descarta las lecturas malas.
 */
// Anchos (en módulos: espacio, barra, espacio, barra) de cada dígito en código L. El R tiene los mismos anchos
// (empieza con barra) y el G, al revés.
const ANCHOS_L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112']
  .map(t => t.split('').map(Number));
const ANCHOS_G = ANCHOS_L.map(a => a.slice().reverse());
// La mezcla de L y G de la mitad izquierda de un EAN-13 dice su primer dígito
const PARIDAD_EAN13 = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL',
  'LGGLGL'];
const LINEAS_POR_EJE = 40;       // líneas que se recorren a lo ancho y a lo alto (más: no se salta un código chico)
const MIN_LINEAS = 2;            // con varios códigos, cada uno debe leerse en al menos estas líneas
const MAX_DISTANCIA_DIGITO = 1.6; // cuánto puede alejarse un dígito de su patrón (suma de diferencias, en módulos)
const MIN_CONTRASTE = 24;        // de 0 a 255: menos que esto en una zona es fondo liso, no barras

/** Los códigos de la imagen ({ data RGBA, width, height }, como un ImageData), del más leído al menos; [] si no hay. */
function leerCodigosDeBarras(img) {
  const votos = {};
  lineasDeImagen(img).forEach(linea => {
    codigosDeLinea(linea).forEach(codigo => { votos[codigo] = (votos[codigo] || 0) + 1; });
  });
  const todos = Object.keys(votos).sort((a, b) => votos[b] - votos[a]);
  const seguros = todos.filter(c => votos[c] >= MIN_LINEAS);
  return seguros.length ? seguros : todos.slice(0, 1);
}
/** El código más leído de la imagen, o ''. */
const leerCodigoDeBarras = img => leerCodigosDeBarras(img)[0] || '';

/** Los códigos distintos de una línea: tal cual y realzada (una foto algo desenfocada casi borra las barras finas). */
function codigosDeLinea(linea) {
  const codigos = new Set();
  [linea, realzar(linea)].forEach(l => {
    const tramos = tramosDe(oscuros(l));
    [tramos, tramos.slice().reverse()].forEach(t => leerTramos(t).forEach(c => codigos.add(c)));
  });
  return codigos;
}

/** La luz (0-255) de varias filas y columnas, repartidas por la imagen. */
function lineasDeImagen({ data, width: w, height: h }) {
  const luz = i => (data[i * 4] * 299 + data[i * 4 + 1] * 587 + data[i * 4 + 2] * 114) / 1000;
  const lineas = [];
  for (let k = 1; k <= LINEAS_POR_EJE; k++) {
    const y = Math.floor(h * k / (LINEAS_POR_EJE + 1)), x = Math.floor(w * k / (LINEAS_POR_EJE + 1));
    lineas.push(Array.from({ length: w }, (_, i) => luz(y * w + i)));
    lineas.push(Array.from({ length: h }, (_, j) => luz(j * w + x)));
  }
  return lineas;
}

/** Los códigos válidos de los tramos de una línea, leídos de izquierda a derecha (uno tras otro, sin pisarse). */
function leerTramos(tramos) {
  const codigos = [];
  for (let i = 1; i < tramos.length; i++) {
    if (!tramos[i].oscuro) continue;
    const ean13 = leerEan(tramos, i, 6), codigo = ean13 || leerEan(tramos, i, 4);
    if (!codigo) continue;
    codigos.push(codigo);
    i += ean13 ? 8 * 6 + 10 : 8 * 4 + 10;  // sigue después de este código
  }
  return codigos;
}

/**
 * Qué puntos son oscuros: más oscuros que el punto medio entre lo más claro y lo más oscuro de su zona (así una
 * sombra o un reflejo en un lado no se come las barras). Una zona sin contraste es fondo.
 */
function oscuros(luces) {
  const radio = Math.max(8, Math.round(luces.length / 24));
  const min = extremosDeZona(luces, radio, (a, b) => a <= b), max = extremosDeZona(luces, radio, (a, b) => a >= b);
  return luces.map((v, i) => max[i] - min[i] >= MIN_CONTRASTE && v < (min[i] + max[i]) / 2);
}
/**
 * El extremo (el mínimo o el máximo, según gana(a, b)) de cada zona de ±radio, en una sola pasada: una lista de
 * candidatos, de los que se descartan los que ya salieron de la zona o que uno nuevo supera.
 */
function extremosDeZona(luces, radio, gana) {
  const n = luces.length, candidatos = [], extremos = new Array(n);
  for (let j = 0; j < n + radio; j++) {
    if (j < n) {
      while (candidatos.length && gana(luces[j], luces[candidatos[candidatos.length - 1]])) candidatos.pop();
      candidatos.push(j);
    }
    const i = j - radio;                   // la zona de i ya tiene todo lo que llega hasta j
    if (i < 0) continue;
    while (candidatos[0] < i - radio) candidatos.shift();
    extremos[i] = luces[candidatos[0]];
  }
  return extremos;
}
/** La línea con los bordes realzados (lo que se aleja de su entorno, más), como el "enfocar" de una foto. */
function realzar(luces) {
  const n = luces.length, borde = i => luces[Math.max(0, Math.min(n - 1, i))];
  return luces.map((v, i) => v + 1.5 * (v - (borde(i - 2) + borde(i - 1) + v + borde(i + 1) + borde(i + 2)) / 5));
}
/** [{ oscuro, ancho }]: los tramos seguidos del mismo color. */
function tramosDe(puntos) {
  const tramos = [];
  puntos.forEach(o => {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && ultimo.oscuro === o) ultimo.ancho++;
    else tramos.push({ oscuro: o, ancho: 1 });
  });
  return tramos;
}

/**
 * Un EAN que empieza en el tramo i (la primera barra de la guarda): n dígitos por mitad (6 = EAN-13, 4 = EAN-8).
 * Guarda (3 tramos) · n dígitos (4 tramos c/u) · guarda del medio (5) · n dígitos · guarda (3).
 */
function leerEan(tramos, i, n) {
  const cuantos = 8 * n + 11;
  if (i + cuantos > tramos.length) return '';
  const anchos = tramos.slice(i, i + cuantos).map(t => t.ancho);
  const modulo = anchos.reduce((a, b) => a + b, 0) / (14 * n + 11);
  if (tramos[i - 1].ancho < 2.5 * modulo || !guardasBien(anchos, n, modulo)) return '';   // sin margen: no es
  const izquierda = digitosDe(anchos.slice(3, 3 + 4 * n), modulo, true);
  const derecha = digitosDe(anchos.slice(8 + 4 * n, 8 + 8 * n), modulo, false);
  if (!izquierda || !derecha) return '';
  const primero = n === 6 ? String(PARIDAD_EAN13.indexOf(izquierda.paridad)) : '';
  if (primero === '-1' || (n === 4 && /G/.test(izquierda.paridad))) return '';
  const codigo = primero + izquierda.digitos + derecha.digitos;
  return verificadorBien(codigo) ? codigo : '';
}
// Cada tramo de las guardas mide un módulo (con margen: la foto engorda o adelgaza las barras)
function guardasBien(anchos, n, modulo) {
  const medio = 3 + 4 * n;
  const guardas = anchos.slice(0, 3).concat(anchos.slice(medio, medio + 5), anchos.slice(-3));
  return guardas.every(a => a > 0.4 * modulo && a < 1.9 * modulo);
}
/** Los dígitos de una mitad: { digitos, paridad ('L'/'G' de cada uno) }, o null si alguno no se lee. */
function digitosDe(anchos, modulo, izquierda) {
  let digitos = '', paridad = '';
  for (let k = 0; k < anchos.length; k += 4) {
    const d = digito(anchos.slice(k, k + 4), modulo, izquierda);
    if (!d) return null;
    digitos += d.valor;
    paridad += d.tipo;
  }
  return { digitos: digitos, paridad: paridad };
}
/** El dígito de 4 tramos (7 módulos): { valor, tipo }, o null. A la derecha solo hay código R (anchos de L). */
function digito(cuatro, modulo, izquierda) {
  const total = cuatro.reduce((a, b) => a + b, 0);
  if (total < 5.5 * modulo || total > 8.5 * modulo) return null;
  const relativos = cuatro.map(a => a * 7 / total);
  const tablas = izquierda ? [['L', ANCHOS_L], ['G', ANCHOS_G]] : [['L', ANCHOS_L]];
  let mejor = null;
  tablas.forEach(([tipo, tabla]) => tabla.forEach((patron, valor) => {
    const distancia = patron.reduce((s, p, j) => s + Math.abs(p - relativos[j]), 0);
    if (!mejor || distancia < mejor.distancia) mejor = { valor: valor, tipo: tipo, distancia: distancia };
  }));
  return mejor.distancia <= MAX_DISTANCIA_DIGITO ? mejor : null;
}
/** El último dígito es el verificador: pesos 3 y 1, de derecha a izquierda. */
function verificadorBien(codigo) {
  const d = codigo.split('').map(Number), ultimo = d.pop();
  const suma = d.reverse().reduce((s, x, j) => s + x * (j % 2 === 0 ? 3 : 1), 0);
  return (10 - suma % 10) % 10 === ultimo;
}
