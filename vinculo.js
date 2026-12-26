/* La conversación con la app que abrió esta página (window.opener), con postMessage. La otra parte: ui/js/camara.js.
 * La app pasa en el # de la URL (que no viaja al hosting) la clave, de un solo uso, y el origen del marco de Google
 * donde corre. Todo mensaje lleva la clave y va solo a ese origen.
 *   página → app: listo · codigo { n, codigo } · fin { codigos }     app → página: recibido { de, n }
 */
const ORIGEN_GOOGLE = /^https:\/\/[a-z0-9-]+\.googleusercontent\.com$/;

const datosUrl = new URLSearchParams(location.hash.slice(1));
const vinculo = {
  clave: datosUrl.get('clave') || '',
  origen: ORIGEN_GOOGLE.test(datosUrl.get('origen')) ? datosUrl.get('origen') : '',
  alRecibir: () => {},                     // (de): la app confirmó un mensaje
};

/** Manda un mensaje a la app; false si no hay a quién mandarlo. */
function enviar(mensaje) {
  if (!window.opener || !vinculo.origen || !vinculo.clave) return false;
  window.opener.postMessage({ ...mensaje, clave: vinculo.clave }, vinculo.origen);
  return true;
}
window.addEventListener('message', ev => {
  const m = ev.data;
  if (ev.origin !== vinculo.origen || !m || m.clave !== vinculo.clave || m.tipo !== 'recibido') return;
  vinculo.alRecibir(m.de);
});
