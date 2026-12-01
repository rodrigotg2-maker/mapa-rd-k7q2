/* Edición cifrada del panel (issue v4). Módulo aparte, sin dependencias: WebCrypto en el navegador y en Node (>= 18).
 *
 * Contrato (PLAN_V2 §3, ESQUEMA_DATOS_MAPA.md «Issue v4»):
 *   - La llave de entrada es la llave PBKDF2-SHA256 que el panel ya guarda (32 bytes, `mapaClaveV3.k` en base64); NUNCA la frase.
 *   - Subllave: HKDF-SHA256, sal vacía, info «mapa-rd:v4-edicion», 32 bytes. Es lo que deriva el VPS con panel_frase + panel_sal.
 *   - AES-256-GCM, IV aleatorio de 12 bytes por issue, AAD = «mapa-rd:v4-edicion|<ref>». `cifrado` = texto cifrado + etiqueta GCM (base64).
 *   - Texto plano (JSON UTF-8): {"v":4,"ref","form_hash","creado","mensaje":str|null,"respuestas":{campo_id:{"valor","guardar"}}}.
 *     SOLO viaja lo que cambió respecto de lo propuesto.
 *   - El issue: título «decision <ref> postular»; cuerpo «ref:», «decision: postular», «iv:», «cifrado:». La URL prellenada mide < 7000.
 * Lo prueban seguimiento/tests/test_edicion_v4.py (Node cifra -> Python descifra y al revés, con vectores fijos).
 */
