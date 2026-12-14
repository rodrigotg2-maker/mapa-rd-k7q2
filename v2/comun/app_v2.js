/* Capa de datos de la app v2 «Revisar y postular» (PLAN_V2 §1 y §3, ESQUEMA_DATOS_MAPA.md esquema 4).
 * Sin dependencias de DOM salvo localStorage (con try/catch) y WebCrypto. Lo usan los dos prototipos (movil y web) y se prueba también en Node.
 *   - Descifrado del bloque `cifrado` (igual que el panel v1: PBKDF2-SHA256 + AES-256-GCM, AAD «mapa-rd:v3»; misma clave guardada `mapaClaveV3`).
 *   - Borrador local cifrado con la misma llave (subllave HKDF «mapa-rd:v2-borrador», AAD igual): nada de lo escrito queda en claro en localStorage.
 *   - Issues v3 (aprobar/descartar/cancelar/reintentar/postule): solo `ref` y la decisión (+ motivo de lista fija). Nunca texto libre (D7).
 *   - construir(): convierte los datos descifrados en los ítems que pintan las pantallas (mismos campos que usaba el prototipo).
 * El issue v4 (Postular) lo arma `edicion_v4.js` (EdicionV4), que va cargado antes que este archivo.
 * Lote D (auditoría 30/11): «Ya postulé», «Descartar», «Postular» y «Reportar problema» se registran con UN toque: crean el issue con `fetch` a la API de GitHub
 * usando un token fine-grained (solo Issues: write sobre el repo del panel) que Rodrigo pega una vez; vive cifrado en localStorage con una subllave de SU llave del
 * panel (nunca en claro, nunca en los datos, nunca en un issue ni en un log). Sin token, o si la API falla, cae al issue prellenado de siempre con un aviso.
 * «Guardar CV»: el PDF de la oferta se baja de `cv/<ref>.bin` (cifrado con otra subllave), se abre aquí y se entrega con navigator.share en iPhone o como descarga.
 */
