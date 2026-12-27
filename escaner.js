/* Escaneo continuo: lee el video, suma cada código y se lo manda a la app en el momento. "Listo" manda la lista
 * completa (la que vale, con lo corregido con − y +) y cierra la pestaña. Si la app no confirma, lo dice y la lista
 * queda a la vista. No guarda nada ni sabe de productos: solo códigos.
 */
const ESPERA_CUADRO_MS = 60;               // entre lecturas: deja respirar al teléfono
const ESPERA_FIN_MS = 2000;                // cuánto se espera a que la app confirme la lista
const SENAL_MS = 700;                      // cuánto se ve el verde de cada lectura
const FORMATOS = ['ean_13', 'ean_8', 'upc_a'];

const es = {
  codigos: [],                             // en orden, repetidos si hay varios iguales
  leidos: 0,                               // cuántos se han sumado, también los quitados (el n de cada "codigo")
  detector: null,                          // BarcodeDetector, o null: el lector propio (codigo-barras.js)
  audio: null,
  apagar: null,                            // el temporizador que apaga el verde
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
  $('estado').textContent = 'Pasa los códigos por el recuadro, uno tras otro';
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
  const h = es.detector ? alto : Math.round(alto / 3);   // el lector propio: solo la franja del recuadro (#guia)
  lienzo.width = w;
  lienzo.height = h;
  ctx.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, w, h);
  if (!es.detector) return leerCodigosDeBarras(ctx.getImageData(0, 0, w, h));
  return [...new Set((await es.detector.detect(lienzo)).map(x => x.rawValue))];
}

/* ----- Lista ----- */
function sumar(codigo) {
  es.codigos.push(codigo);
  avisarSumado(codigo);
  senal(codigo);
  pintar();
}
// La app lo recibe igual que una lectura: si cierran sin tocar Listo, también cuenta
function avisarSumado(codigo) {
  es.leidos++;
  enviar({ tipo: 'codigo', n: es.leidos, codigo: codigo });
}
// + y − no cambian la última posición del código: así la fila no se mueve bajo el dedo al tocar varias veces
function agregarOtro(codigo) {
  es.codigos.splice(es.codigos.lastIndexOf(codigo), 0, codigo);
  avisarSumado(codigo);
  pintar();
}
function quitar(codigo) {
  es.codigos.splice(es.codigos.indexOf(codigo), 1);
  pintar();
}
function pintar() {
  const cuantos = new Map();
  es.codigos.forEach(c => {
    const n = (cuantos.get(c) || 0) + 1;
    cuantos.delete(c);                     // el leído recién pasa al final: se ve primero en la lista
    cuantos.set(c, n);
  });
  $('lista').replaceChildren(...[...cuantos].reverse().map(filaDe));
  $('listo').textContent = `Listo (${es.codigos.length})`;
}
function filaDe([codigo, n]) {
  const parte = (etiqueta, clase, texto) =>
    Object.assign(document.createElement(etiqueta), { className: clase, textContent: texto });
  const boton = (clase, texto, ayuda, accion) => {
    const b = parte('button', clase, texto);
    b.setAttribute('aria-label', `${ayuda} ${codigo}`);
    b.addEventListener('click', () => accion(codigo));
    return b;
  };
  const li = document.createElement('li');
  li.append(parte('span', 'codigo', codigo), boton('menos', '−', 'Quitar uno de', quitar),
    parte('b', 'cantidad', n), boton('mas', '+', 'Agregar otro de', agregarOtro));
  return li;
}
/**
 * Pitido, vibración, recuadro verde y el código leído sobre la cámara. El iPhone no vibra, y el pitido puede pedir un
 * toque antes en la pantalla.
 */
function senal(codigo) {
  $('ultimo').textContent = '✓ ' + codigo;
  $('ultimo').hidden = false;
  $('marco').classList.add('leido');
  clearTimeout(es.apagar);
  es.apagar = setTimeout(() => {
    $('marco').classList.remove('leido');
    $('ultimo').hidden = true;
  }, SENAL_MS);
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
  const enviado = enviar({ tipo: 'fin', codigos: es.codigos });
  setTimeout(avisarSinRespuesta, enviado ? ESPERA_FIN_MS : 0);   // si confirma, la pestaña ya se cerró
}
function avisarSinRespuesta() {
  $('aviso').textContent = 'LibretaApp no recibió los códigos. Vuelve a su pestaña y abre el escáner otra vez, '
    + 'o agrega los productos a mano con esta lista.';
  $('aviso').hidden = false;
}
vinculo.alRecibir = de => { if (de === 'fin') window.close(); };

document.addEventListener('pointerdown', () => {
  es.audio = es.audio || new (window.AudioContext || window.webkitAudioContext)();
  es.audio.resume();
});
$('empezar').addEventListener('click', encender);
$('listo').addEventListener('click', terminar);
enviar({ tipo: 'listo' });
pintar();
encender();