(function (raiz, fabrica) {
  var api = fabrica(raiz.crypto || (typeof globalThis !== 'undefined' ? globalThis.crypto : undefined));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.EdicionV4 = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function (cripto) {
  'use strict';

  var INFO = 'mapa-rd:v4-edicion';
  var AAD = 'mapa-rd:v4-edicion|';
  var MAX_URL = 7000;
  var MAX_RESPUESTA = 1200;
  var MAX_MENSAJE = 2000;
  var REPO = 'rodrigotg2-maker/mapa-rd-k7q2';
  var enc = new TextEncoder();
  var dec = new TextDecoder();

  function aB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function deB64(texto) {
    var s = atob(texto), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  /** Llave PBKDF2 (32 bytes) desde la frase, la sal (base64) y las iteraciones del bloque publicado. Para las pruebas: el panel ya la guarda. */
  async function claveDesdeFrase(frase, salB64, iteraciones) {
    var base = await cripto.subtle.importKey('raw', enc.encode(String(frase).normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    var bits = await cripto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: deB64(salB64), iterations: iteraciones }, base, 256);
    return new Uint8Array(bits);
  }

  /** Subllave de ediciones (CryptoKey AES-GCM) desde la llave PBKDF2 en bytes crudos. */
  async function subllave(claveRaw) {
    var hkdf = await cripto.subtle.importKey('raw', claveRaw, 'HKDF', false, ['deriveKey']);
    return cripto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(INFO) },
      hkdf, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  /** {iv, cifrado} en base64 para el cuerpo del issue. `iv` opcional (12 bytes) solo para vectores fijos de prueba; sin él es aleatorio. */
  async function cifrar(claveRaw, ref, payload, iv) {
    iv = iv || cripto.getRandomValues(new Uint8Array(12));
    if (iv.length !== 12) throw new Error('el IV debe tener 12 bytes');
    var llave = await subllave(claveRaw);
    var datos = await cripto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: enc.encode(AAD + ref), tagLength: 128 },
      llave, enc.encode(JSON.stringify(payload)));
    return { iv: aB64(iv), cifrado: aB64(new Uint8Array(datos)) };
  }

  async function descifrar(claveRaw, ref, ivB64, cifradoB64) {
    var llave = await subllave(claveRaw);
    var plano = await cripto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(ivB64), additionalData: enc.encode(AAD + ref), tagLength: 128 },
      llave, deB64(cifradoB64));
    return JSON.parse(dec.decode(plano));
  }

  /** Payload v4 con SOLO lo que cambió.
   *  previsto: {form_hash, mensaje, campos:[{campo_id, respuesta}]}  (= `previstos[].preparacion` del bloque cifrado: su `mensaje` es EXACTAMENTE el que
   *  usaría el postulador, o null si quedaría sin mensaje; el borrador del panel se compara contra ese)   edicion: {mensaje, respuestas:{campo_id:{valor, guardar}}}
   *  Una respuesta viaja si su valor difiere de la propuesta o si pidió «Guardar para próximas»; el mensaje, si difiere del sugerido. */
  function construirPayload(ref, previsto, edicion, creado) {
    var propuesta = {};
    (previsto.campos || []).forEach(function (c) { propuesta[c.campo_id] = c.respuesta == null ? '' : String(c.respuesta); });
    var respuestas = {};
    Object.keys((edicion && edicion.respuestas) || {}).forEach(function (id) {
      var r = edicion.respuestas[id], valor = String(r.valor == null ? '' : r.valor);
      if (valor !== (propuesta[id] || '') || r.guardar === true) respuestas[id] = { valor: valor, guardar: r.guardar === true };
    });
    var mensaje = null;
    if (edicion && typeof edicion.mensaje === 'string' && edicion.mensaje !== (previsto.mensaje || '')) mensaje = edicion.mensaje;
    return { v: 4, ref: ref, form_hash: previsto.form_hash, creado: creado || new Date().toISOString().slice(0, 19), mensaje: mensaje, respuestas: respuestas };
  }

  /** URL del issue prellenado y su largo. `cabe` = largo < 7000: si no cabe, el panel muestra «Tu edición es muy larga». */
  function urlIssue(ref, iv, cifrado, repo) {
    var titulo = 'decision ' + ref + ' postular';
    var cuerpo = 'ref: ' + ref + '\ndecision: postular\niv: ' + iv + '\ncifrado: ' + cifrado + '\n';
    var url = 'https://github.com/' + (repo || REPO) + '/issues/new?title=' + encodeURIComponent(titulo) + '&body=' + encodeURIComponent(cuerpo);
    return { url: url, largo: url.length, cabe: url.length < MAX_URL };
  }

  /** Cifra y arma la URL en un paso. Devuelve {url, largo, cabe, payload}. */
  async function prepararIssue(claveRaw, ref, previsto, edicion, opciones) {
    opciones = opciones || {};
    var payload = construirPayload(ref, previsto, edicion, opciones.creado);
    var c = await cifrar(claveRaw, ref, payload, opciones.iv);
    var u = urlIssue(ref, c.iv, c.cifrado, opciones.repo);
    return { url: u.url, largo: u.largo, cabe: u.cabe, payload: payload, iv: c.iv, cifrado: c.cifrado };
  }

  // Misma regla D11 que el VPS (portales/base.py -> preguntas_nuevas.dato_personal). El VPS manda; esto solo avisa antes. \w de JS es ASCII.
  var RE_CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
  var RE_RUT = /(?<![\w.])\d{1,2}(?:\.?\d{3}){2}\s?-\s?[\dkK](?!\w|\.\d)|(?<![\w.])\d{7,8}[kK](?!\w)/;
  var RE_TELEFONO = /(?<!\w)\+\s?\d[\d\s().-]{6,}\d|(?<!\w)(?!\d{1,3}(?:\.\d{3})+(?!\d))(?!\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}(?!\d))\d(?:[\s.-]?\d){8,}(?!\w)/;
  function datoPersonal(texto) {
    texto = String(texto == null ? '' : texto);
    if (RE_CORREO.test(texto)) return 'correo';
    if (RE_RUT.test(texto)) return 'RUT';
    if (RE_TELEFONO.test(texto)) return 'teléfono';
    return null;
  }

  return { INFO: INFO, AAD: AAD, MAX_URL: MAX_URL, MAX_RESPUESTA: MAX_RESPUESTA, MAX_MENSAJE: MAX_MENSAJE, REPO: REPO,
           aB64: aB64, deB64: deB64, claveDesdeFrase: claveDesdeFrase, subllave: subllave, cifrar: cifrar, descifrar: descifrar,
           construirPayload: construirPayload, urlIssue: urlIssue, prepararIssue: prepararIssue, datoPersonal: datoPersonal };
});
