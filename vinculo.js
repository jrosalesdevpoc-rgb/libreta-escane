/* La conversación con la app que abrió esta página (window.opener), con postMessage.
 * La app pasa en el # de la URL (que no viaja al hosting): clave, de un solo uso; origen, el del marco de Google
 * donde corre; y volver, su URL /exec para el plan B. Todo mensaje lleva la clave y va solo a ese origen.
 *   página → app: listo · codigo { n, codigo, hora } · fin { codigos }     app → página: recibido { de, n }
 */
const ORIGEN_GOOGLE = /^https:\/\/[a-z0-9-]+\.googleusercontent\.com$/;
const URL_APP = /^https:\/\/script\.google\.com\/[\w\/.-]+\/exec$/;

const datosUrl = new URLSearchParams(location.hash.slice(1));
const vinculo = {
  clave: datosUrl.get('clave') || '',
  origen: ORIGEN_GOOGLE.test(datosUrl.get('origen')) ? datosUrl.get('origen') : '',
  volver: URL_APP.test(datosUrl.get('volver')) ? datosUrl.get('volver') : '',
  alRecibir: () => {},                     // (de, n): la app confirmó un mensaje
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
  vinculo.alRecibir(m.de, m.n);
});