(function (raiz, fabrica) {
  var api = fabrica(raiz);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.AppV2 = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function (raiz) {
  'use strict';

  var cripto = raiz.crypto || (typeof globalThis !== 'undefined' ? globalThis.crypto : undefined);
  var REPO_ISSUES = 'https://github.com/rodrigotg2-maker/mapa-rd-k7q2/issues/new';
  var MOTIVOS = ['inglés', 'área', 'sueldo', 'modalidad', 'otro'];
  var CLAVE_LS = 'mapaClaveV3';
  var INFO_BORRADOR = 'mapa-rd:v2-borrador';
  var INFO_TOKEN = 'mapa-rd:v2-token';          // subllave HKDF del token de GitHub guardado en este navegador
  var INFO_CV = 'mapa-rd:v5-cv';                // subllave HKDF de los CV en PDF (cifrar_datos.cifrar_cv en el VPS)
  var LS_TOKEN = 'postV2:token';
  var REPO = 'rodrigotg2-maker/mapa-rd-k7q2';
  var API_REPO = 'https://api.github.com/repos/' + REPO;
  var API_ISSUES = API_REPO + '/issues';
  var MAX_REPORTE = 280;                        // largo del texto libre de «Otro»
  var CATEGORIAS = [['enlace', 'Enlace caído o aviso cerrado'], ['preguntas', 'Las preguntas del formulario no coinciden'], ['respuesta', 'Respuesta incorrecta'],
    ['ya_postule', 'Ya postulé antes'], ['otro', 'Otro']];                   // misma lista cerrada que reportes.CATEGORIAS (VPS)
  var MIN_FRASE = 16;
  var ESPERA_MIN = 15;                       // «Enviando tu decisión…» dura 15 minutos (PLAN_V2 §1.5)
  var enc = new TextEncoder(), dec = new TextDecoder();

  /* ===== utilidades ===== */
  function b64d(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function b64e(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function txt(v) { return v == null ? '' : String(v); }
  function num(v) { return (typeof v === 'number' && isFinite(v)) ? v : null; }
  function refOk(r) { return /^[0-9a-f]{12}$/.test(txt(r)); }
  function urlOk(u) { return /^https?:\/\//i.test(u || '') ? String(u) : ''; }
  function arr(a) { return Array.isArray(a) ? a : []; }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

  /* ===== descifrado (esquema 3; el bloque es el mismo en el 4) ===== */
  function cifradoOk(c) { return !!c && c.algoritmo === 'AES-256-GCM' && c.kdf === 'PBKDF2-SHA256' && Number(c.iteraciones) >= 310000 && !!c.sal && !!c.iv && !!c.datos; }
  async function claveDeFrase(frase, c) {
    var base = await cripto.subtle.importKey('raw', enc.encode(String(frase).normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    var bits = await cripto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64d(c.sal), iterations: Number(c.iteraciones) }, base, 256);
    return new Uint8Array(bits);
  }
  async function abrir(raw, c) {
    var k = await cripto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']);
    var pt = await cripto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(c.iv), additionalData: enc.encode('mapa-rd:v3') }, k, b64d(c.datos));
    return JSON.parse(dec.decode(pt));
  }
  function largoFrase(f) { return Array.from(txt(f).normalize('NFC')).length; }
  /** Llave guardada en este navegador (la misma del panel v1) si calza con la sal y las iteraciones del bloque; si no, null. */
  function claveGuardada(c) {
    var g = null; try { g = JSON.parse(lsGet(CLAVE_LS) || 'null'); } catch (e) {}
    if (!g || !c || g.sal !== c.sal || Number(g.it) !== Number(c.iteraciones) || !g.k) return null;
    try { return b64d(g.k); } catch (e) { return null; }
  }
  function guardarClave(raw, c) { lsSet(CLAVE_LS, JSON.stringify({ sal: c.sal, it: Number(c.iteraciones), k: b64e(raw) })); }
  function olvidarClave() { lsDel(CLAVE_LS); }

  /* ===== borrador local cifrado ===== */
  async function subllave(raw, info) {
    var h = await cripto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
    return cripto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) }, h, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  /** Texto JSON cifrado ({v, iv, c}) con la subllave `info` de la llave del panel; el AAD es la misma etiqueta. */
  async function cifrarTexto(raw, info, obj) {
    var iv = cripto.getRandomValues(new Uint8Array(12)), k = await subllave(raw, info);
    var c = await cripto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: enc.encode(info), tagLength: 128 }, k, enc.encode(JSON.stringify(obj)));
    return JSON.stringify({ v: 1, iv: b64e(iv), c: b64e(new Uint8Array(c)) });
  }
  /** El objeto guardado o null (sin texto, ilegible o cifrado con otra llave). */
  async function descifrarTexto(raw, info, texto) {
    if (!texto) return null;
    try {
      var o = JSON.parse(texto), k = await subllave(raw, info);
      var p = await cripto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(o.iv), additionalData: enc.encode(info), tagLength: 128 }, k, b64d(o.c));
      return JSON.parse(dec.decode(p));
    } catch (e) { return null; }
  }
  function cifrarBorrador(raw, obj) { return cifrarTexto(raw, INFO_BORRADOR, obj); }
  function descifrarBorrador(raw, texto) { return descifrarTexto(raw, INFO_BORRADOR, texto); }

  /* ===== token de GitHub (fine-grained, solo Issues: write sobre el repo del panel) ===== */
  function tokenOk(t) { return /^github_pat_[A-Za-z0-9_]{20,255}$/.test(txt(t)); }
  async function guardarToken(raw, token) { lsSet(LS_TOKEN, await cifrarTexto(raw, INFO_TOKEN, { v: 1, t: token })); }
  /** El token guardado en este navegador (cifrado con SU llave) o '' si no hay, no abre o no tiene la forma de un token. */
  async function leerToken(raw) { var o = await descifrarTexto(raw, INFO_TOKEN, lsGet(LS_TOKEN)); return o && tokenOk(o.t) ? o.t : ''; }
  function borrarToken() { lsDel(LS_TOKEN); }
  /** Una llamada a la API de GitHub. Resuelve {ok, numero?} o {ok:false, motivo: 'token' | 'red' | 'api', status?}. El token solo va en el encabezado Authorization:
   *  no se imprime, no se guarda en el resultado y no se manda a ningún otro lado. */
  async function llamarApi(token, metodo, url, cuerpo) {
    var f = (typeof raiz.fetch === 'function') ? raiz.fetch.bind(raiz) : (typeof fetch === 'function' ? fetch : null);
    if (!f) return { ok: false, motivo: 'red' };
    var r;
    try {
      r = await f(url, { method: metodo, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    } catch (e) { return { ok: false, motivo: 'red' }; }
    if (r.status === 200 || r.status === 201) { var j = null; try { j = await r.json(); } catch (e) {} return { ok: true, numero: j && typeof j.number === 'number' ? j.number : null }; }
    return { ok: false, motivo: (r.status === 401 || r.status === 403 || r.status === 404) ? 'token' : 'api', status: r.status };
  }
  /** {title, body} de una URL de issue prellenado (la misma que se abriría en GitHub): así la API recibe EXACTAMENTE lo que lee leer_decisiones_github.py. */
  function issueDeUrl(url) {
    try {
      var u = new URL(url), t = u.searchParams.get('title'), b = u.searchParams.get('body');
      return t && b && /\/issues\/new$/.test(u.pathname) ? { title: t, body: b } : null;
    } catch (e) { return null; }
  }
  function crearIssue(token, url) {
    var i = issueDeUrl(url);
    return i ? llamarApi(token, 'POST', API_ISSUES, { title: i.title, body: i.body }) : Promise.resolve({ ok: false, motivo: 'api' });
  }

  /* ===== issues v3 (como el panel v1): solo ref y decisión ===== */
  function urlV3(ref, accion, motivo) {
    if (!refOk(ref)) return '';
    if (['aprobar', 'descartar', 'cancelar', 'reintentar', 'postule', 'deshacer'].indexOf(accion) < 0) return '';
    var cuerpo = 'ref: ' + ref + '\ndecision: ' + accion;
    if (accion === 'descartar') {
      if (MOTIVOS.indexOf(motivo) < 0) return '';
      cuerpo += '\nmotivo: ' + motivo;
    }
    return REPO_ISSUES + '?title=' + encodeURIComponent('decision ' + ref + ' ' + accion) + '&body=' + encodeURIComponent(cuerpo) + '&labels=decision';
  }

  /* ===== reportes (issue v5): categoría en claro (lista cerrada); el texto libre de «Otro», cifrado con la subllave de ediciones ===== */
  function categoriaOk(c) { return CATEGORIAS.some(function (x) { return x[0] === c; }); }
  /** {titulo, cuerpo, url}: «decision <ref> reportar» + `ref`, `decision`, `categoria` (+ `iv` y `cifrado` solo con «Otro»). Es el formato que lee leer_decisiones_github.parsear. */
  function issueReporte(ref, categoria, iv, cifrado) {
    if (!refOk(ref) || !categoriaOk(categoria)) return null;
    var titulo = 'decision ' + ref + ' reportar', cuerpo = 'ref: ' + ref + '\ndecision: reportar\ncategoria: ' + categoria + '\n';
    if (categoria === 'otro' && iv && cifrado) cuerpo += 'iv: ' + iv + '\ncifrado: ' + cifrado + '\n';
    return { titulo: titulo, cuerpo: cuerpo, url: REPO_ISSUES + '?title=' + encodeURIComponent(titulo) + '&body=' + encodeURIComponent(cuerpo) + '&labels=decision' };
  }
  /** Arma el reporte. Con «Otro» y texto, lo cifra con EdicionV4 (misma subllave y AAD que los issues v4; el VPS lo abre con descifrar_edicion). */
  async function reporteDe(raw, ref, categoria, texto) {
    if (categoria !== 'otro') return issueReporte(ref, categoria);
    texto = txt(texto).replace(/\s+/g, ' ').trim().slice(0, MAX_REPORTE);
    if (!texto) return issueReporte(ref, categoria);
    var c = await raiz.EdicionV4.cifrar(raw, ref, { v: 5, tipo: 'reporte', ref: ref, categoria: 'otro', texto: texto, creado: new Date().toISOString().slice(0, 19) });
    return issueReporte(ref, categoria, c.iv, c.cifrado);
  }

  /* ===== CV en PDF cifrado (cv/<ref>.bin = iv de 12 bytes + texto cifrado + etiqueta GCM) ===== */
  async function abrirCV(raw, ref, bytes) {
    if (!bytes || bytes.length < 28) throw new Error('cv corto');
    var k = await subllave(raw, INFO_CV);
    return new Uint8Array(await cripto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: enc.encode(INFO_CV + '|' + ref), tagLength: 128 }, k, bytes.slice(12)));
  }
  function nombreCvOk(n) { return /^[\w .()\-]{1,120}\.pdf$/i.test(txt(n)) ? txt(n) : ''; }
  function esIOS(ua, toques) { ua = txt(ua); return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && Number(toques) > 1); }
  /** Entrega un archivo: en iPhone/iPad con la hoja de compartir (en la app instalada `<a download>` no funciona); en el computador, descarga normal.
   *  Resuelve 'compartido' | 'cancelado' | 'descargado'. Lanza NotAllowedError si el navegador exige un toque nuevo (pasó mucho desde el último). */
  async function entregarArchivo(archivo) {
    var nav = raiz.navigator || {};
    if (esIOS(nav.userAgent, nav.maxTouchPoints) && typeof nav.share === 'function' && (typeof nav.canShare !== 'function' || nav.canShare({ files: [archivo] }))) {
      try { await nav.share({ files: [archivo], title: archivo.name }); return 'compartido'; }
      catch (e) {
        if (e && e.name === 'AbortError') return 'cancelado';
        if (e && e.name === 'NotAllowedError') throw e;
        /* otro fallo: se intenta la descarga normal */
      }
    }
    var doc = raiz.document, a = doc.createElement('a'), u = raiz.URL.createObjectURL(archivo);
    a.href = u; a.download = archivo.name; a.style.display = 'none';
    doc.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { try { raiz.URL.revokeObjectURL(u); } catch (e) {} }, 10000);
    return 'descargado';
  }

  /* ===== Atajo de iOS, marcadores de Chrome y Toque posterior (preguntas reales por aviso) ===== */
  var ARCHIVOS_ATAJO = [
    { k: 'estudiar', f: 'estudiar.js', t: 'Script «preparar oferta» (Atajos)', d: 'Estudia el aviso y arma tu CV ajustado. No rellena nada.' },
    { k: 'leer', f: 'leer.js', t: 'Script «leer» (Atajos)', d: 'Lee las preguntas visibles del aviso.' },
    { k: 'rellenar', f: 'rellenar.js', t: 'Script «rellenar» (Atajos)', d: 'Rellena con las respuestas que le pasa el Atajo.' },
    { k: 'mleer', f: 'marcador_leer.txt', t: 'Marcador «Leer preguntas» (Chrome)', d: 'Abre esta app con las preguntas del aviso.' },
    { k: 'mrell', f: 'marcador_rellenar.txt', t: 'Marcador «Rellenar» (Chrome)', d: 'Rellena con lo último que copiaste desde aquí.' }];
  var ID_OFERTA = /^[A-Za-z0-9_.:-]{1,60}$/;
  var FUENTES_PR = { contacto: 'Tu dato de contacto', renta: 'Calculada para este cargo', banco: 'Tus respuestas guardadas', regla: 'Regla fija', agente: 'Redactada por el agente' };
  var NOM_MARCA = { republicado: 'Republicado', sin_empresa: 'Sin empresa' };      // marcas anti aviso fantasma: solo se muestran, nunca ocultan un aviso
  function marcasDe(v) { return arr(v).map(function (m) { return txt(m); }).filter(function (m, i, a) { return NOM_MARCA[m] && a.indexOf(m) === i; }).map(function (m) { return NOM_MARCA[m]; }); }
  function escalonOk(e) { return e === 'propuesta' ? 'propuesta' : (e === 0 || e === 1 || e === 2 || e === 3) ? e : 0; }
  /** Las preguntas reales de un aviso (lo que dejó el servidor) con su respuesta lista: {generado, items:[{id, etiqueta, respuesta, ok, fuente, motivo}]} o null. */
  function preguntasRealesDe(p) {
    if (!p || typeof p !== 'object') return null;
    var rs = {};
    arr(p.respuestas).forEach(function (r) { if (r && typeof r === 'object' && r.id != null) rs[txt(r.id)] = r; });
    var items = arr(p.preguntas).filter(function (q) { return q && typeof q === 'object' && txt(q.etiqueta).trim(); }).slice(0, 40).map(function (q, i) {
      var r = rs[txt(q.id)] || {};
      return { id: txt(q.id) || ('p' + (i + 1)), etiqueta: txt(q.etiqueta).trim(), respuesta: r.ok === true ? txt(r.respuesta) : '', ok: r.ok === true, fuente: txt(r.fuente), motivo: txt(r.motivo) };
    });
    return items.length ? { generado: txt(p.generado), items: items } : null;
  }
  /** {url, token} del servidor de preguntas, tal como lo publica el VPS dentro del bloque cifrado. Sin https, sin url. */
  function atajoDe(a) {
    if (!a || typeof a !== 'object') return null;
    var url = txt(a.url_api).trim().replace(/\/+$/, ''), token = txt(a.token).trim();
    if (!/^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/.test(url)) return null;
    return { url: url, token: token && token.length <= 500 && !/\s/.test(token) ? token : '' };
  }
  /** Lo que trae el marcador «Leer» en `#preguntas=<base64url del JSON>`: {url, titulo, preguntas} saneado, o null. */
  function marcadorDeHash(hash) {
    var m = /^#preguntas=([A-Za-z0-9_-]{1,200000})$/.exec(txt(hash));
    if (!m) return null;
    try {
      var b = m[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      var j = JSON.parse(dec.decode(b64d(b)));
      var ps = arr(j && j.preguntas).filter(function (q) { return q && typeof q === 'object' && txt(q.etiqueta).trim(); }).slice(0, 40).map(function (q, i) {
        return { id: /^[A-Za-z0-9_.:-]{1,40}$/.test(txt(q.id)) ? txt(q.id) : 'p' + (i + 1), etiqueta: txt(q.etiqueta).trim().slice(0, 600), tipo: txt(q.tipo).slice(0, 12),
          opciones: arr(q.opciones).map(function (o) { return txt(o).slice(0, 200); }).slice(0, 60), max: typeof q.max === 'number' && q.max > 0 && q.max < 100000 ? Math.floor(q.max) : null, requerido: q.requerido !== false };
      });
      if (!ps.length) return null;
      return { url: urlOk(j.url).slice(0, 600), titulo: txt(j.titulo).slice(0, 160), preguntas: ps };
    } catch (e) { return null; }
  }
  /** Filas «Pregunta i de N» con su respuesta y su botón Copiar. `self` pone la copia y el estado «Copiado». */
  function filasRespuestas(self, prefijo, lista) {
    var n = lista.length, S = self.state;
    return lista.map(function (p, i) {
      var key = prefijo + ':' + i, listo = p.ok && !!p.respuesta, contacto = p.ok && !p.respuesta && p.fuente === 'contacto', copiado = !!S.copied[key];
      return { num: 'Pregunta ' + (i + 1) + ' de ' + n, q: p.etiqueta, ans: listo ? p.respuesta : contacto ? 'Tu dato de contacto: no se guarda aquí; lo copia el Toque posterior.' : 'Sin respuesta lista: ' + (p.motivo || 'la escribes tú.'),
        ansFg: listo ? '#1B2430' : '#8A4B0B', canCopy: listo, copy: function () { self.copy(key, p.respuesta); }, copyTxt: copiado ? 'Copiado' : 'Copiar', copyIcon: copiado ? 'check' : 'content_copy',
        src: listo ? (FUENTES_PR[p.fuente] || '') : '', hasSrc: listo && !!FUENTES_PR[p.fuente] };
    });
  }
  /** La tarjeta «Cómo responder este aviso»: 1 o 2 líneas según el escalón del portal (o null si el portal no tiene preguntas). */
  function comoResponder(escalon, hayPreguntas) {
    var CAP = 'Saca una captura y usa «Responder captura».';
    if (escalon === 'propuesta') return null;
    /* 01/12/2026: el Atajo también adjunta el CV de la oferta (F-015) y vale en Indeed web y en la página de la empresa. */
    if (escalon === 3) return [ 'Abre el aviso en Safari y usa el Atajo «Rellenar postulación»: llena las preguntas y adjunta tu CV.', 'Si algo no se llena, ' + CAP.charAt(0).toLowerCase() + CAP.slice(1) ];
    if (escalon === 2) return [ 'Abre el aviso en Chrome y toca el marcador «Leer preguntas»: vuelves aquí con las respuestas.', 'Después, en el aviso, toca el marcador «Rellenar».' ];
    if (hayPreguntas) return [ 'Usa el Toque posterior: cada doble toque copia la siguiente respuesta.', 'Toca «Preparar Toque posterior» antes de empezar.' ];
    return [CAP, ''];
  }

  /* ===== portales ===== */
  var NOMBRES = { getonboard: 'Get on Board', laborum: 'Laborum', linkedin: 'LinkedIn', linkedinpublico: 'LinkedIn', indeed: 'Indeed', indeedconector: 'Indeed',
    trabajando: 'Trabajando', computrabajo: 'Computrabajo', workana: 'Workana', chiletrabajos: 'Chiletrabajos', bne: 'BNE', empleospublicos: 'Empleos Públicos' };
  var SIN_POSTULADOR = { empleospublicos: 1, bne: 1 };
  function clavePortal(p) { return txt(p).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, ''); }
  function nombrePortal(p) { var k = clavePortal(p); return NOMBRES[k] || (txt(p) ? txt(p).charAt(0).toUpperCase() + txt(p).slice(1) : ''); }

  /* ===== filtros de la Bandeja y Chrome en iOS (pedido de Rodrigo 30/11) ===== */
  var MODALIDADES = ['remoto', 'hibrido', 'presencial', 'sin_dato'];
  var NOM_MODALIDAD = { remoto: 'Remoto', hibrido: 'Híbrido', presencial: 'Presencial', sin_dato: 'Sin dato' };
  var REGIONES = ['RM', 'otra', 'remoto'];                               // valores que trae el dato (`region`)
  var FILTRO_REGIONES = ['RM', 'otra', 'remoto', 'sin_dato'];             // opciones del filtro; «sin_dato» = la oferta sin región
  var NOM_REGION = { RM: 'Región Metropolitana', otra: 'Otras regiones', remoto: 'Remoto', sin_dato: 'Sin dato' };
  /* F-016 (01/12/2026): la jornada completa ya no se bota en el servidor; Rodrigo la filtra aquí. */
  var JORNADAS = ['parcial', 'proyecto', 'completa', 'sin_dato'];
  var NOM_JORNADA = { parcial: 'Part time', proyecto: 'Por proyecto', completa: 'Jornada completa', sin_dato: 'Sin dato' };
  function jornadaDe(j) { var k = txt(j); return JORNADAS.indexOf(k) >= 0 ? k : 'sin_dato'; }
  var PUNTAJES = [0, 60, 70, 80];
  var LS_FILTROS = 'postV2:filtros';
  var LS_GUARDADOS = 'postV2:guardados';           // pedido 11/12: avisos que Rodrigo guarda para después (solo ids y hora, en este teléfono)
  function modalidadDe(m) {
    var k = txt(m).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
    return k === 'hibrida' ? 'hibrido' : (k === 'remoto' || k === 'hibrido' || k === 'presencial') ? k : 'sin_dato';
  }
  function regionOk(r) { return REGIONES.indexOf(r) >= 0 ? r : ''; }
  /** Región de una oferta: la que trae el dato (`region`, derivada en actualizar.py) o, si falta, «remoto» cuando la modalidad lo es. */
  function regionDe(it) { return regionOk(it && it.region) || (it && it.modalidad === 'remoto' ? 'remoto' : ''); }
  function listaTxt(a) { return arr(a).filter(function (v) { return typeof v === 'string' && v && v.length <= 40; }).filter(function (v, i, l) { return l.indexOf(v) === i; }).slice(0, 20); }
  function filtrosVacios() { return { portales: [], modalidades: [], regiones: [], jornadas: [], pts: 0, guard: false }; }
  /** Filtros válidos a partir de lo que haya (guardado o lo que sea): nunca lanza y descarta lo que no entiende. */
  function normalizarFiltros(o) {
    var f = filtrosVacios();
    if (!o || typeof o !== 'object') return f;
    f.portales = listaTxt(o.portales);
    f.modalidades = listaTxt(o.modalidades).filter(function (m) { return MODALIDADES.indexOf(m) >= 0; });
    f.regiones = listaTxt(o.regiones).filter(function (r) { return FILTRO_REGIONES.indexOf(r) >= 0; });
    f.jornadas = listaTxt(o.jornadas).filter(function (j) { return JORNADAS.indexOf(j) >= 0; });
    f.pts = PUNTAJES.indexOf(o.pts) >= 0 ? o.pts : 0;
    f.guard = o.guard === true;
    return f;
  }
  function leerFiltros() { try { return normalizarFiltros(JSON.parse(lsGet(LS_FILTROS) || 'null')); } catch (e) { return filtrosVacios(); } }
  /** Avisos guardados: { id: hora }. Descarta lo que no sea un id razonable. */
  function leerGuardados() {
    var g = {};
    try { var o = JSON.parse(lsGet(LS_GUARDADOS) || '{}'); if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { if (/^[A-Za-z0-9._:-]{1,200}$/.test(k) && typeof o[k] === 'number') g[k] = o[k]; }); } catch (e) {}
    return g;
  }
  function nFiltros(f) { return f.portales.length + f.modalidades.length + f.regiones.length + (f.jornadas || []).length + (f.pts ? 1 : 0) + (f.guard ? 1 : 0); }
  /** ¿La oferta pasa los filtros? (dentro de un grupo basta una opción; entre grupos se exigen todos). */
  function pasaFiltros(it, f, guardados) {
    if (f.guard && !(guardados && guardados[it.id])) return false;
    if (f.portales.length && f.portales.indexOf(it.portal) < 0) return false;
    if (f.modalidades.length && f.modalidades.indexOf(modalidadDe(it.modalidad)) < 0) return false;
    if (f.regiones.length && f.regiones.indexOf(regionDe(it) || 'sin_dato') < 0) return false;
    if (f.jornadas && f.jornadas.length && f.jornadas.indexOf(jornadaDe(it.jornada)) < 0) return false;
    if (f.pts && !(typeof it.pts === 'number' && it.pts >= f.pts)) return false;
    return true;
  }
  /** Chrome para iOS no abre https://: usa su propio esquema (https -> googlechromes, http -> googlechrome). '' si la URL no es http(s). */
  function esquemaChrome(url) {
    var m = /^(https?):\/\/(\S+)$/i.exec(txt(url).trim());
    return m ? (m[1].toLowerCase() === 'https' ? 'googlechromes://' : 'googlechrome://') + m[2] : '';
  }
  /** Safari en iOS 17+: x-safari-https:// abre la URL en Safari aunque la app esté instalada en la pantalla de inicio. '' si no es http(s). */
  function esquemaSafari(url) {
    var m = /^(https?):\/\/(\S+)$/i.exec(txt(url).trim());
    return m ? 'x-safari-' + m[1].toLowerCase() + '://' + m[2] : '';
  }
  /** iPhone/iPad (también el iPad que se anuncia como Mac, con pantalla táctil) que no está ya dentro de Chrome. */
  function iosSinChrome(ua, toques) {
    ua = txt(ua);
    if (/CriOS/.test(ua)) return false;
    return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && Number(toques) > 1);
  }

  /* ===== fechas ===== */
  function diasEntre(f, hoy) {
    var a = /^(\d{4})-(\d{2})-(\d{2})/.exec(txt(f)), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(txt(hoy));
    if (!a || !b) return null;
    return Math.round((Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 864e5);
  }
  function hora(iso) { var m = /T(\d{2}:\d{2})/.exec(txt(iso)); return m ? m[1] : ''; }
  function fechaCorta(f, hoy) {
    var a = /^(\d{4})-(\d{2})-(\d{2})/.exec(txt(f)); if (!a) return '';
    var M = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return (+a[3]) + ' ' + M[+a[2] - 1] + (a[1] !== txt(hoy).slice(0, 4) ? ' ' + a[1] : '');
  }
  /** «publicado hoy / ayer / hace N días» desde la fecha de publicación del aviso (AAAA-MM-DD); '' sin fecha o con fecha futura. */
  function publicadoTxt(f, hoy) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(txt(f))) return '';
    var d = diasEntre(f, hoy);
    return d === null || d < 0 ? '' : d === 0 ? 'publicado hoy' : d === 1 ? 'publicado ayer' : 'publicado hace ' + d + ' días';
  }
  function fechaTxt(f, hoy) { var d = diasEntre(f, hoy); return d === null ? '' : d === 0 ? 'Hoy' : d === 1 ? 'Ayer' : fechaCorta(f, hoy); }
  function fechaHora(iso, hoy) { if (!iso) return ''; var d = diasEntre(iso, hoy), h = hora(iso); return ((d === 0 ? 'Hoy' : d === 1 ? 'Ayer' : fechaCorta(iso, hoy)) + ' ' + h).trim(); }

  /** Milisegundos de una fecha-hora SIN zona del VPS (hora de Chile continental, America/Santiago); con zona (Z o +hh:mm) se respeta. NaN si no se entiende. */
  function msChile(iso) {
    var t = txt(iso), m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2})?$/.exec(t);
    if (!m) return NaN;
    if (m[7]) return Date.parse(t);
    var guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    try {
      var f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Santiago', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
      var wall = function (ms) { var o = {}; f.formatToParts(new Date(ms)).forEach(function (x) { o[x.type] = +x.value; }); return Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second); };
      var r = guess - (wall(guess) - guess);
      return guess - (wall(r) - r);
    } catch (e) { return guess + 3 * 3600000; }
  }

  /** Expectativa en dólares: «3500», «3.500» o «$ 3500 USD»; entero entre 300 y 30.000 (misma regla que portales.base.usd_valido del VPS). */
  function usdOk(valor) {
    var t = txt(valor).replace(/usd|[$\s]/gi, '');
    if (!(/^\d{1,3}(?:\.\d{3})+$/.test(t) || /^\d+$/.test(t))) return false;
    var n = parseInt(t.replace(/\./g, ''), 10);
    return n >= 300 && n <= 30000;
  }

  /* ===== formulario previsto -> filas del prototipo ===== */
  // Fila: {id (campo_id), q, t: text|area|opts|file|locked|sens, o: perfil|guardada|sugerida|falta|portal|sens|cv, v, req, opts, why, nota, ph, num, editable}
  var M_PERFIL = 'Lo pone el portal desde tu perfil';
  var M_SIN_GUARDAR = 'El portal ya trae este campo desde tu perfil, pero su texto no quedó guardado: se verá cuando el aviso se vuelva a preparar.';
  var MARCAR = 'Marcar', NO_MARCAR = 'No marcar';
  function sinTildes(t) { try { return txt(t).normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { return txt(t); } }
  /** ¿La etiqueta NO es una pregunta? Espejo de auditor_respuestas.legible (VPS): sin letras, «(campo sin nombre)» o una sola palabra con corchetes. */
  function sinPregunta(etiqueta) {
    var t = txt(etiqueta).trim();
    if (!/\p{L}/u.test(t) || /^\W*campo sin nombre\W*$/i.test(sinTildes(t))) return true;
    return !(/\s/.test(t) || !/[\[\]]/.test(t));
  }
  /* Fila del formulario para un campo del previsto, o null si el campo no se muestra. ESPEJO de previsto.vista_de_campo (VPS, agente_postulaciones/scripts/previsto.py):
   * si cambias una, cambia la otra. Regla de la casa (29/11/2026, caso WiTi): Rodrigo VE lo que se enviará en cada campo; «Lo escribes tú en el portal» (t: 'sens')
   * es solo para datos sensibles, archivos que no son el CV y obligatorios que ninguna respuesta resuelve. */
  function filaDeCampo(c) {
    var t = txt(c.tipo), fila = { id: txt(c.campo_id), q: txt(c.etiqueta), v: '', req: c.obligatorio === true, opts: arr(c.opciones).map(txt), why: '', nota: '', ph: '', num: c.numerico === true, usd: c.usd === true, editable: false };
    var resp = c.respuesta == null ? '' : txt(c.respuesta);
    var fija = function (v, extra) { return Object.assign(fila, { t: 'locked', o: 'portal', v: v, req: false }, extra || {}); };
    if (t === 'archivo') {
      if (c.origen === 'perfil' && resp) return Object.assign(fila, { t: 'file', o: 'cv', v: resp, req: false });
      return Object.assign(fila, { t: 'sens', o: 'sens', nota: txt(c.motivo) || 'Es un archivo tuyo: súbelo en el portal.', req: c.obligatorio === true && c.resoluble === false });
    }
    if (c.obligatorio !== true && sinPregunta(c.etiqueta) && !resp.trim()) return null;       // el portal no pregunta nada aquí y no es obligatorio: no se muestra
    if (c.bloqueado === true) return fija(M_PERFIL);                                           // nombre, correo, teléfono, RUT: el valor nunca viaja
    if (c.prellenado === true && c.editable === false) {
      if (t === 'casilla') return fija(resp ? 'Ya viene marcada en el portal' : 'El portal la deja sin marcar', { chip: 'Del portal' });
      if (resp.trim()) return fija(resp, { texto: true });                                      // lo que el portal trae del perfil: se ve completo
      if (c.respuesta === '') return fija('El portal lo deja vacío', { chip: 'Del portal' });
      if (t === 'select' && /\b(cv|curriculum|curriculo|resume)\b/i.test(sinTildes(c.etiqueta))) return fija('Tu CV ya viene elegido en el portal', { chip: 'Del portal' });
      return fija(M_SIN_GUARDAR, { sinTexto: true, chip: 'Del portal' });                                           // previsto viejo: el texto no se guardó (lo detecta previsto.campos_sin_respuesta_visible)
    }
    if (c.sensible === true || c.resoluble === false) {
      if (c.sensible === true || c.obligatorio === true) {
        return Object.assign(fila, { t: 'sens', o: 'sens', sensTxt: t === 'casilla' ? 'La marcas tú en el portal' : 'Lo escribes tú en el portal',
          nota: txt(c.motivo) || 'Es un dato tuyo: no lo propongo ni viaja en la app.', req: c.obligatorio === true && c.origen === 'falta' && c.resoluble === false });
      }
      return fija(resp.trim() ? resp : (txt(c.motivo) || 'Queda vacío'), resp.trim() ? { texto: true } : { chip: 'Del portal' });
    }
    if (c.editable === false) return fija(resp.trim() ? resp : (txt(c.motivo) || 'Queda como está en el portal'), resp.trim() ? { texto: true } : { chip: 'Del portal' });
    var origen = c.origen === 'agente' ? 'sugerida' : (c.origen === 'perfil' || c.origen === 'guardada' || c.origen === 'falta') ? c.origen : 'guardada';
    fila.o = origen;
    fila.editable = true;
    if (t === 'casilla') {                                                                      // «Se marca: Sí»: elige Marcar / No marcar (una casilla obligatoria no puede quedar sin marcar)
      fila.t = 'opts'; fila.casilla = true; fila.opts = [MARCAR, NO_MARCAR];
      fila.v = !resp.trim() ? '' : /^(no|no marcar|no se marca)$/i.test(sinTildes(resp).trim()) ? NO_MARCAR : MARCAR;
      fila.nota = origen === 'falta' ? txt(c.motivo) : '';
      return fila;
    }
    fila.t = (t === 'select' || t === 'radio') ? 'opts' : t === 'textarea' ? 'area' : 'text';
    fila.v = resp;
    if (origen === 'sugerida') fila.why = txt(c.motivo);
    if (origen === 'sugerida' && /^\d{1,9}$/.test(txt(c.alternativa))) { fila.alt = txt(c.alternativa); fila.altWhy = txt(c.alternativa_motivo); }   // opción flexible de un sueldo propuesto (≈ 12 % menos)
    if (origen === 'falta') { fila.nota = txt(c.motivo); if (/enlace|link|url/i.test(txt(c.etiqueta) + ' ' + txt(c.motivo))) fila.ph = 'https://'; }
    return fila;
  }

  /** El PDF propio de la oferta que publicó el VPS ({nombre, tam}) o null. Sin él no hay botón «Guardar CV» (el kit usa el CV general). */
  function cvPdfDe(c) { return c && typeof c === 'object' && nombreCvOk(c.nombre) ? { nombre: nombreCvOk(c.nombre), tam: num(c.tam) || 0 } : null; }

  /* ===== modelo de pantalla ===== */
  /** D: datos publicados (parte en claro, para las fechas y la búsqueda). priv: bloque descifrado. Devuelve {items, portales, pausas, hoy, preparacion}. */
  function construir(D, priv) {
    D = D || {}; priv = priv || {};
    var hoy = /^\d{4}-\d{2}-\d{2}$/.test(D.hoy || '') ? D.hoy : new Date().toISOString().slice(0, 10);
    var prep = priv.preparacion && typeof priv.preparacion === 'object' ? priv.preparacion : {};
    var portInfo = prep.portales && typeof prep.portales === 'object' ? prep.portales : {};
    // Se une por `ref` y, si el ítem no lo trae, por `id` (solo dentro de la memoria; el id real nunca sale a pantalla ni a un issue).
    var porRef = function (lista) {
      var m = {};
      arr(lista).forEach(function (x) { if (!x) return; if (refOk(x.ref)) m[x.ref] = x; else if (x.id != null) m['#' + x.id] = x; });
      return m;
    };
    var previstos = porRef(priv.previstos), kitsA = porRef(priv.kits_asistidos), kitsV = porRef(priv.kits), rechazos = porRef(priv.rechazos);
    var de = function (m, x) { return m[x.ref] || m['#' + x.id] || null; };
    var n = 0, items = [];
    var listoTxt = hora(prep.proxima) || '';

    function base(x, extra) {
      var ref = refOk(x.ref) ? x.ref : '';
      return Object.assign({ id: ref || ('sr' + (++n)), ref: ref, idReal: /^[A-Za-z0-9._:-]{1,200}$/.test(txt(x.id)) ? txt(x.id) : '', sinRef: !ref, estadoReal: txt(x.estado), cargo: txt(x.titulo), empresa: txt(x.empresa), portal: nombrePortal(x.portal),
        portalKey: clavePortal(x.portal), pts: num(x.puntaje), enlace: urlOk(x.enlace), fecha: txt(x.fecha), razones: [], brechas: [], marcas: [], msg: '', form: [], cambio: false, motivo: '', listo: '',
        previsto: null, terminar: false, msgReq: false, avisoTxt: '', c: 0, rev: true, listaKit: false, cvPdf: cvPdfDe(x.cv_pdf),
        modalidad: modalidadDe(x.modalidad), jornada: jornadaDe(x.jornada), ubicacion: txt(x.ubicacion).slice(0, 80), region: regionOk(x.region),
        escalon: escalonOk(x.escalon), pr: preguntasRealesDe(x.preguntas_reales), rid: ID_OFERTA.test(txt(x.id)) ? txt(x.id) : '', sinIa: x.sin_ia === true,
        pubTxt: publicadoTxt(x.publicada, hoy) }, extra);
    }
    function modoDe(m, key) { return m === 'asistida' || (portInfo[key] && portInfo[key].asistido === true) ? 'asist' : 'auto'; }

    arr(priv.bandeja && priv.bandeja.items).forEach(function (b) {
      if (!b || typeof b !== 'object') return;
      var it = base(b), key = it.portalKey, info = portInfo[key] || null, pv = de(previstos, b), p = pv && pv.preparacion && typeof pv.preparacion === 'object' ? pv.preparacion : null;
      var br = txt(b.brechas).trim();
      it.razones = txt(b.por_que).split(/\s*,\s*/).filter(Boolean).map(function (t) { return t.charAt(0).toUpperCase() + t.slice(1); });
      it.brechas = br && !/^sin\b/i.test(br) ? [br] : [];
      it.marcas = marcasDe(b.marcas);
      it.msg = txt(b.mensaje);
      it.modo = SIN_POSTULADOR[key] || txt(b.modo) === 'aviso' ? 'aviso' : modoDe(txt(b.modo), key);   // 'aviso' también lo manda el VPS en el modo sin IA (via_envio aviso_portal)
      var est = txt(b.estado) || 'en_bandeja';
      if (pv && pv.edicion && num(pv.edicion.cambios) > 0) it.c = pv.edicion.cambios;
      if (it.modo === 'aviso') { it.st0 = 'solo_aviso'; items.push(it); return; }
      if (it.modo === 'asist') {                       // kit editable dentro de la app; el clic final lo da él en el portal
        var k = de(kitsA, b);
        it.st0 = 'preparado'; it.listaKit = true;
        if (k) {
          it.msg = txt(k.mensaje) || it.msg; it.enlace = urlOk(k.enlace) || it.enlace;
          it.form = arr(k.respuestas).map(function (r, i) {
            var v = r && r.respuesta != null ? txt(r.respuesta) : '', o = r && (r.origen === 'perfil' || r.origen === 'guardada') ? r.origen : 'falta';
            return { id: 'k' + i, q: txt(r && r.pregunta), t: v.length > 120 ? 'area' : 'text', o: o, v: v, req: true, opts: [], why: '', nota: o === 'falta' ? 'Esta no la tengo guardada: escríbela y cópiala.' : '', ph: '', num: false, editable: true };
          });
          if (k.cv || b.cv) it.form.push({ id: 'cv', q: 'Currículum', t: 'file', o: 'cv', v: txt(k.cv || b.cv), req: false, opts: [], why: '', nota: '', ph: '', num: false, editable: false });
        } else if (b.cv) it.form.push({ id: 'cv', q: 'Currículum', t: 'file', o: 'cv', v: txt(b.cv), req: false, opts: [], why: '', nota: '', ph: '', num: false, editable: false });
        items.push(it); return;
      }
      // portal automático
      var aprobable = !!(info && info.activo === true && info.pausa_total !== true);      // se puede aprobar como en el v1: prueba en seco y captura por Telegram
      var ok = !!(info && info.activo === true && info.preparar_ok === true && info.pausa_total !== true && info.pausa_preparacion !== true);
      var rz = de(rechazos, b);
      if (p && (est === 'preparado' || est === 'falta_respuesta') && p.estado !== 'no_preparable') {
        it.st0 = 'preparado';
        it.formHash = txt(p.form_hash);
        it.terminar = p.terminar_en_portal === true;
        it.msg = p.mensaje == null ? '' : txt(p.mensaje);
        var campos = arr(p.campos);
        it.form = campos.filter(function (c) { return c && txt(c.tipo) !== 'mensaje'; }).map(filaDeCampo).filter(Boolean);
        it.msgReq = campos.some(function (c) { return c && txt(c.tipo) === 'mensaje' && c.origen === 'falta' && c.obligatorio === true && c.resoluble !== false; });
        it.previsto = { form_hash: it.formHash, mensaje: p.mensaje == null ? null : txt(p.mensaje), campos: campos.map(function (c) { var f = txt(c.tipo) === 'casilla' ? filaDeCampo(c) : null; return { campo_id: txt(c.campo_id), respuesta: f && f.casilla ? (f.v || null) : (c.respuesta == null ? null : txt(c.respuesta)) }; }) };
        if (rz) { it.rechazoFecha = txt(rz.fecha); it.rechazoMs = msChile(rz.fecha); it.motivo = txt(rz.motivo); it.cambio = /formulario cambió/i.test(it.motivo); }
        items.push(it); return;
      }
      if (p && p.estado === 'no_preparable') { it.st0 = 'en_revision_portal'; it.aprobable = aprobable; it.avisoTxt = txt(p.motivo) ? 'No se pudo preparar: ' + txt(p.motivo) : ''; items.push(it); return; }
      if (est === 'preparando' || (est === 'en_bandeja' && ok)) { it.st0 = 'preparando'; it.listo = listoTxt || '…'; items.push(it); return; }
      if (est === 'preparado' || est === 'falta_respuesta') { it.st0 = 'preparando'; it.listo = listoTxt || '…'; items.push(it); return; }   // sin formulario previsto todavía
      it.st0 = 'en_revision_portal'; it.aprobable = aprobable; items.push(it);
    });

    // postulaciones que ya salieron de la bandeja (y los kits que quedaron a medias)
    arr(priv.postulaciones).forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var it = base(x), key = it.portalKey, info = portInfo[key] || null, pv = de(previstos, x);
      it.modo = modoDe(txt(x.modo) === 'aviso' ? '' : txt(x.modo), key);
      var e = txt(x.estado); it.st0 = e === 'aprobada' ? 'en_cola' : e;
      it.rev = false;
      if (pv && pv.edicion && num(pv.edicion.cambios) > 0) it.c = pv.edicion.cambios;
      if (e === 'kit_enviado') {
        var k = de(kitsV, x);
        if (k) {
          it.rev = true;
          it.msg = txt(k.mensaje); it.enlace = urlOk(k.enlace) || it.enlace;
          it.form = arr(k.respuestas).map(function (r, i) {
            var v = r && r.respuesta != null ? txt(r.respuesta) : '';
            return { id: 'k' + i, q: txt(r && r.pregunta), t: v.length > 120 ? 'area' : 'text', o: v ? (r.origen === 'perfil' ? 'perfil' : 'guardada') : 'falta', v: v, req: true, opts: [], why: '', nota: v ? '' : 'Esta no la tengo guardada: escríbela y cópiala.', ph: '', num: false, editable: true };
          });
          if (k.cv || x.cv) it.form.push({ id: 'cv', q: 'Currículum', t: 'file', o: 'cv', v: txt(k.cv || x.cv), req: false, opts: [], why: '', nota: '', ph: '', num: false, editable: false });
        }
      }
      items.push(it);
    });

    // Búsqueda por fuente (parte en claro) + postuladores en pausa (cifrado)
    var fuentes = D.busqueda && Array.isArray(D.busqueda.fuentes) ? D.busqueda.fuentes : [];
    var portales = fuentes.filter(function (f) { return f && typeof f === 'object'; }).map(function (f) {
      var key = clavePortal(f.fuente), est = ['ok', 'pausada', 'bloqueada', 'error', 'sin_correr'].indexOf(f.estado) >= 0 ? f.estado : 'error';
      var info = portInfo[key.replace(/publico$|conector$/, '')] || portInfo[key] || null;
      var modo = SIN_POSTULADOR[key] ? 'Solo aviso' : (info && info.asistido === true) || ['linkedin', 'linkedinpublico', 'indeed', 'indeedconector', 'trabajando', 'laborum', 'computrabajo', 'workana'].indexOf(key) >= 0 ? 'Asistido' : 'En prueba';
      var hasta = f.pausa_hasta ? (diasEntre(f.pausa_hasta, hoy) === 0 ? hora(f.pausa_hasta) : fechaHora(f.pausa_hasta, hoy)) : '';
      return { n: nombrePortal(f.fuente), m: modo, h: f.ultima_corrida ? (diasEntre(f.ultima_corrida, hoy) === 0 ? hora(f.ultima_corrida) : fechaHora(f.ultima_corrida, hoy)) : 'nunca',
        l: num(f.leidos) || 0, nu: num(f.nuevos) || 0, est: est, hasta: hasta, motivo: txt(f.motivo), sub: f.modo === 'conector' ? 'Conector oficial' : f.modo === 'anonima' ? 'Búsqueda sin cuenta' : '' };
    });
    var pausas = arr(priv.pausas_portal).filter(function (x) { return x && typeof x === 'object' && x.portal; }).map(function (x) {
      return { n: nombrePortal(x.portal), clave: clavePortal(x.portal), desde: x.desde ? fechaHora(x.desde, hoy) : '', motivo: txt(x.motivo) };
    });
    var franja = Array.isArray(prep.franja) && prep.franja.length === 2 ? prep.franja : ['09:00', '20:00'];
    return { items: items, portales: portales, pausas: pausas, hoy: hoy, franja: franja, proxima: txt(prep.proxima), portInfo: portInfo,
      generadoMs: msChile(D.generado), actualizado: D.busqueda && D.busqueda.actualizado ? txt(D.busqueda.actualizado) : '' };
  }

  /** ¿El portal está «en prueba»? Sí mientras `preparacion.portales[p].modo` no sea «real» (lo publica actualizar.py con las dos llaves; sin dato se asume prueba). */
  function enPrueba(model, it) { var i = model.portInfo[it.portalKey]; return !!i && i.modo !== 'real'; }

  /** ¿Una pretensión de renta está escrita como monto (1.500.000 o $ 1500000, entre 100.000 y 50.000.000)? Misma regla que previsto.numero_de_renta del VPS. */
  function montoOk(valor) {
    var t = txt(valor).trim().replace(/^\$\s*/, '');
    if (!(/^\d{1,3}(?:\.\d{3})+$/.test(t) || /^\d+$/.test(t))) return false;
    var n = parseInt(t.replace(/\./g, ''), 10);
    return n >= 100000 && n <= 50000000;
  }

  /* ===== métodos compartidos por las dos pantallas (se copian al componente con AppV2.mezclar(this)) ===== */
  var PLACEHOLDER = /\[(?:CONFIRMAR|URL_LINKEDIN|TEL[ÉE]FONO|CORREO|PHONE|EMAIL|LINKEDIN_URL)\]/i;
  var VISTA_HORAS = 12;
  var LS = { marcas: 'postV2:marcas', tab: 'postV2:tab', borrador: 'postV2:borrador', sel: 'postV2:sel', scroll: 'postV2:scroll' };
  var METODOS = {
    EDIT: ['text', 'area', 'opts'],
    TOT: 2500,
    item: function (id) { return this.items().find(function (i) { return i.id === id; }); },
    items: function () { return this._items || []; },
    empty: function (v) { return !String(v == null ? '' : v).trim(); },
    prueba: function (it) { return !!it && !!this._model && enPrueba(this._model, it); },
    hhmm: function (t) { var d = t ? new Date(t) : new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); },
    toast: function (t, act, actTxt, ms) {
      var self = this; t = this.unToque(t);
      if (this.directo() && actTxt === 'Deshacer') { act = null; actTxt = ''; }      // con un toque el issue ya se creó: «Deshacer» solo borraría la marca local y engañaría
      clearTimeout(this._tt); this.setState({ toast: { t: t, act: act, actTxt: actTxt } }); this._tt = setTimeout(function () { self.setState({ toast: null }); }, ms || 4500);
    },
    /** Con token, los avisos que mandan a «tocar Submit» en GitHub se dicen sin ese paso (la app ya creó el issue). */
    unToque: function (t) {
      if (!this.directo()) return t;
      return String(t).replace(/: toca Submit (en GitHub|allá)\./, '.').replace(/^Se abrió GitHub para reintentar\./, 'Reintento enviado.');
    },
    fuera: function () {
      var f = (this._model && this._model.franja) || ['09:00', '20:00'], h = this.hhmm();
      return h < f[0] || h >= f[1];
    },
    persist: function (k, v) { lsSet(LS[k] || ('postV2:' + k), typeof v === 'string' ? v : JSON.stringify(v)); },
    /* Vista que sobrevive a una recarga (caso 30/11: en el celular, volver desde el portal recarga la página y se perdía la oferta abierta
       y dónde ibas). Solo ids de avisos y una posición: nada de lo escrito (eso va cifrado en el borrador). */
    recordarVista: function () {                // se llama en cada actualización; compara con lo último guardado (el envoltorio no entrega el estado anterior)
      var S = this.state, sel = S.sel || '';
      if (this._vSel !== sel) { this._vSel = sel; lsSet(LS.sel, sel ? sel + '|' + Date.now() : ''); }    // con la hora: caduca en VISTA_HORAS
    },
    recordarScroll: function (y) {
      if (!this.state.priv || this._scrollIni) return;      // bloqueada o con la vuelta pendiente: no pisar la posición guardada
      var self = this; clearTimeout(this._tsc);
      this._tsc = setTimeout(function () { lsSet(LS.scroll, JSON.stringify({ id: self.state.sel || '', y: Math.max(0, Math.round(y || 0)) })); }, 250);
    },
    /* Devuelve la posición guardada si la oferta abierta es la misma (una sola vez; se llama con los datos ya descifrados) o null. */
    scrollPendiente: function () {
      var p = this._scrollIni; this._scrollIni = null;                 // se consume al primer render con datos, calce o no
      return p && p.id === (this.state.sel || '') ? p.y : null;
    },

    /* --- datos y bloqueo --- */
    cargar: function () {
      var D = raiz.DATOS_MAPA;
      this.leerMarcador();
      if (!D) { this.setState({ missing: true }); return; }
      var self = this;
      this.setState({ data: D }, function () { self.autoAbrir(); });
    },
    autoAbrir: async function () {
      var D = this.state.data, c = D && D.cifrado;
      if (!cifradoOk(c) || this.state.priv || !(cripto && cripto.subtle)) return;
      var raw = claveGuardada(c);
      if (!raw) return;
      try { var priv = await abrir(raw, c); await this.entrar(raw, priv); }
      catch (e) { olvidarClave(); }
    },
    abrirFrase: async function () {
      if (this._busy) return;
      var D = this.state.data, c = D && D.cifrado, f = this.state.phrase || '', self = this;
      var fallo = function (m) { self.setState({ err: m, busy: false }); };
      if (!D) return fallo('No se pudieron cargar los datos del mapa. Revisa tu conexión y vuelve a abrir la página.');
      if (!(c && c.datos)) return fallo('Estos datos no vienen cifrados: la app v2 los necesita cifrados (esquema 4).');
      if (!cifradoOk(c)) return fallo('Los datos cifrados no tienen un formato válido.');
      if (largoFrase(f) < MIN_FRASE) return fallo('La frase tiene que tener al menos 16 caracteres.');
      if (!(cripto && cripto.subtle)) return fallo('Este navegador no permite descifrar aquí (hace falta una página segura, https).');
      this._busy = true; this.setState({ busy: true, err: null });
      var raw, priv;
      try { raw = await claveDeFrase(f, c); priv = await abrir(raw, c); }
      catch (e) { this._busy = false; return fallo('Esa frase no abre los datos. Revisa mayúsculas, tildes y espacios.'); }
      guardarClave(raw, c);
      try { await this.entrar(raw, priv); } finally { this._busy = false; }
      this.setState({ phrase: '', busy: false, err: null });
    },
    /** Con la llave ya lista: arma el modelo y recupera el borrador cifrado (descarta lo de formularios que cambiaron). */
    entrar: async function (raw, priv) {
      this._raw = raw;
      this._tok = await leerToken(raw);
      this._atajo = atajoDe(priv && priv.atajo);
      var M = construir(this.state.data, priv);
      this._model = M; this._items = M.items;
      var b = await descifrarBorrador(raw, lsGet(LS.borrador));
      var edits = {}, save = {}, recovered = {}, self = this;
      var be = (b && b.edits) || {}, bs = (b && b.save) || {};
      Object.keys(be).forEach(function (id) {
        var it = M.items.find(function (i) { return i.id === id; }), e = be[id];
        if (!it || !e || it.rev === false || ['preparado', 'kit_enviado'].indexOf(it.st0) < 0 || (e.h || '') !== (it.formHash || '')) return;
        edits[id] = e; if (bs[id]) save[id] = bs[id];
        if (self.changes(it, edits).n) recovered[id] = 1;
      });
      this.setState({ priv: priv, edits: edits, save: save, recovered: recovered, err: null });
      if (this._marc) this.abrirMarcador();
      if (Object.keys(recovered).length) this.toast('Recuperé tus cambios sin enviar');
      if (JSON.stringify(Object.keys(be).sort()) !== JSON.stringify(Object.keys(edits).sort())) this.guardarBorrador(edits, save);
    },
    olvidar: function () {
      olvidarClave(); this._raw = null; this._model = null; this._items = []; borrarToken(); this._tok = ''; this._atajo = null; this._marc = null; this._cvArch = {}; this._cvErr = {};
      clearTimeout(this._tsc); [LS.sel, LS.scroll, 'postV2:kit'].forEach(lsDel); this._vSel = ''; this._scrollIni = null;
      this.setState({ priv: null, marc: null, edits: {}, save: {}, recovered: {}, sel: null, sheet: null, phrase: '', err: null, busy: false, postUrl: null, open: {}, tokTxt: '', tokErr: '', repTxt: '', repCat: '' });
    },

    /* --- borrador local cifrado --- */
    guardarBorrador: function (edits, save) {
      var self = this;
      clearTimeout(this._tb);
      this._tb = setTimeout(async function () {
        if (!self._raw) return;
        var vacio = !Object.keys(edits).some(function (k) { return Object.keys(edits[k] || {}).some(function (c) { return c !== 'h'; }); }) && !Object.keys(save).some(function (k) { return Object.keys(save[k] || {}).length; });
        try { if (vacio) lsDel(LS.borrador); else lsSet(LS.borrador, await cifrarBorrador(self._raw, { v: 1, edits: edits, save: save })); } catch (e) {}
      }, 250);
    },
    setEdits: function (E) { this.setState({ edits: E }); this.guardarBorrador(E, this.state.save); },
    setSave: function (sa) { this.setState({ save: sa }); this.guardarBorrador(this.state.edits, sa); },
    val: function (it, q, E) {
      var A = ((E || this.state.edits)[it.id] || {}).a || {};
      return Object.prototype.hasOwnProperty.call(A, q.id) ? A[q.id] : q.v;
    },
    msgOf: function (it, E) { var e = (E || this.state.edits)[it.id] || {}; return e.msg != null ? e.msg : it.msg; },
    changes: function (it, E) {
      E = E || this.state.edits;
      var e = E[it.id] || {}, n = 0, len = 0, self = this;
      if (e.msg != null && e.msg !== it.msg) { n++; len += e.msg.length; }
      (it.form || []).forEach(function (q) { if (!q.editable) return; var v = self.val(it, q, E); if (String(v) !== String(q.v)) { n++; len += String(v).length; } });
      return { n: n, len: len };
    },
    nMissing: function (it) {
      var self = this, n = (it.form || []).filter(function (q) { return q.req && self.EDIT.indexOf(q.t) >= 0 && self.empty(self.val(it, q)); }).length;
      if (it.msgReq && this.empty(this.msgOf(it))) n++;
      return n;
    },
    sensReq: function (it) { return it.terminar === true; },
    setAns: function (it, q, v) {
      var E = Object.assign({}, this.state.edits), e = Object.assign({}, E[it.id] || {}), a = Object.assign({}, e.a || {});
      if (String(v) === String(q.v)) delete a[q.id]; else a[q.id] = v;
      e.a = a; e.h = it.formHash || ''; E[it.id] = e; this.setEdits(E);
    },
    setMsg: function (it, v) {
      var E = Object.assign({}, this.state.edits), e = Object.assign({}, E[it.id] || {});
      if (v === it.msg) delete e.msg; else e.msg = v;
      e.h = it.formHash || ''; E[it.id] = e; this.setEdits(E);
    },
    detect: function (s) {
      s = String(s || '');
      if (/\b\d{1,2}\.?\d{3}\.?\d{3}\s?-\s?[\dkK]\b/.test(s)) return 'Esto parece un RUT: ese dato lo pones tú en el portal.';
      if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(s)) return 'Esto parece un correo: ese dato lo pones tú en el portal.';
      if (/(\+?56[\s-]?)?\b9[\s-]?\d{4}[\s-]?\d{4}\b/.test(s)) return 'Esto parece un teléfono: ese dato lo pones tú en el portal.';
      if (/(clave|contraseña|password)\s*[:=]/i.test(s)) return 'Esto parece una clave: esa la pones tú en el portal.';
      var k = raiz.EdicionV4 && raiz.EdicionV4.datoPersonal(s);       // la misma regla D11 que aplica el VPS
      if (k) return 'Esto parece un ' + (k === 'correo' ? 'correo' : k === 'RUT' ? 'RUT' : 'teléfono') + ': ese dato lo pones tú en el portal.';
      return null;
    },
    /** Error de una fila de texto: respeta `numerico` (renta: solo el monto) y la regla D11. */
    errFila: function (q, v) {
      v = String(v == null ? '' : v);
      if (q.usd && v.trim()) return usdOk(v) ? null : 'Escribe solo el monto en dólares, un entero entre 300 y 30.000 (por ejemplo 3500).';
      if (q.num && v.trim()) return montoOk(v) ? null : 'Escribe solo el monto, por ejemplo 1.500.000.';
      return this.detect(v) || (v.length > 1200 ? 'Máximo 1 200 caracteres.' : null);
    },
    errMsg: function (v) {
      return this.detect(v) || (PLACEHOLDER.test(v) ? 'El mensaje trae marcas por reemplazar (por ejemplo [CONFIRMAR]).' : (v.length > 2000 ? 'Máximo 2 000 caracteres: acórtalo.' : null));
    },
    copy: function (key, t) {
      var self = this;
      var ok = function () { var c = Object.assign({}, self.state.copied); c[key] = 1; self.setState({ copied: c }); setTimeout(function () { var c2 = Object.assign({}, self.state.copied); delete c2[key]; self.setState({ copied: c2 }); }, 1600); };
      var viejo = function () { try { var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(ta); ta.select(); if (document.execCommand('copy')) ok(); ta.remove(); } catch (e) {} };
      try { if (navigator.clipboard && raiz.isSecureContext) { navigator.clipboard.writeText(t).then(ok, viejo); return; } } catch (e) {}
      viejo();
    },
    /** Abre una URL en pestaña nueva desde un clic. false (con aviso) si el navegador la bloqueó. */
    abrir: function (url) {
      var w = null; try { w = raiz.open(url, '_blank'); } catch (e) {}
      if (!w) { this.toast('Tu navegador bloqueó la pestaña. Permite ventanas emergentes e inténtalo de nuevo.'); return false; }
      try { w.opener = null; } catch (e) {}
      return true;
    },

    /** Abre el aviso de un portal. En iPhone/iPad (en especial con la app instalada en la pantalla de inicio) lo abre en Google Chrome para ir y volver
     *  entre la app y Chrome; en cualquier otro caso, igual que `abrir`. Ojo: también Firefox y Edge para iOS (UA FxiOS/EdgiOS) saltan a Chrome,
     *  porque solo se excluye a quien ya está dentro de Chrome (CriOS); es lo pedido.
     *  Si Chrome no está instalado, iOS no avisa ni lanza error: la página sigue visible. Por eso, ~1,5 s después se mira `document.visibilityState`:
     *  si pasó a «hidden», Chrome abrió y se muestra `exito`; si sigue «visible», se avisa «No se abrió Chrome» con «Abrir aquí» (`abrir`, enlace normal).
     *  `exito`: texto opcional del aviso de éxito. Devuelve false solo si el navegador bloqueó la pestaña (camino normal). */
    abrirAviso: function (url, exito) {
      var self = this, nav = raiz.navigator || {}, ch = esquemaChrome(url);
      if (ch && iosSinChrome(nav.userAgent, nav.maxTouchPoints)) {
        // Se marca si la página se ocultó en cualquier momento de la ventana (no solo justo a los 1,5 s): al volver rápido de Chrome
        // la página ya está visible otra vez y no debe decir «No se abrió Chrome».
        var doc = raiz.document, seOculto = false;
        var marcar = function () { if (!doc || doc.visibilityState === 'hidden') seOculto = true; };
        try { if (doc && doc.addEventListener) { doc.addEventListener('visibilitychange', marcar); raiz.addEventListener && raiz.addEventListener('pagehide', marcar); } } catch (e) {}
        try { raiz.open(ch, '_self'); } catch (e) { return this.abrir(url); }
        setTimeout(function () {
          marcar();
          try { if (doc && doc.removeEventListener) { doc.removeEventListener('visibilitychange', marcar); raiz.removeEventListener && raiz.removeEventListener('pagehide', marcar); } } catch (e) {}
          if (!seOculto) self.toast('No se abrió Chrome.', function () { self.abrir(url); }, 'Abrir aquí');
          else if (exito) self.toast(exito);
        }, 1500);
        return true;
      }
      var ok = this.abrir(url);
      if (ok && exito) this.toast(exito);
      return ok;
    },
    /** Abre el aviso en Safari (portales del Atajo «Rellenar postulación», escalón 3; 01/12/2026). En iPhone usa x-safari-https:// para salir de la app;
     *  si Safari no se abrió en ~1,5 s, ofrece «Abrir aquí» (enlace normal). En cualquier otro equipo, igual que `abrir`. */
    abrirSafari: function (url, exito) {
      var self = this, nav = raiz.navigator || {}, sf = esquemaSafari(url), ua = txt(nav.userAgent);
      if (sf && (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && Number(nav.maxTouchPoints) > 1))) {
        var doc = raiz.document, seOculto = false;
        var marcar = function () { if (!doc || doc.visibilityState === 'hidden') seOculto = true; };
        try { if (doc && doc.addEventListener) { doc.addEventListener('visibilitychange', marcar); raiz.addEventListener && raiz.addEventListener('pagehide', marcar); } } catch (e) {}
        try { raiz.open(sf, '_self'); } catch (e) { return this.abrir(url); }
        setTimeout(function () {
          marcar();
          try { if (doc && doc.removeEventListener) { doc.removeEventListener('visibilitychange', marcar); raiz.removeEventListener && raiz.removeEventListener('pagehide', marcar); } } catch (e) {}
          if (!seOculto) self.toast('No se abrió Safari.', function () { self.abrir(url); }, 'Abrir aquí');
          else if (exito) self.toast(exito);
        }, 1500);
        return true;
      }
      var ok = this.abrir(url);
      if (ok && exito) this.toast(exito);
      return ok;
    },
    /* --- filtros de la Bandeja --- */
    filtrosAct: function () { var S = this.state; return { portales: S.fp || [], modalidades: S.fm || [], regiones: S.fu || [], jornadas: S.fj || [], pts: S.fpts || 0, guard: !!S.fguard }; },
    guardarFiltros: function (f) {
      this.setState({ fp: f.portales, fm: f.modalidades, fu: f.regiones, fj: f.jornadas || [], fpts: f.pts, fguard: !!f.guard });
      lsSet(LS_FILTROS, JSON.stringify(f));
    },
    esGuardado: function (id) { return !!(this.state.guardados || {})[id]; },
    alternarGuardado: function (id) {
      var g = Object.assign({}, this.state.guardados || {}), ya = !!g[id];
      if (ya) delete g[id]; else g[id] = Date.now();
      this.setState({ guardados: g }); lsSet(LS_GUARDADOS, JSON.stringify(g));
      this.toast(ya ? 'Lo quitaste de Guardados.' : 'Guardado. Lo encuentras en Filtros → Guardados.', null, '', 2600);
    },
    alternarFiltro: function (grupo, valor) {
      var f = this.filtrosAct(), a = f[grupo].slice(), i = a.indexOf(valor);
      if (i >= 0) a.splice(i, 1); else a.push(valor);
      f[grupo] = a; this.guardarFiltros(f);
    },
    /** Valores de plantilla del panel de filtros. `revAll`: todas las ofertas por revisar; `n`: cuántas quedan tras filtros, búsqueda y modo. */
    filtrosVals: function (revAll, n) {
      var self = this, S = this.state, f = this.filtrosAct(), act = nFiltros(f);
      var chip = function (t, on, pick) { return { t: t, on: on, ap: on ? 'true' : 'false', bg: on ? '#2C3E50' : '#fff', fg: on ? '#fff' : '#1B2430', bd: on ? '#2C3E50' : '#DCE2EA', pick: pick }; };
      var cuenta = {};
      revAll.forEach(function (x) { cuenta[x.it.portal] = (cuenta[x.it.portal] || 0) + 1; });
      var nGuard = revAll.filter(function (x) { return (S.guardados || {})[x.it.id]; }).length;
      f.portales.forEach(function (p) { if (!(p in cuenta)) cuenta[p] = 0; });          // un portal filtrado que ya no tiene ofertas sigue pudiéndose apagar
      var hay = act > 0 || S.fil !== 'todas' || !!S.q.trim();
      return {
        fOpen: !!S.fopen, togF: function () { self.setState({ fopen: !S.fopen }); }, fIcon: S.fopen ? 'expand_less' : 'tune',
        fBadge: String(act), fHayBadge: act > 0, fHay: hay,
        fLimpiar: function () { self.guardarFiltros(filtrosVacios()); self.setState({ fil: 'todas', q: '' }); },
        contTxt: n + ' de ' + revAll.length + (revAll.length === 1 ? ' oferta' : ' ofertas'),
        fPortales: Object.keys(cuenta).sort(function (a, b) { return a.localeCompare(b, 'es'); }).map(function (p) { return chip(p + ' · ' + cuenta[p], f.portales.indexOf(p) >= 0, function () { self.alternarFiltro('portales', p); }); }),
        fMods: MODALIDADES.map(function (m) { return chip(NOM_MODALIDAD[m], f.modalidades.indexOf(m) >= 0, function () { self.alternarFiltro('modalidades', m); }); }),
        fJors: JORNADAS.map(function (j) { return chip(NOM_JORNADA[j], f.jornadas.indexOf(j) >= 0, function () { self.alternarFiltro('jornadas', j); }); }),
        fRegs: FILTRO_REGIONES.map(function (r) { return chip(NOM_REGION[r], f.regiones.indexOf(r) >= 0, function () { self.alternarFiltro('regiones', r); }); }),
        fGuard: [chip('Solo guardados · ' + nGuard, f.guard, function () { var g = self.filtrosAct(); g.guard = !g.guard; self.guardarFiltros(g); })],
        fPts: PUNTAJES.map(function (p) { return chip(p ? p + ' o más' : 'Cualquiera', f.pts === p, function () { var g = self.filtrosAct(); g.pts = p; self.guardarFiltros(g); }); })
      };
    },

    /* --- marcas locales de lo que ya abriste en GitHub (solo ref y acción; nada del contenido) --- */
    marca: function (it) {
      var m = (this.state.marcas || {})[it.id];
      if (m && m.a === 'cancelar' && ['en_bandeja', 'preparando', 'preparado', 'falta_respuesta'].indexOf(it.estadoReal) >= 0) return null;   // cancelar un ítem que sigue preparado no lo esconde
      if (!m || it.sinRef || m.e !== it.estadoReal || Date.now() - m.t > 30 * 864e5) return null;
      if (m.a === 'postular' && it.rechazoMs > m.t) return null;   // el VPS ya contestó que no la aplicó
      return m;
    },
    setMarca: function (it, a, extra) {
      if (it.sinRef) return;
      var lim = Date.now() - 30 * 864e5, marcas = {};
      Object.entries(this.state.marcas || {}).forEach(function (kv) { if (kv[1] && kv[1].t > lim) marcas[kv[0]] = kv[1]; });
      marcas[it.id] = Object.assign({ a: a, e: it.estadoReal, t: Date.now() }, extra || {});
      this.setState({ marcas: marcas }); this.persist('marcas', marcas);
    },
    quitarMarca: function (it) {
      var marcas = Object.assign({}, this.state.marcas || {}); delete marcas[it.id];
      this.setState({ marcas: marcas }); this.persist('marcas', marcas);
    },
    /** Estado de pantalla: el del dato real, o el que dejó una marca local («Enviando tu decisión…» dura 15 min). */
    stOf: function (it) {
      var m = this.marca(it), st = it.st0, perdido = false, d = {};
      if (st === 'preparado' && it.motivo) st = 'no_aplicada';
      if (m) {
        var vig = Date.now() - m.t < ESPERA_MIN * 60000;
        if (m.a === 'kit') st = 'kit_enviado';                                         // local: no pasó por GitHub
        else if (!vig && !(Date.now() - m.t >= 0 && this._model && this._model.generadoMs <= m.t + 5 * 60000)) { perdido = true; d.sinSubmit = true; }   // 15 min Y datos posteriores a la marca (+1 ciclo): «¿No alcanzaste a tocar Submit?»
        else if (!vig) { d.recarga = true; if (m.a === 'postular' || m.a === 'aprobar' || m.a === 'reintentar') st = 'decision_enviada'; else if (m.a === 'descartar') { st = 'descartada'; d.motivo = m.m || ''; } else if (m.a === 'cancelar') st = 'cancelacion_enviada'; else if (m.a === 'postule') { st = 'enviada'; d.mano = true; } }   // datos más viejos que la marca: se mantiene su estado
        else if (m.a === 'postular' || m.a === 'aprobar' || m.a === 'reintentar') st = 'decision_enviada';
        else if (m.a === 'descartar') { st = 'descartada'; d.motivo = m.m || ''; }
        else if (m.a === 'cancelar') st = 'cancelacion_enviada';
        else if (m.a === 'postule') { st = 'enviada'; d.mano = true; }
        d.t = m.t; d.hora = this.hhmm(m.t); d.a = m.a;
      }
      return { st: st, perdido: perdido, d: d };
    },
    ST: function () {
      var P = function (t, bg, fg) { return { t: t, bg: bg, fg: fg }; }, g = P('', '#EEF1F5', '#3C4552'), gd = P('', '#4A5562', '#fff'), con = function (b, t) { return Object.assign({}, b, { t: t }); };
      return {
        en_bandeja: con(g, 'Por revisar'), en_revision_portal: con(g, 'En revisión'), solo_aviso: con(g, 'Solo aviso'), preparando: con(g, 'Preparando formulario'),
        preparado: P('Formulario listo', '#DDF0E4', '#1F5E3B'), falta_respuesta: P('Falta tu respuesta', '#FBE3C8', '#8A4B0B'),
        decision_enviada: P('Enviando tu decisión…', '#E3EFF9', '#1D4E73'), cancelacion_enviada: P('Cancelación enviada', '#E3EFF9', '#1D4E73'),
        en_cola: P('Aprobada, en cola', '#2378B5', '#fff'), aprobada: P('Aprobada, en cola', '#2378B5', '#fff'), enviando: P('Postulando…', '#2378B5', '#fff'),
        kit_enviado: P('Kit listo, falta postular', '#FBE3C8', '#8A4B0B'), seco_ok: P('Probada (sin enviar)', '#E3EFF9', '#1D4E73'), enviada: P('Enviada', '#2E8B57', '#fff'),
        manual: P('Falta que postules tú', '#FBE3C8', '#8A4B0B'),
        respuesta: P('Respondió', '#1F5E3B', '#fff'), entrevista: P('Entrevista', '#5B3FA0', '#fff'), oferta: P('Oferta', '#5B3FA0', '#fff'),
        no_aplicada: P('No se aplicó', '#FBE1E5', '#8E1F30'), requiere_accion: P('Requiere tu acción', '#B3263A', '#fff'), error: P('Error', '#B3263A', '#fff'),
        rechazo: con(gd, 'Rechazo'), sin_respuesta: con(gd, 'Sin respuesta'), cerrada: con(gd, 'Cerrada'), descartada: con(gd, 'Descartada')
      };
    },
    lineOf: function (it, st, perdido) {
      var L = function (icon, t, fg, bg, act) { return { icon: icon, t: t, fg: fg, bg: bg, act: act || '' }; };
      var G = ['#3C4552', '#EEF1F5'], O = ['#8A4B0B', '#FBE3C8'];
      if (perdido && st !== 'kit_enviado') return L('help', (st === 'preparado' ? 'Formulario listo. ' : '') + '¿No alcanzaste a tocar Submit?', O[0], O[1], st === 'preparado' ? 'Postular de nuevo' : 'Revisar de nuevo');
      if (st === 'preparando') return L('hourglass_top', 'Preparando formulario… listo cerca de ' + (it.listo || '…'), G[0], G[1]);
      if (st === 'solo_aviso' && it.sinIa) return L('open_in_new', 'Abre el aviso y usa tu Atajo', '#1D4E73', '#E3EFF9');
      if (st === 'solo_aviso') return L('info', 'Todavía no se postula desde la app', G[0], G[1]);
      if (st === 'en_revision_portal' && it.aprobable) return L('send', 'Formulario aún no preparado: puedes postular igual y te llega la captura', G[0], G[1]);
      if (st === 'en_revision_portal') return L('pending', 'En revisión: todavía no se puede preparar', G[0], G[1]);
      if (st === 'no_aplicada') return L('error', 'Tu postulación no se aplicó: ' + it.motivo, '#8E1F30', '#FBE1E5', 'Revisar de nuevo');
      if (st === 'kit_enviado') return L('back_hand', 'Kit listo, falta postular', O[0], O[1]);
      if (it.modo === 'asist') return L('back_hand', 'Postulas tú en el portal', '#5C4A26', '#F7F1E7');
      var m = this.nMissing(it);
      if (m) return L('edit', 'Falta ' + m + (m > 1 ? ' respuestas tuyas' : ' respuesta tuya'), O[0], O[1]);
      if (this.sensReq(it)) return L('lock', 'Formulario listo · el RUT lo pones tú', '#1F5E3B', '#DDF0E4');
      return L('check_circle', 'Formulario listo para revisar', '#1F5E3B', '#DDF0E4');
    },

    /* --- Postular: arma el issue v4 cifrado y lo deja listo; el clic final abre la pestaña (así no la bloquea el navegador) --- */
    openPost: async function (it) {
      var self = this;
      this.setState({ sheet: { k: 'post', id: it.id }, postUrl: null, postMsg: '' });
      try {
        var sv = this.state.save[it.id] || {}, resp = {};
        (it.form || []).filter(function (q) { return q.editable; }).forEach(function (q) { resp[q.id] = { valor: String(self.val(it, q)), guardar: sv[q.id] === true }; });
        var r = await raiz.EdicionV4.prepararIssue(this._raw, it.ref, it.previsto, { mensaje: this.msgOf(it), respuestas: resp });
        if (!this.state.sheet || this.state.sheet.id !== it.id) return;
        this.setState({ postUrl: r.cabe ? r.url : '', postMsg: r.cabe ? '' : 'Tu edición es muy larga: acórtala o usa /edito en el bot.' });
      } catch (e) { this.setState({ postUrl: '', postMsg: 'No pude cifrar tu decisión. Abre de nuevo la frase.' }); }
    },
    confirmarPost: function () {
      var S = this.state, it = S.sheet && this.item(S.sheet.id);
      if (!it || !S.postUrl) return false;
      var self = this, url = S.postUrl, accion = S.sheet.v3 === 'aprobar' ? 'aprobar' : 'postular';
      var rc = Object.assign({}, S.recovered); delete rc[it.id];
      if (this.directo()) {                              // un toque: la marca se pone ya y se deshace si la API falla
        this.setMarca(it, accion);
        this.setState({ sheet: null, sel: null, recovered: rc, postUrl: null });
        this.toast('Enviando tu decisión…');
        this.enviarIssue(url, { fallo: function () { self.quitarMarca(it); }, abierto: function () { self.setMarca(it, accion); } });
        return true;
      }
      if (!this.abrir(url)) return false;
      this.setMarca(it, accion);
      this.setState({ sheet: null, sel: null, recovered: rc, postUrl: null });
      this.toast('Se abrió GitHub en otra pestaña: toca Submit allá.');
      return true;
    },
    tieneToken: function () { return !!this._tok; },
    /** 10/12: un toque sin token de GitHub en el teléfono: el servidor de la app (mismo token del Atajo, viene en los datos cifrados) crea el issue con el token del VPS. */
    directo: function () { return !!this._tok || this.atajoListo(); },
    /** Crea con la API el issue de `url` (la URL prellenada de siempre: mismo título y cuerpo). `o.fallo(r)`: la API no lo creó (se deshace lo local); `o.abierto()`:
     *  el usuario lo abrió a mano desde el aviso; `o.ok`: texto del aviso de éxito. Con cualquier falla avisa y deja «Abrir GitHub» (flujo de siempre). */
    enviarIssue: async function (url, o) {
      o = o || {};
      var self = this, r;
      if (this._tok) r = await crearIssue(this._tok, url);
      else {
        var i = issueDeUrl(url), s = i ? await this.servidor('/issue', 'POST', { titulo: i.title, cuerpo: i.body }) : { ok: false };
        r = s.ok ? { ok: true, numero: s.datos && typeof s.datos.numero === 'number' ? s.datos.numero : null } : { ok: false, motivo: s.status ? 'api' : 'red', status: s.status };
      }
      if (r.ok) { this.toast(o.ok || ('Registrado en GitHub' + (r.numero ? ' (#' + r.numero + ')' : '') + '. El agente lo aplica en unos minutos.'), null, null, 5000); return r; }
      var msg = r.motivo === 'token' ? 'GitHub no aceptó el token (revisa su permiso de Issues o cámbialo en Ajustes).' : r.motivo === 'red' ? 'No pude conectar con GitHub.'
        : 'GitHub no pudo crear el issue' + (r.status ? ' (' + r.status + ')' : '') + '.';
      if (o.fallo) o.fallo(r);
      this.toast(msg + ' Ábrelo a mano.', function () { if (self.abrir(url) && o.abierto) o.abierto(); }, 'Abrir GitHub', 12000);
      return r;
    },
    /** «Postular» sin formulario previsto (portal automático encendido) o «Pedir el kit» (asistido): issue v3 `aprobar` como el v1. Sin cifrar: solo ref y decisión. */
    openAprobar: function (it) {
      var url = urlV3(it.ref, 'aprobar');
      if (!url) { this.toast('Este aviso no trae ref: no se puede decidir desde la app.'); return; }
      this.setState({ sheet: { k: 'post', id: it.id, v3: 'aprobar' }, postUrl: url, postMsg: '' });
    },
    /** Textos de la hoja de confirmación según sea issue v4 (cifrado) o aprobar (v3). */
    textosHoja: function (it, sheet) {
      var tok = this.directo();
      var com = tok ? { tit: 'Antes de enviar', fin: 'Se envía con un toque.', btn: 'Enviar', icon: 'send', sinTok: false }
        : { tit: 'Antes de abrir GitHub', fin: 'En la pestaña que se abre, toca Submit.', btn: 'Abrir GitHub', icon: 'open_in_new', sinTok: true };
      if (sheet && sheet.v3 === 'aprobar') {
        var kit = it.modo === 'asist', real = !!this._model && !!this._model.portInfo[it.portalKey] && this._model.portInfo[it.portalKey].modo === 'real';
        return Object.assign({ intro: kit ? 'Vas a pedir el kit de ' : 'Vas a aprobar ', paso1: tok ? 'Tu decisión se registra en GitHub desde la app.' : 'Se abre GitHub con tu decisión ya escrita.',
          extra: kit ? 'El kit con el CV te llega por Telegram; el clic final lo das tú en el portal.' : real ? 'Se envía de verdad, sin que veas el formulario antes.' : 'Se llenará en el portal y te llega la captura por Telegram.' }, com);
      }
      return Object.assign({ intro: 'Vas a postular a ', paso1: tok ? 'Tu decisión se registra en GitHub desde la app, cifrada.' : 'Se abre GitHub con tu decisión ya escrita y cifrada.', extra: '' }, com);
    },
    /** `/edito <ref>: …` por Telegram (como el v1): el texto libre nunca va en un issue público (D7). */
    editoCmd: function (it) { return it && it.ref ? '/edito ' + it.ref + ': ' : ''; },
    /** Issue v3 (descartar, cancelar, reintentar, postule) como el panel v1: solo ref y decisión. */
    decidirV3: function (it, accion, motivo) {
      var url = urlV3(it.ref, accion, motivo), self = this;
      if (!url) { this.toast('Este aviso no trae ref: no se puede decidir desde la app.'); return false; }
      var marcar = function () {
        if (accion === 'cancelar' && ['en_bandeja', 'preparando', 'preparado', 'falta_respuesta'].indexOf(it.estadoReal) >= 0) self.quitarMarca(it);   // sigue por decidir: vuelve a «Formulario listo»
        else if (accion === 'deshacer') self.quitarMarca(it);   // 14/12: deshacer «Ya postulé»: el aviso vuelve a la bandeja (el VPS aplica postule y después deshacer)
        else self.setMarca(it, accion, motivo ? { m: motivo } : null);
      };
      if (this.directo()) {                              // un toque: la marca se pone ya y se deshace si la API no crea el issue
        marcar();
        this.enviarIssue(url, { fallo: function () { self.quitarMarca(it); }, abierto: marcar });
        return true;
      }
      if (!this.abrir(url)) return false;
      marcar();
      return true;
    },
    /** 14/12/2026: «Deshacer Ya postulé». Pide confirmación; el VPS lo acepta solo sobre una «enviada» de los últimos 3 días. */
    deshacerPostule: function (it) {
      if (!it || !it.ref) { this.toast('Este aviso no trae ref: no se puede deshacer desde la app.'); return; }
      if (typeof window !== 'undefined' && window.confirm && !window.confirm('¿Deshacer «Ya postulé» en ' + (it.cargo || 'este aviso') + '? Vuelve a tu bandeja.')) return;
      if (this.decidirV3(it, 'deshacer')) this.toast('Deshecho: el aviso vuelve a tu bandeja en unos minutos.');
    },
    /* --- Reportar problema --- */
    openReporte: function (it) {
      if (!it || !it.ref) { this.toast('Este aviso no trae ref: no se puede reportar desde la app.'); return; }
      this.setState({ sheet: { k: 'rep', id: it.id }, repCat: '', repTxt: '', repErr: '', repBusy: false });
    },
    /** Envía el reporte elegido. Sin texto (todas las categorías menos «Otro») es sincrónico: con el toque abre GitHub sin que el navegador bloquee la pestaña.
     *  El texto de «Otro» se cifra (D7: el repo es público) y, sin token, queda listo con un aviso «Abrir GitHub» (hay que cifrar antes de abrir). */
    enviarReporte: async function () {
      var S = this.state, it = S.sheet && S.sheet.k === 'rep' ? this.item(S.sheet.id) : null, cat = S.repCat, self = this;
      if (!it || !it.ref || !categoriaOk(cat) || S.repBusy) return;
      var texto = cat === 'otro' ? txt(S.repTxt).replace(/\s+/g, ' ').trim() : '';
      if (cat === 'otro') {
        var e = !texto ? 'Cuéntame qué pasó (máximo ' + MAX_REPORTE + ' caracteres).' : texto.length > MAX_REPORTE ? 'Máximo ' + MAX_REPORTE + ' caracteres.' : this.detect(texto);
        if (e) { this.setState({ repErr: e }); return; }
      }
      var limpio = { sheet: null, repBusy: false, repCat: '', repTxt: '', repErr: '' };
      var marcaYa = cat === 'ya_postule' ? function () { self.setMarca(it, 'postule'); } : function () {};
      var rep = cat === 'otro' ? null : issueReporte(it.ref, cat);
      if (!rep) {
        this.setState({ repBusy: true });
        try { rep = await reporteDe(this._raw, it.ref, cat, texto); }
        catch (e2) { this.setState({ repBusy: false, repErr: 'No pude cifrar tu nota. Abre de nuevo la frase.' }); return; }
      }
      if (this.directo()) {
        this.setState(limpio); marcaYa();
        this.toast('Enviando tu reporte…');
        this.enviarIssue(rep.url, { ok: 'Reporte enviado. El agente lo revisa en unos minutos.', fallo: function () { if (cat === 'ya_postule') self.quitarMarca(it); }, abierto: marcaYa });
        return;
      }
      if (cat === 'otro') {                                   // ya se cifró (async): el clic final lo da el aviso
        this.setState(limpio);
        this.toast('Tu reporte está listo.', function () { if (self.abrir(rep.url)) marcaYa(); }, 'Abrir GitHub', 15000);
        return;
      }
      if (!this.abrir(rep.url)) return;
      this.setState(limpio); marcaYa();
      this.toast('Se abrió GitHub en otra pestaña: toca Submit allá.');
    },

    /* --- Atajo de iOS, marcadores de Chrome y Toque posterior --- */
    atajoListo: function () { return !!(this._atajo && this._atajo.url && this._atajo.token); },
    /** Llama al servidor de preguntas con el token del bloque cifrado. Resuelve {ok, datos} o {ok:false, status?, error} (el error ya viene en español, sin datos del pedido). */
    servidor: async function (ruta, metodo, cuerpo) {
      var a = this._atajo;
      if (!a || !a.url) return { ok: false, error: 'Todavía no tengo la dirección del servidor: espera a la próxima actualización de datos.' };
      if (!a.token) return { ok: false, error: 'Falta el token del servidor: el VPS lo publica cuando existe el archivo de secretos.' };
      if (typeof raiz.fetch !== 'function') return { ok: false, error: 'Este navegador no puede llamar al servidor.' };
      var r;
      try {
        r = await raiz.fetch(a.url + ruta, { method: metodo, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
          headers: { 'Authorization': 'Bearer ' + a.token, 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
      } catch (e) { return { ok: false, error: 'No pude hablar con el servidor. Revisa tu conexión.' }; }
      var j = null; try { j = await r.json(); } catch (e) {}
      if (r.ok) return { ok: true, datos: j };
      var msg = r.status === 401 ? 'El servidor no aceptó el token de la app. Cuando el VPS actualice los datos se renueva; si sigue igual, revisa Ajustes · Atajos del iPhone.'
        : r.status === 429 ? 'Llegaste al límite de pedidos por hora. Inténtalo más tarde.'
        : r.status === 404 ? 'Esa oferta no tiene preguntas guardadas todavía.'
        : (j && typeof j.error === 'string' && j.error.length < 200) ? j.error : 'El servidor respondió con un error (' + r.status + ').';
      return { ok: false, status: r.status, error: msg };
    },
    /** «Preparar Toque posterior»: deja en el servidor las respuestas guardadas de este aviso para que cada doble toque copie la siguiente. */
    prepararToque: async function (it) {
      if (!it || !it.rid) { this.toast('Este aviso no trae su identificador: no puedo prepararlo.'); return; }
      if (!this.atajoListo()) { this.toast('Falta el token del servidor: míralo en Ajustes · Atajos del iPhone.'); return; }
      if (this.state.toqueBusy) return;
      this.setState({ toqueBusy: it.id });
      var r = await this.servidor('/siguiente/cargar', 'POST', { oferta_id: it.rid });
      this.setState({ toqueBusy: null });
      if (r.ok) { var n = r.datos && typeof r.datos.quedan === 'number' ? r.datos.quedan : 0; this.toast('Listo: ' + n + (n === 1 ? ' respuesta lista' : ' respuestas listas') + '. Cada doble toque copia la siguiente.'); }
      else this.toast(r.error);
    },
    /** Ajustes · Atajos del iPhone: la URL, el token y los 4 códigos para copiar. Los códigos se bajan al abrir la hoja (iOS exige copiar dentro del toque, sin esperar la red). */
    openAtajos: function () { this.setState({ sheet: { k: 'atajos' } }); this.cargarAtajos(); },
    cargarAtajos: function () {
      var self = this, t = this._atajoTxt = this._atajoTxt || {}, pid = this._atajoPid = this._atajoPid || {};
      ARCHIVOS_ATAJO.forEach(function (a) {
        if (t[a.k] || pid[a.k] || typeof raiz.fetch !== 'function') return;
        pid[a.k] = true;
        var fin = function (v) { t[a.k] = v; delete pid[a.k]; self.setState({ atTick: (self.state.atTick || 0) + 1 }); };
        raiz.fetch(new URL('../atajo/' + a.f, raiz.location.href).href, { cache: 'no-store', credentials: 'omit' })
          .then(function (r) { if (!r.ok) throw new Error('http'); return r.text(); }).then(fin, function () { fin(''); });
      });
    },
    /** El marcador «Leer» abre la app en #preguntas=...: se guarda en memoria y se quita de la barra de direcciones (no queda en el historial de la app). */
    leerMarcador: function () {
      var m = marcadorDeHash(raiz.location && raiz.location.hash);
      if (!m) return;
      this._marc = m;
      try { raiz.history.replaceState(null, '', raiz.location.pathname + raiz.location.search); } catch (e) {}
    },
    abrirMarcador: function () {
      var m = this._marc;
      if (!m) return;
      this._marc = null;
      this.setState({ sheet: { k: 'marc' }, marc: { payload: m, estado: 'cargando', res: null, error: '' } });
      this.enviarMarcador(m);
    },
    enviarMarcador: async function (m) {
      var r = await this.servidor('/preguntas', 'POST', { url: m.url, titulo: m.titulo, preguntas: m.preguntas });
      if (this.state.marc && this.state.marc.payload === m) this.setState({ marc: { payload: m, estado: r.ok ? 'listo' : 'error', res: r.ok ? r.datos : null, error: r.ok ? '' : r.error } });
    },
    reintentarMarcador: function () {
      var m = this.state.marc && this.state.marc.payload;
      if (!m) return;
      this.setState({ marc: { payload: m, estado: 'cargando', res: null, error: '' } });
      this.enviarMarcador(m);
    },

    /* --- token de GitHub (Ajustes) --- */
    openToken: function () { this.setState({ sheet: { k: 'tok' }, tokTxt: '', tokErr: '', tokBusy: false }); },
    guardarTokenUI: async function () {
      var t = txt(this.state.tokTxt).trim();
      if (this.state.tokBusy || !this._raw) return;
      if (!tokenOk(t)) { this.setState({ tokErr: 'Eso no parece un token fine-grained de GitHub: empieza con github_pat_ y no lleva espacios.' }); return; }
      this.setState({ tokBusy: true, tokErr: '' });
      var r = await llamarApi(t, 'GET', API_REPO);
      if (!r.ok && r.motivo !== 'red') {
        this.setState({ tokBusy: false, tokErr: r.motivo === 'token' ? 'GitHub no aceptó ese token para este repositorio. Revisa que sea del repo del panel y tenga el permiso Issues: lectura y escritura.'
          : 'GitHub respondió con un error (' + (r.status || '?') + '). Inténtalo de nuevo.' });
        return;
      }
      try { await guardarToken(this._raw, t); }
      catch (e) { this.setState({ tokBusy: false, tokErr: 'No pude guardarlo cifrado en este navegador.' }); return; }
      this._tok = t;
      this.setState({ sheet: null, tokTxt: '', tokErr: '', tokBusy: false });
      this.toast(r.ok ? 'Token guardado, cifrado en este teléfono. Ahora todo se registra con un toque.' : 'Token guardado, pero no pude comprobarlo ahora (sin conexión).');
    },
    quitarToken: function () { borrarToken(); this._tok = ''; this.setState({ sheet: null, tokTxt: '', tokErr: '' }); this.toast('Quité el token de este teléfono.'); },

    /* --- Guardar CV --- */
    /** Baja y abre el CV de la oferta (queda solo en memoria). Resuelve el File o null (el motivo queda en `_cvErr`). Se llama al abrir la oferta para que el toque
     *  de «Guardar CV» entregue el archivo SIN esperar la red (iOS exige que navigator.share ocurra dentro del toque). */
    prepararCV: async function (it) {
      var cv = this._cvArch = this._cvArch || {}, pid = this._cvPid = this._cvPid || {}, er = this._cvErr = this._cvErr || {};
      if (!it || !it.cvPdf || !it.ref || !this._raw || pid[it.id]) return cv[it.id] || null;
      if (cv[it.id]) return cv[it.id];
      pid[it.id] = true; er[it.id] = 0;
      try {
        var url = new URL('../../cv/' + it.ref + '.bin', raiz.location.href).href;
        var r = await raiz.fetch(url, { cache: 'no-store', credentials: 'omit' });
        if (!r.ok) { er[it.id] = r.status; throw new Error('http'); }
        var pdf = await abrirCV(this._raw, it.ref, new Uint8Array(await r.arrayBuffer()));
        cv[it.id] = new raiz.File([pdf], it.cvPdf.nombre, { type: 'application/pdf' });
      } catch (e) { cv[it.id] = null; er[it.id] = er[it.id] || -1; }
      finally { delete pid[it.id]; this.setState({ cvTick: (this.state.cvTick || 0) + 1 }); }
      return cv[it.id] || null;
    },
    guardarCV: async function (it) {
      if (!it || !it.cvPdf) return;
      var f = this._cvArch && this._cvArch[it.id];
      if (!f) { this.setState({ cvBusy: it.id }); f = await this.prepararCV(it); this.setState({ cvBusy: null }); }
      if (!f) { this.toast(this._cvErr[it.id] === 404 ? 'El CV todavía no está publicado: inténtalo en unos minutos.' : 'No pude abrir el CV. Revisa tu conexión o abre de nuevo la frase.'); (this._cvArch || {})[it.id] = undefined; return; }
      try {
        var r = await entregarArchivo(f);
        if (r === 'descargado') this.toast('Descargué ' + f.name + '.');
      } catch (e) { this.toast('Toca «Guardar CV» una vez más para guardarlo.'); }
    },
    /** Valores de la oferta abierta para las plantillas: «Reportar problema» y «Guardar CV». */
    itemExtras: function (it) {
      var self = this, S = this.state, ocupado = S.cvBusy === it.id;
      if (it.cvPdf && it.ref && this._raw && (!this._cvArch || this._cvArch[it.id] === undefined) && !(this._cvPid && this._cvPid[it.id])) this.prepararCV(it);    // al abrir la oferta
      var como = (['preparado', 'kit_enviado'].indexOf(it.st0) >= 0 || it.modo === 'asist') ? comoResponder(it.escalon, !!it.pr) : null, busyT = S.toqueBusy === it.id;
      var pr = {
        hasComo: !!como, comoTit: 'Cómo responder este aviso', comoTxt: como ? como[0] : '', comoTxt2: como ? como[1] : '', hasComoTxt2: !!(como && como[1]),
        hasPR: !!it.pr, prTit: 'Tus respuestas', prSub: it.pr ? it.pr.items.length + (it.pr.items.length === 1 ? ' pregunta' : ' preguntas') + ' de este aviso, con su respuesta lista.' : '',
        prRows: it.pr ? filasRespuestas(self, 'pr:' + it.id, it.pr.items) : [],
        canToque: !!it.pr, toqueTxt: busyT ? 'Preparando…' : 'Preparar Toque posterior', toqueOff: !!busyT, toque: function () { self.prepararToque(it); } };
      return Object.assign(pr, { canReportar: !!it.ref, reportar: function () { self.openReporte(it); },
        hasCvPdf: !!it.cvPdf && !!it.ref, cvTxt: ocupado ? 'Preparando el CV…' : 'Guardar CV', cvIcon: ocupado ? 'hourglass_top' : 'download', guardarCv: function () { self.guardarCV(it); } });
    },
    /** Valores de plantilla comunes a las dos páginas: la hoja «Reportar problema», la de Ajustes (token) y el botón de Ajustes. */
    extraVals: function (sh0, shIt) { return Object.assign(this.extraValsBase(sh0, shIt), this.atajosVals(sh0)); },
    extraValsBase: function (sh0, shIt) {
      var self = this, S = this.state, k = sh0 && sh0.k, tok = !!this._tok, uno = this.directo(), cat = S.repCat || '', n = txt(S.repTxt).length, off = !cat || !!S.repBusy;
      return {
        sheetOn: !!shIt || k === 'tok' || k === 'atajos' || k === 'marc',
        closeSheet: function () { self.setState({ sheet: null, postUrl: null, tokTxt: '', tokErr: '', repBusy: false, marc: null }); },
        openAtajos: function () { self.openAtajos(); },
        openTok: function () { self.openToken(); }, ajIcon: 'settings',
        shRep: k === 'rep' && !!shIt, repOpts: CATEGORIAS.map(function (c) { var on = cat === c[0]; return { t: c[1], bg: on ? '#2C3E50' : '#fff', fg: on ? '#fff' : '#1B2430', bd: on ? '#2C3E50' : '#DCE2EA', ap: on ? 'true' : 'false', pick: function () { self.setState({ repCat: c[0], repErr: '' }); } }; }),
        repOtro: cat === 'otro', repVal: S.repTxt || '', repOnTxt: function (e) { self.setState({ repTxt: String(e.target.value).slice(0, MAX_REPORTE), repErr: '' }); },
        repCnt: n + ' / ' + MAX_REPORTE, repErr: S.repErr || '', repHasErr: !!S.repErr, repOff: off, repOp: off ? '.5' : '1', repSend: function () { self.enviarReporte(); },
        repBtn: S.repBusy ? 'Enviando…' : uno ? 'Enviar reporte' : 'Abrir GitHub', repBtnIcon: uno ? 'send' : 'open_in_new',
        repNota: uno ? 'Se registra con un toque. Tu nota no se publica: va cifrada.' : 'Se abre GitHub con el reporte escrito: toca Submit allá. Tu nota no se publica: va cifrada.',
        shTok: k === 'tok', tokVal: S.tokTxt || '', tokOnTxt: function (e) { self.setState({ tokTxt: e.target.value, tokErr: '' }); }, tokErr: S.tokErr || '', tokHasErr: !!S.tokErr,
        tokSave: function () { self.guardarTokenUI(); }, tokSaveTxt: S.tokBusy ? 'Comprobando…' : 'Guardar token', tokSaveOff: !!S.tokBusy, tokSaveOp: S.tokBusy ? '.5' : '1',
        tokHas: tok, tokQuitar: function () { self.quitarToken(); },
        tokEstado: tok ? 'Hay un token guardado en este teléfono, cifrado con tu frase. «Ya postulé», «Descartar» y «Reportar» se registran con un toque.'
          : this.atajoListo() ? 'Sin token en el teléfono: las decisiones igual se registran con un toque a través del servidor de la app. El token aquí es solo un respaldo.' : 'Sin token: cada decisión abre GitHub y tocas Submit allá.'
      };
    },

    /** Valores de plantilla de las hojas «Atajos del iPhone» (Ajustes) y «Preguntas del aviso» (recepción del marcador). Siempre devuelve todas las claves. */
    atajosVals: function (sh0) {
      var self = this, S = this.state, k = sh0 && sh0.k, a = this._atajo, tx = this._atajoTxt || {}, m = S.marc;
      var v = { shAtajos: k === 'atajos', shMarc: k === 'marc' && !!m, atHasUrl: false, atUrl: '', atUrlTxt: 'Copiar', atCopyUrl: function () {}, atHasTok: false, atTok: '', atTokTxt: 'Copiar', atCopyTok: function () {},
        atFiles: [], atPasos: [], marcTit: '', marcSub: '', marcCargando: false, marcHasErr: false, marcErr: '', marcListo: false, marcNota: '', marcRows: [],
        marcCopiarTodoTxt: 'Copiar todo', marcCopiarTodo: function () {}, marcCopiarTextoTxt: 'Copiar como texto', marcCopiarTexto: function () {}, marcReintentar: function () {} };
      if (k === 'atajos') {
        v.atHasUrl = !!(a && a.url);
        v.atUrl = v.atHasUrl ? a.url : 'Todavía no hay dirección: llega con la próxima actualización de datos.';
        v.atCopyUrl = function () { if (a && a.url) self.copy('at:url', a.url); };
        v.atUrlTxt = S.copied['at:url'] ? 'Copiado' : 'Copiar';
        v.atHasTok = !!(a && a.token);
        v.atTok = v.atHasTok ? '••••••••••••••••' : 'Todavía no hay token: llega cuando existe el archivo de secretos en el VPS.';
        v.atCopyTok = function () { if (a && a.token) self.copy('at:tok', a.token); };
        v.atTokTxt = S.copied['at:tok'] ? 'Copiado' : 'Copiar';
        v.atFiles = ARCHIVOS_ATAJO.map(function (f) {
          var texto = tx[f.k], listo = typeof texto === 'string' && texto.length > 0, copiado = !!S.copied['at:' + f.k];
          return { t: f.t, d: f.d, size: listo ? (Math.round(texto.length / 102.4) / 10) + ' KB' : texto === '' ? 'No se pudo cargar' : 'Cargando…', ready: listo, off: !listo, op: listo ? '1' : '.5',
            copyTxt: copiado ? 'Copiado' : 'Copiar', copy: function () { if (listo) self.copy('at:' + f.k, texto); } };
        });
        v.atPasos = [
          { n: 1, t: 'Copia la dirección y el token de arriba. El token es una clave: no la compartas ni la pegues en un chat.' },
          { n: 2, t: 'Safari: en Atajos crea «Rellenar postulación» y pega «leer» y «rellenar» en las dos acciones «Ejecutar JavaScript en la página web».' },
          { n: 3, t: 'Chrome: guarda cualquier página en Marcadores, edítala y pega el marcador en el campo de la dirección.' },
          { n: 4, t: 'Los pasos exactos, uno por uno, están en el archivo INSTRUCCIONES.md de la carpeta panel_v2/atajo del proyecto.' }];
      }
      if (k === 'marc' && m) {
        var res = m.res, pay = m.payload, porId = {};
        if (res) arr(res.respuestas).forEach(function (r) { if (r && r.id != null) porId[txt(r.id)] = r; });
        var lista = pay.preguntas.map(function (q) { var r = porId[q.id] || {}; return { id: q.id, etiqueta: q.etiqueta, respuesta: r.ok === true ? txt(r.respuesta) : '', ok: r.ok === true, fuente: txt(r.fuente), motivo: txt(r.motivo) }; });
        v.marcTit = pay.titulo || 'Preguntas del aviso';
        v.marcSub = pay.preguntas.length + (pay.preguntas.length === 1 ? ' pregunta leída' : ' preguntas leídas') + ' con el marcador.';
        v.marcCargando = m.estado === 'cargando';
        v.marcHasErr = m.estado === 'error'; v.marcErr = m.error || '';
        v.marcListo = m.estado === 'listo';
        v.marcReintentar = function () { self.reintentarMarcador(); };
        if (v.marcListo) {
          v.marcRows = filasRespuestas(self, 'marc', lista);
          v.marcNota = res.modo === 'solo_copiar' ? 'Este portal no se rellena solo: copia cada respuesta y pégala tú.' : 'Toca «Copiar todo», vuelve al aviso y toca el marcador «Rellenar».';
          var json = JSON.stringify({ modo: txt(res.modo), respuestas: lista.map(function (p) { return { id: p.id, etiqueta: p.etiqueta, respuesta: p.respuesta, ok: p.ok, motivo: p.motivo }; }) });
          var leible = lista.map(function (p, i) { return (i + 1) + '. ' + p.etiqueta + '\n' + (p.ok && p.respuesta ? p.respuesta : '(sin respuesta lista' + (p.motivo ? ': ' + p.motivo : '') + ')'); }).join('\n\n');
          v.marcCopiarTodoTxt = S.copied['marc:todo'] ? 'Copiado' : 'Copiar todo'; v.marcCopiarTodo = function () { self.copy('marc:todo', json); };
          v.marcCopiarTextoTxt = S.copied['marc:txt'] ? 'Copiado' : 'Copiar como texto'; v.marcCopiarTexto = function () { self.copy('marc:txt', leible); };
        }
      }
      return v;
    },
    lockVals: function () {
      var S = this.state, plen = largoFrase(S.phrase), self = this;
      var sinCifrar = !!S.data && !(S.data.cifrado && S.data.cifrado.datos);
      var err = S.err || (S.missing ? 'No se pudieron cargar los datos del mapa. Revisa tu conexión y vuelve a abrir la página.' : '') || (sinCifrar ? 'Estos datos no vienen cifrados: la app v2 los necesita cifrados (esquema 4).' : '');
      return { locked: !S.priv, phrase: S.phrase, onPhrase: function (e) { self.setState({ phrase: e.target.value, err: null }); }, onKey: function (e) { if (e.key === 'Enter') self.abrirFrase(); },
        pwType: S.showPw ? 'text' : 'password', eyeIcon: S.showPw ? 'visibility_off' : 'visibility', toggleEye: function () { self.setState({ showPw: !S.showPw }); },
        lenTxt: plen + (plen >= MIN_FRASE ? ' caracteres' : ' de 16 como mínimo'), lockBd: err ? '#E8798A' : 'rgba(255,255,255,.2)', hasErr: !!err, err: err, abrir: function () { self.abrirFrase(); },
        abrirTxt: S.busy ? 'Abriendo…' : 'Abrir', olvidar: function () { self.olvidar(); self.toast('Olvidé la clave guardada en este teléfono.'); }, lockNow: function () { self.olvidar(); } };
    }
  };
  /** Copia los métodos al componente y los ata a él. */
  function mezclar(host) { Object.keys(METODOS).forEach(function (k) { var f = METODOS[k]; host[k] = typeof f === 'function' ? f.bind(host) : f; }); }
  function estadoInicial() {
    return { tab: 'bandeja', sel: null, edits: {}, save: {}, marcas: {}, open: {}, sheet: null, motivo: null, toast: null, recovered: {}, copied: {}, priv: null, data: null, missing: false,
      phrase: '', err: null, busy: false, showPw: false, tokTxt: '', tokErr: '', tokBusy: false, repCat: '', repTxt: '', repErr: '', repBusy: false, cvBusy: null, cvTick: 0, q: '', fil: 'todas', fp: leerFiltros().portales, fm: leerFiltros().modalidades, fu: leerFiltros().regiones, fj: leerFiltros().jornadas, fpts: leerFiltros().pts, fguard: leerFiltros().guard, guardados: leerGuardados(), fopen: false, eFil: 'todas', eCamb: false, postUrl: null, postMsg: '', tick: 0 };
  }
  function leerMarcasYTab() {
    var marcas = {}, tab = lsGet(LS.tab) || 'bandeja';
    try { marcas = JSON.parse(lsGet(LS.marcas) || '{}') || {}; } catch (e) {}
    if (['hoy', 'mapa', 'bandeja', 'estado', 'busqueda'].indexOf(tab) < 0) tab = 'bandeja';
    var crudo = (lsGet(LS.sel) || '').split('|'), sel = crudo[0] || null, t = Number(crudo[1] || 0), scroll = null;
    if (sel && (!/^[A-Za-z0-9._:-]{1,200}$/.test(sel) || !(t > 0) || Date.now() - t > VISTA_HORAS * 3600e3)) sel = null;   // una oferta abierta hace más de VISTA_HORAS ya no se reabre sola
    lsDel('postV2:kit');                                   // la marca «aviso abierto» ya no existe (30/11: «Postular» y «Ya postulé» siempre a la vista)
    try { var sc = JSON.parse(lsGet(LS.scroll) || 'null'); if (sc && typeof sc.id === 'string' && sc.id === (sel || '') && typeof sc.y === 'number' && sc.y >= 0) scroll = { id: sc.id, y: sc.y }; } catch (e) {}
    return { marcas: marcas, tab: tab, sel: sel, scroll: scroll };
  }

  return { publicadoTxt: publicadoTxt, escalonOk: escalonOk, preguntasRealesDe: preguntasRealesDe, atajoDe: atajoDe, marcadorDeHash: marcadorDeHash, comoResponder: comoResponder, esquemaChrome: esquemaChrome, esquemaSafari: esquemaSafari, iosSinChrome: iosSinChrome, pasaFiltros: pasaFiltros, leerGuardados: leerGuardados, LS_GUARDADOS: LS_GUARDADOS, normalizarFiltros: normalizarFiltros, filtrosVacios: filtrosVacios, nFiltros: nFiltros, regionDe: regionDe, modalidadDe: modalidadDe, jornadaDe: jornadaDe, LS_FILTROS: LS_FILTROS, usdOk: usdOk, msChile: msChile, mezclar: mezclar, estadoInicial: estadoInicial, leerMarcasYTab: leerMarcasYTab, PLACEHOLDER: PLACEHOLDER, REPO_ISSUES: REPO_ISSUES, MOTIVOS: MOTIVOS, ESPERA_MIN: ESPERA_MIN, MIN_FRASE: MIN_FRASE, b64d: b64d, b64e: b64e, cifradoOk: cifradoOk, claveDeFrase: claveDeFrase,
    abrir: abrir, largoFrase: largoFrase, claveGuardada: claveGuardada, guardarClave: guardarClave, olvidarClave: olvidarClave, cifrarBorrador: cifrarBorrador,
    descifrarBorrador: descifrarBorrador, urlV3: urlV3, tokenOk: tokenOk, guardarToken: guardarToken, leerToken: leerToken, issueDeUrl: issueDeUrl, crearIssue: crearIssue,
    issueReporte: issueReporte, reporteDe: reporteDe, abrirCV: abrirCV, CATEGORIAS: CATEGORIAS, MAX_REPORTE: MAX_REPORTE, API_ISSUES: API_ISSUES, LS_TOKEN: LS_TOKEN, esIOS: esIOS, entregarArchivo: entregarArchivo, cifrarTexto: cifrarTexto, descifrarTexto: descifrarTexto, nombrePortal: nombrePortal, clavePortal: clavePortal, construir: construir, filaDeCampo: filaDeCampo, sinPregunta: sinPregunta, enPrueba: enPrueba, montoOk: montoOk,
    fechaTxt: fechaTxt, fechaHora: fechaHora, hora: hora, diasEntre: diasEntre, refOk: refOk, urlOk: urlOk };
});
