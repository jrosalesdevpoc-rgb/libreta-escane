/* Escaneo continuo: lee el video, suma cada código y se lo manda a la app en el momento. "Listo" manda la lista
 * completa (la que vale, con lo corregido con −) y cierra la pestaña. Si la app no confirma, queda el plan B:
 * volver a ella con los códigos en la URL.
 */
const ESPERA_CUADRO_MS = 60;               // entre lecturas: deja respirar al teléfono
const ESPERA_FIN_MS = 2000;                // cuánto se espera a que la app confirme la lista
const FORMATOS = ['ean_13', 'ean_8', 'upc_a'];

const es = {
  codigos: [],                             // en orden, repetidos si hay varios iguales
  enviados: 0,                             // códigos mandados al leerlos
  confirmados: 0,                          // de esos, los que la app confirmó
  conectada: false,                        // la app respondió al "listo"
  detector: null,                          // BarcodeDetector, o null: el lector propio (codigo-barras.js)
  audio: null,
};
const $ = id => document.getElementById(id);
const lienzo = document.createElement('canvas');
const ctx = lienzo.getContext('2d', { willReadFrequently: true });
const contar = crearConteo();

/* ----- Cámara ----- */
async function encender() {
  $('empezar').hidden = true;
  try {
    $('video').srcObject = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    await $('video').play();
  } catch (e) {
    $('estado').textContent = `No se pudo abrir la cámara (${e.name}). Revisa el permiso del navegador.`;
    $('empezar').hidden = false;
    return;
  }
  es.detector = await crearDetector();
  $('estado').textContent = `Pasa los productos frente a la cámara · lector ${es.detector ? 'del navegador' : 'propio'}`;
  leerSiempre();
}
async function crearDetector() {
  if (typeof BarcodeDetector === 'undefined') return null;
  const soportados = await BarcodeDetector.getSupportedFormats().catch(() => []);
  const formats = FORMATOS.filter(f => soportados.includes(f));
  return formats.includes('ean_13') ? new BarcodeDetector({ formats }) : null;
}
async function leerSiempre() {
  while ($('video').srcObject && $('video').srcObject.active) {
    if ($('video').videoWidth && !document.hidden) {
      const codigos = await leerCuadro().catch(() => []);
      contar(codigos, performance.now()).forEach(sumar);
    }
    await new Promise(r => setTimeout(r, ESPERA_CUADRO_MS));
  }
  $('estado').textContent = 'La cámara se apagó';
  $('empezar').hidden = false;
}
/** Los códigos distintos del cuadro. Solo mira lo que se ve en el marco (object-fit: cover recorta el resto). */
async function leerCuadro() {
  const v = $('video'), escala = Math.min(v.videoWidth / v.clientWidth, v.videoHeight / v.clientHeight);
  const w = Math.round(v.clientWidth * escala), alto = Math.round(v.clientHeight * escala);
  const h = es.detector ? alto : Math.round(alto / 3);   // el lector propio: solo la franja de la línea roja
  lienzo.width = w;
  lienzo.height = h;
  ctx.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, w, h);
  if (!es.detector) return leerCodigosDeBarras(ctx.getImageData(0, 0, w, h));
  return [...new Set((await es.detector.detect(lienzo)).map(x => x.rawValue))];
}

/* ----- Lista ----- */
function sumar(codigo) {
  es.codigos.push(codigo);
  if (enviar({ tipo: 'codigo', n: es.enviados + 1, codigo: codigo, hora: Date.now() })) es.enviados++;
  senal();
  pintar();
}
function quitar(codigo) {
  es.codigos.splice(es.codigos.lastIndexOf(codigo), 1);
  pintar();
}
function pintar() {
  const cuantos = new Map();
  es.codigos.forEach(c => cuantos.set(c, (cuantos.get(c) || 0) + 1));
  $('lista').replaceChildren(...[...cuantos].reverse().map(([codigo, n]) => {
    const li = document.createElement('li'), menos = document.createElement('button');
    menos.textContent = '−';
    menos.addEventListener('click', () => quitar(codigo));
    li.append(`${codigo} × ${n}`, menos);
    return li;
  }));
  $('listo').textContent = `Listo (${es.codigos.length})`;
  $('vinculo').textContent = es.conectada
    ? `Vínculo con la app: sí · confirmados ${es.confirmados} de ${es.enviados}`
    : `Vínculo con la app: sin respuesta${window.opener ? '' : ' (la pestaña no tiene opener)'}`;
}
/** Pitido, vibración y borde verde. El iPhone no vibra, y el pitido puede pedir un toque antes en la pantalla. */
function senal() {
  $('marco').classList.add('leido');
  setTimeout(() => $('marco').classList.remove('leido'), 250);
  if (navigator.vibrate) navigator.vibrate(60);
  if (!es.audio || es.audio.state !== 'running') return;
  const tono = es.audio.createOscillator();
  tono.frequency.value = 1200;
  tono.connect(es.audio.destination);
  tono.start();
  tono.stop(es.audio.currentTime + 0.08);
}

/* ----- Terminar ----- */
function terminar() {
  enviar({ tipo: 'fin', codigos: es.codigos });
  setTimeout(() => { $('respaldo').hidden = false; }, ESPERA_FIN_MS);   // si confirma, la pestaña ya se cerró
}
function volverPorUrl() {
  if (!vinculo.volver) { $('estado').textContent = 'Falta la URL de la app'; return; }
  location.href = `${vinculo.volver}?codigos=${es.codigos.join('-')}&salida=${Date.now()}`;
}
vinculo.alRecibir = (de, n) => {
  if (de === 'listo') es.conectada = true;
  if (de === 'codigo') es.confirmados = Math.max(es.confirmados, n);
  pintar();
  if (de === 'fin') window.close();
};

document.addEventListener('pointerdown', () => {
  es.audio = es.audio || new (window.AudioContext || window.webkitAudioContext)();
  es.audio.resume();
});
$('empezar').addEventListener('click', encender);
$('listo').addEventListener('click', terminar);
$('volver').addEventListener('click', volverPorUrl);
enviar({ tipo: 'listo' });
pintar();
encender();
