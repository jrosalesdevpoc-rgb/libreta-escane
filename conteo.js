/* Cuándo una lectura es un producto más. La cámara lee el mismo código muchas veces por segundo:
 * - cuenta al leerlo LECTURAS_SEGURAS veces seguidas (una lectura suelta puede ser un error);
 * - vuelve a contar solo después de estar PAUSA_MS sin verse: para sumar otro igual, se aleja y se acerca.
 */
const LECTURAS_SEGURAS = 2;
const PAUSA_MS = 1200;

/** Devuelve ver(codigos, ahora): los códigos de un cuadro del video → los que hay que sumar. */
function crearConteo() {
  const vistos = {};                       // codigo → { veces, ultima, contado }
  return function ver(codigos, ahora) {
    Object.keys(vistos).forEach(c => { if (ahora - vistos[c].ultima > PAUSA_MS) delete vistos[c]; });
    return codigos.filter(c => {
      const v = vistos[c] = vistos[c] || { veces: 0, ultima: ahora, contado: false };
      v.veces++;
      v.ultima = ahora;
      if (v.contado || v.veces < LECTURAS_SEGURAS) return false;
      return (v.contado = true);
    });
  };
}
