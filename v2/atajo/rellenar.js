/* Atajo de iOS · «Ejecutar JavaScript en la página web». Generado por generar.py desde fuente/: no lo edites a mano. */
/* PEGA la variable en la primera línea: reemplaza PEGA_AQUI_LA_VARIABLE (sin tocar las comillas) por el resultado de «Codificar con Base64»
 * aplicado a las respuestas del servidor. Rellena solo lo que tiene ok; nunca envía el formulario. */
var RESPUESTAS = "PEGA_AQUI_LA_VARIABLE";
/* Núcleo compartido del Atajo de iOS y de los marcadores de Chrome: lee los campos VISIBLES de un formulario y los rellena.
 * No hace red, no envía nada y no hace clic en botones: solo lee, escribe valores y marca casillas/radios. Sin token adentro.
 * Reglas de escritura para que el minificador de generar.py no se rompa: punto y coma en cada sentencia, sin comentarios al final de una línea,
 * sin literales de regex que contengan comillas ni dos barras. */
var AT = (function () {
  var TIPOS_OMITIDOS = { password: 1, file: 1, hidden: 1, submit: 1, button: 1, reset: 1, image: 1, search: 1, range: 1, color: 1 };
  var NOMBRES_OMITIDOS = /^(q|s|query|search|keyword|keywords|buscar|busqueda|login|usuario|username|user|password|pass|passwd|contrasena|clave)$/;
  /* F-014 (01/12/2026): Indeed web sí se rellena. F-017 (01/12/2026, Rodrigo): LinkedIn en Safari también (él toca Siguiente y Enviar).
     Queda el mecanismo por si un portal vuelve a prohibirse: hoy ningún host es solo copiar. */
  var SOLO_COPIAR = /(?!)/;
  var MAX_PREGUNTAS = 40;

  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function plano(s) {
    s = norm(s).toLowerCase();
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { }
    return s;
  }
  function recorta(s, n) { s = norm(s); return s.length > n ? s.slice(0, n) : s; }
  function lista(nodos) { return Array.prototype.slice.call(nodos || []); }
  function ventana(doc) { return doc.defaultView || window; }

  function soloCopiar(host) { return SOLO_COPIAR.test(String(host || '').toLowerCase()); }

  function visible(el) {
    var w = ventana(el.ownerDocument), cs;
    if (!el.getClientRects || !el.getClientRects().length) return false;
    try { cs = w.getComputedStyle(el); } catch (e) { return true; }
    return !(cs && (cs.visibility === 'hidden' || cs.visibility === 'collapse'));
  }

  /* ---------- etiquetas ---------- */
  function textoSinControles(nodo) {
    var c = nodo.cloneNode(true);
    lista(c.querySelectorAll('input,select,textarea,button,option,script,style')).forEach(function (x) { if (x.parentNode) x.parentNode.removeChild(x); });
    return norm(c.textContent);
  }
  function limpiaEtiqueta(t) {
    t = norm(t).replace(/\s*\*+\s*$/, '').replace(/^\*+\s*/, '').replace(/\s*\((obligatorio|obligatoria|requerido|requerida)\)\s*$/i, '');
    return recorta(t, 600);
  }
  function raizId(s) { return String(s || '').replace(/[-_][^-_]*$/, ''); }
  function labelFor(el) {
    var doc = el.getRootNode(), ls = lista(doc.querySelectorAll('label')), i, r, cand;
    if (!el.id) return '';
    for (i = 0; i < ls.length; i++) if (ls[i].htmlFor === el.id) return textoSinControles(ls[i]);
    /* 17/12/2026 WOM en Buk: el label de la pregunta apunta a «attempt_519453_answer_text» aunque el campo sea «attempt_519453_answer_file».
       Vale un label cuyo «for» no existe en la página y comparte la raíz del id (todo menos el último tramo), si es uno solo. */
    r = raizId(el.id);
    if (r.length < 6 || !/[0-9]/.test(r) || !doc.getElementById) return '';
    cand = ls.filter(function (l) { return l.htmlFor && l.htmlFor !== el.id && raizId(l.htmlFor) === r && !doc.getElementById(l.htmlFor); });
    return cand.length === 1 ? textoSinControles(cand[0]) : '';
  }
  /* 17/12/2026 WOM en Buk: select2, Chosen, Choices, Tom Select, Selectize y bootstrap-select esconden el <select> original y muestran un
     reemplazo (un span con role=combobox, un buscador, chips). El reemplazo no es una pregunta y su texto es la opción elegida o el
     placeholder, no la etiqueta («Universitaria», «Seleccionar Comuna»). La pregunta es el select original: se lee y se llena ese. */
  var ENVOLTORIO_LISTA = '.select2-container,.select2-dropdown,.chosen-container,.chosen-drop,.selectize-control,.selectize-dropdown,.ts-wrapper,.ts-dropdown,.choices,.bootstrap-select,.ms-parent,.ms-drop';
  function envoltorioLista(el) { return el.closest ? el.closest(ENVOLTORIO_LISTA) : null; }
  function proxyDeLista(el) { return el.tagName !== 'SELECT' && !!envoltorioLista(el); }
  function selectConWidget(el) {
    var w;
    if (el.tagName !== 'SELECT' || el.disabled) return false;
    w = el.nextElementSibling;
    if (w && w.matches && w.matches(ENVOLTORIO_LISTA) && w.getClientRects().length) return true;
    w = envoltorioLista(el);
    return !!w && !!w.getClientRects().length;
  }
  /* 17/12/2026: autocompletar sin select original (react-select, MUI, Headless UI, vue-select): el input es solo el buscador y queda vacío
     aunque haya una opción elegida; lo elegido se muestra al lado. Su etiqueta se busca desde la caja del control, no desde el placeholder. */
  function esBuscadorAutocompletar(el) {
    return el.tagName === 'INPUT' && !proxyDeLista(el) && (/^(list|both)$/.test(el.getAttribute('aria-autocomplete') || '') ||
      /(^|[-_\s])(react-select|vs__search|multiselect__input|choices__input)/.test((el.id || '') + ' ' + (el.getAttribute('class') || '')));
  }
  function cajaAutocompletar(el) {
    var n = el.parentElement, i, caja = null;
    for (i = 0; n && i < 5 && !/^(FORM|BODY|FIELDSET|LABEL)$/.test(n.tagName); i++, n = n.parentElement) {
      if (n.querySelectorAll('input:not([type=hidden]),select,textarea,label,legend,h1,h2,h3,h4,h5,h6').length > 1) break;
      caja = n;
    }
    return caja;
  }
  function elegidoEnAutocompletar(el) {
    var caja = esBuscadorAutocompletar(el) ? cajaAutocompletar(el) : null, c, ph = String(el.getAttribute('aria-describedby') || '').split(/\s+/);
    if (!caja) return '';
    c = caja.cloneNode(true);
    lista(c.querySelectorAll('input,select,textarea,button,script,style,svg,[role=listbox],[role=option],[aria-live],[class*=placeholder],[class*=Placeholder],[class*=a11y],[class*=menu],[id]')).forEach(function (x) {
      if (x.id && ph.indexOf(x.id) < 0 && !/placeholder|a11y|live|menu|listbox/i.test(x.id)) return;
      if (x.parentNode) x.parentNode.removeChild(x);
    });
    return norm(c.textContent);
  }
  function labelEnvolvente(el) {
    var l = el.closest ? el.closest('label') : null;
    return l ? textoSinControles(l) : '';
  }
  function porIds(el, ids) {
    var doc = el.getRootNode();
    return norm(String(ids || '').split(/\s+/).map(function (id) { var n = id ? doc.getElementById(id) : null; return n ? textoSinControles(n) : ''; }).join(' '));
  }
  function tieneControles(n) { return !!(n.querySelector && n.querySelector('input,select,textarea')) || /^(input|select|textarea|button|script|style)$/i.test(n.tagName); }
  // 08/12 FinderHR: el editor de texto enriquecido (Quill) trae su barra de formato entre la etiqueta y el campo; la barra no es la etiqueta ni la tapa.
  /* 09/12/2026 FinderHR: el textarea oculto (d-none) que guarda el valor de Quill va entre la pregunta y el editor; un control oculto no es
     «otro campo» y no corta la búsqueda de la pregunta. */
  function esOculto(n) { return /^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) && (n.type === 'hidden' || !visible(n)); }
  function tieneControlesVisibles(n) {
    var cs;
    if (esOculto(n) || !tieneControles(n)) return false;
    cs = n.querySelectorAll ? lista(n.querySelectorAll('input,select,textarea')) : [];
    return !cs.length || cs.some(function (c) { return !esOculto(c); });
  }
  function esBarra(n) { return n.nodeType === 1 && (n.getAttribute('role') === 'toolbar' || /(^|\s)(ql-toolbar|tox-toolbar|ck-toolbar|toolbar)(\s|$)/.test(n.getAttribute('class') || '')); }
  function labelAjeno(p, el) {
    var t = p.htmlFor ? el.getRootNode().getElementById(p.htmlFor) : null;
    return !!t && t !== el && !(t.type === 'hidden' || (t.tagName === 'TEXTAREA' && !visible(t)));
  }
  function textoPrevio(el) {
    var n = el, pasos = 0, p, t, hijos, i, acum;
    while (n && n.nodeType === 1 && pasos < 6) {
      p = n.previousElementSibling;
      while (p) {
        if (esBarra(p)) { p = p.previousElementSibling; continue; }
        if (esOculto(p)) { p = p.previousElementSibling; continue; }
        if (tieneControlesVisibles(p) || (p.tagName === 'LABEL' && labelAjeno(p, el))) return '';
        t = norm(p.textContent);
        if (t && t.length <= 400) return t;
        p = p.previousElementSibling;
      }
      n = n.parentElement;
      if (n) {
        acum = '';
        hijos = lista(n.childNodes);
        for (i = 0; i < hijos.length; i++) { if (hijos[i].nodeType === 3) acum += ' ' + hijos[i].nodeValue; }
        acum = norm(acum);
        if (acum && acum.length <= 400) return acum;
      }
      pasos++;
    }
    return '';
  }
  /* 09/12/2026 FinderHR: la pregunta puede quedar muchos niveles arriba del editor (la estructura real anida más que textoPrevio). Se toma el
     último texto visible ANTES del campo en el orden del documento, saltando barras de formato, botones y lo oculto; si antes aparece otro
     control, no hay etiqueta (sería la de otro campo). */
  function textoAnterior(el) {
    var doc = el.ownerDocument, raiz = el.closest ? (el.closest('form') || doc.body) : doc.body, w, n, p, t, vistos = 0;
    if (!raiz || !doc.createTreeWalker) return '';
    w = doc.createTreeWalker(raiz, 5, null);
    w.currentNode = el;
    while ((n = w.previousNode()) && vistos < 400) {
      vistos += 1;
      if (n.nodeType === 1) {
        if (n.contains(el)) continue;
        if (/^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) && !esOculto(n) && !n.closest('.ql-tooltip')) return '';
        if (n.isContentEditable && n.getAttribute('tabindex') !== '-1' && !/(^|\s)ql-clipboard(\s|$)/.test(n.getAttribute('class') || '')) return '';
        continue;
      }
      p = n.parentElement;
      if (!p || p.closest('input,select,textarea,button,script,style,svg,[aria-hidden=true],[role=toolbar],.ql-toolbar,.tox-toolbar,.ck-toolbar,.ql-tooltip,.ql-clipboard')) continue;
      t = norm(n.nodeValue);
      if (!t || /^[*:]$/.test(t)) continue;
      if (!visible(p)) continue;
      t = norm(p.textContent);
      if (t.length > 300) t = norm(n.nodeValue);
      if (/[a-záéíóúñ]{2}/i.test(t)) return t.length <= 300 ? t : t.slice(0, 300);
    }
    return '';
  }
  function etiquetaDe(el) {
    var t = labelFor(el) || labelEnvolvente(el), fs, lg, base = (esBuscadorAutocompletar(el) && cajaAutocompletar(el)) || el;
    if (!t && el.getAttribute('aria-labelledby')) t = porIds(el, el.getAttribute('aria-labelledby'));
    if (!t) t = norm(el.getAttribute('aria-label'));
    if (!t) {
      fs = el.closest ? el.closest('fieldset') : null;
      lg = fs ? fs.querySelector('legend') : null;
      if (lg && fs.querySelectorAll('input:not([type=radio]):not([type=checkbox]):not([type=hidden]),select,textarea').length === 1) t = textoSinControles(lg);
    }
    if (!t) t = textoPrevio(base);
    if (!t) t = textoAnterior(base);
    if (!t) t = norm(el.getAttribute('placeholder'));
    if (!t) t = norm(el.getAttribute('title'));
    if (!t && el.tagName === 'SELECT' && el.options.length && !el.options[0].value && /[a-z]{3}/i.test(el.options[0].text)) t = norm(el.options[0].text);
    if (!t) t = norm(el.getAttribute('autocomplete') || el.name || el.id);
    return t;
  }
  function etiquetaGrupo(contenedor, primero) {
    var t = '', lg, g;
    if (contenedor) {
      lg = contenedor.tagName === 'FIELDSET' ? contenedor.querySelector('legend') : null;
      if (lg) t = textoSinControles(lg);
      if (!t && contenedor.getAttribute) {
        if (contenedor.getAttribute('aria-labelledby')) t = porIds(contenedor, contenedor.getAttribute('aria-labelledby'));
        if (!t) t = norm(contenedor.getAttribute('aria-label'));
      }
    }
    if (!t) {
      g = primero.closest ? primero.closest('[role=radiogroup],[role=group]') : null;
      if (g && g !== contenedor) t = porIds(g, g.getAttribute('aria-labelledby')) || norm(g.getAttribute('aria-label'));
    }
    if (!t) t = labelDelGrupo(primero);
    if (!t) t = textoPrevio(contenedor || primero.closest('label') || primero);
    return t;
  }
  // 05/12 Selenios (Kavak): la pregunta va en <label for="root_x"> y los radios tienen name="root_x", id="root_x-true"/"root_x-false".
  // Ese label no apunta a ningún id existente: es la etiqueta del grupo.
  function labelDelGrupo(primero) {
    var doc = primero.getRootNode(), ls = lista(doc.querySelectorAll('label[for]')), i, f;
    for (i = 0; i < ls.length; i++) {
      f = ls[i].htmlFor;
      if (!f || ls[i].contains(primero)) continue;
      if (f === primero.name || (primero.id && primero.id.indexOf(f) === 0 && /^[-_]/.test(primero.id.slice(f.length)))) {
        if (!doc.getElementById || !doc.getElementById(f) || doc.getElementById(f) === primero) return textoSinControles(ls[i]);
      }
    }
    return '';
  }
  function etiquetaOpcion(el) {
    var t = labelFor(el) || labelEnvolvente(el) || norm(el.getAttribute('aria-label')), s;
    if (!t) {
      s = el.nextSibling;
      while (s && !norm(s.nodeType === 3 ? s.nodeValue : s.textContent)) s = s.nextSibling;
      if (s) t = norm(s.nodeType === 3 ? s.nodeValue : (tieneControles(s) ? '' : s.textContent));
    }
    if (!t) t = norm(el.value);
    return recorta(t, 200);
  }

  /* ---------- qué campos cuentan ---------- */
  function enZonaAjena(el) {
    var f = el.form, pw;
    if (el.closest && el.closest('[role=search],nav,[role=navigation]')) return true;
    if (f) {
      if (/search|buscar/i.test(f.getAttribute('action') || '')) return true;
      pw = f.querySelector('input[type=password]');
      if (pw && visible(pw)) return true;
    }
    return false;
  }
  function visibleVinculada(el) {
    var l = (el.closest && el.closest('label')) || null, doc = el.ownerDocument, ls, i;
    if (!l && el.id) {
      ls = lista(doc.getElementsByTagName('label'));
      for (i = 0; i < ls.length; i++) if (ls[i].htmlFor === el.id) { l = ls[i]; break; }
    }
    return !!l && visible(l);
  }
  // La zona del portapapeles de Quill y los editables con tabindex=-1 no son campos que la persona llene.
  function internoDeEditor(el) {
    if (!el.hasAttribute || !el.hasAttribute('contenteditable')) return false;
    return el.getAttribute('tabindex') === '-1' || /(^|\s)ql-clipboard(\s|$)/.test(el.getAttribute('class') || '') || !!(el.closest && el.closest('[aria-hidden=true]'));
  }
  function util(el) {
    var tag = el.tagName.toLowerCase(), t, ac, nom;
    if (el.disabled) return false;
    if (tag === 'input') {
      t = String(el.type || 'text').toLowerCase();
      if (TIPOS_OMITIDOS[t]) return false;
      if (el.readOnly && t !== 'checkbox' && t !== 'radio' && !/fecha|date/.test(plano(etiquetaDe(el)))) return false;
    }
    ac = String(el.getAttribute('autocomplete') || '').toLowerCase();
    if (/(^|\s)(username|current-password|new-password|one-time-code)/.test(ac)) return false;
    nom = plano(el.getAttribute('name') || '');
    if (NOMBRES_OMITIDOS.test(nom) || NOMBRES_OMITIDOS.test(plano(el.id || ''))) return false;
    if (internoDeEditor(el)) return false;
    if (proxyDeLista(el)) return false;
    if (enZonaAjena(el)) return false;
    if (/crear alerta|job alert|newsletter|suscrib|filtrar ofertas|buscar empleo/.test(plano(etiquetaDe(el) + ' ' + el.name + ' ' + el.id))) return false;
    return visible(el) || selectConWidget(el) || (/^(radio|checkbox)$/.test(String(el.type)) && visibleVinculada(el));
  }

  function limpioId(s) { return String(s || '').replace(/[^A-Za-z0-9_.:-]/g, '_').slice(0, 30); }

  /* ---------- enumerar campos (en el orden del documento, con iframes del mismo origen) ---------- */
  function documentos(doc, hoja, nivel) {
    var marcos, i, d;
    hoja.push(doc);
    if (nivel >= 2) return hoja;
    marcos = lista(doc.querySelectorAll('iframe,frame'));
    for (i = 0; i < marcos.length; i++) {
      try {
        d = marcos[i].contentDocument;
        if (d && d.body && visible(marcos[i])) documentos(d, hoja, nivel + 1);
      } catch (e) { }
    }
    return hoja;
  }
  function raices(doc) {
    var out = [];
    function visita(r) { out.push(r); lista(r.querySelectorAll('*')).forEach(function (e) { if (e.shadowRoot) visita(e.shadowRoot); }); }
    documentos(doc, [], 0).forEach(visita);
    return out;
  }
  function formato(el) {
    var f = {};
    ['pattern', 'maxlength', 'min', 'max', 'inputmode', 'placeholder', 'type'].forEach(function (k) { var v = el.getAttribute(k); if (v !== null) f[k] = recorta(v, 300); });
    f.type = el.type || (el.isContentEditable ? 'contenteditable' : el.getAttribute('role') || el.tagName.toLowerCase());
    return f;
  }
  function campoSimple(d, el, k, tag) {
    var crudo = etiquetaDe(el), et = limpiaEtiqueta(crudo), tp = String(el.type || '').toLowerCase(), reg;
    if (!et) return null;
    reg = { doc: el.ownerDocument, formato: formato(el), els: [el], etiqueta: et, requerido: !!(el.required || el.getAttribute('aria-required') === 'true' || /\*/.test(crudo)),
      opciones: [], max: (el.maxLength > 0 && el.maxLength < 100000) ? el.maxLength : null, base: el.id ? 'i_' + limpioId(el.id) : el.name ? 'n_' + limpioId(el.name) : 'x' + k };
    if (tag === 'select') {
      reg.tipo = el.multiple ? 'casillas' : 'seleccion';
      reg.nodos = [];
      lista(el.options).forEach(function (o) {
        var tx = norm(o.text);
        if (!tx || (o.value === '' && !el.multiple) || /^(selecciona|seleccione|elige|elija|escoge|escoja|select|choose|-{2,})/i.test(tx)) return;
        if (reg.opciones.length < 60) reg.opciones.push(recorta(tx, 200));
        reg.nodos.push(o);
      });
    } else if (el.getAttribute('role') === 'combobox' || el.getAttribute('role') === 'listbox') {
      reg.tipo = 'seleccion';
      var root = el.getRootNode(), ids = el.getAttribute('aria-controls') || el.getAttribute('aria-owns'), box = ids ? root.getElementById(ids) : el;
      reg.nodos = box ? lista(box.querySelectorAll('[role=option]')) : [];
      reg.opciones = reg.nodos.map(function (n) { return norm(n.textContent); }).filter(function (t) { return t && !/^(seleccione|selecciona|choose|select)/i.test(t); });
    } else if (tp === 'number' || /^(numeric|decimal)$/.test(String(el.getAttribute('inputmode') || ''))) reg.tipo = 'numero';
    else reg.tipo = 'texto';
    return reg;
  }
  function campoGrupo(d, gr) {
    var el0 = gr.els[0], suelta = gr.tipo === 'checkbox' && gr.els.length === 1 && !gr.cont, et;
    et = suelta ? limpiaEtiqueta(etiquetaOpcion(el0)) : limpiaEtiqueta(etiquetaGrupo(gr.cont, el0));
    if (!et) return null;
    return { doc: d, els: gr.els, etiqueta: et, tipo: gr.tipo === 'radio' ? 'radio' : 'casillas',
      requerido: gr.els.some(function (x) { return !!x.required || x.getAttribute('aria-required') === 'true'; }),
      opciones: gr.els.map(etiquetaOpcion).filter(Boolean).slice(0, 60), max: null,
      base: (gr.tipo === 'radio' ? 'r_' : 'c_') + limpioId(el0.name || el0.id || 'x' + gr.k) };
  }
  function campos(doc) {
    var docs = raices(doc), salida = [], usados = {};
    function unico(base) {
      var id = base, n = 2;
      while (usados[id]) { id = base.slice(0, 34) + '_' + n; n++; }
      usados[id] = 1;
      return id;
    }
    docs.forEach(function (d, di) {
      var pref = di > 0 ? 'f' + di + '_' : '', fusion = [], grupos = {}, formas = lista(d.forms || []);
      lista(d.querySelectorAll('textarea,input,select,[role=combobox],[role=listbox],[contenteditable=true]')).forEach(function (el, k) {
        var tag = el.tagName.toLowerCase(), tipo = String(el.type || '').toLowerCase(), clave, cont, g;
        if (el.getAttribute('role') === 'listbox' && el.id && lista(d.querySelectorAll('[role=combobox]')).some(function (c) { return c.getAttribute('aria-controls') === el.id || c.getAttribute('aria-owns') === el.id; })) return;
        if (!util(el)) return;
        if (tipo === 'radio' || tipo === 'checkbox') {
          cont = el.closest ? el.closest('fieldset,[role=radiogroup],[role=group]') : null;
          if (tipo === 'radio') clave = 'r|' + (el.name ? el.name + '|' + formas.indexOf(el.form) : 'k' + k);
          else clave = 'c|' + (cont ? 'c' + lista(d.querySelectorAll(cont.tagName)).indexOf(cont) : (el.name ? 'n' + el.name : 'k' + k));
          g = grupos[clave];
          if (!g) { g = grupos[clave] = { tipo: tipo, els: [], cont: cont, k: k }; fusion.push({ k: k, grupo: g }); }
          g.els.push(el);
          return;
        }
        fusion.push({ k: k, el: el, tag: tag });
      });
      fusion.forEach(function (f) {
        var reg = f.grupo ? campoGrupo(d, f.grupo) : campoSimple(d, f.el, f.k, f.tag);
        if (!reg) return;
        reg.id = unico(pref + reg.base);
        salida.push(reg);
      });
    });
    return salida;
  }

  /* 01/12/2026: el campo para subir el CV (suele estar oculto tras un botón). Acepta PDF o no dice qué acepta. */
  function campoArchivo(doc) {
    var docs = raices(doc), i, j, ins, el, acepta, et;
    for (i = 0; i < docs.length; i++) {
      ins = lista(docs[i].querySelectorAll('input[type=file]'));
      for (j = 0; j < ins.length; j++) {
        el = ins[j];
        acepta = String(el.getAttribute('accept') || '').toLowerCase();
        et = plano(etiquetaDe(el) + ' ' + el.name + ' ' + el.id);
        if (/carta|cover|letter|certificado|foto|portfolio/.test(et) || !/cv|curricul|resume/.test(et)) continue;
        if (el.disabled) continue;
        if (!acepta || acepta.indexOf('pdf') >= 0 || acepta.indexOf('application') >= 0 || acepta.indexOf('*') >= 0) return el;
      }
    }
    return null;
  }
  /* F-017 (01/12/2026): el aviso que se ve en la página (cargo, empresa y descripción) para que el agente estudie el cargo antes de responder.
     Primero el JobPosting de schema.org (lo traen Indeed, LinkedIn, Trabajando y muchos sitios de empresas); si no, el texto visible principal. */
  var MAX_TEXTO_AVISO = 12000;
  function textoDeHtml(doc, html) {
    var d;
    if (!html) return '';
    try { d = new (ventana(doc).DOMParser)().parseFromString(String(html), 'text/html'); } catch (e) { return norm(String(html).replace(/<[^>]*>/g, ' ')); }
    return norm(d.body ? d.body.textContent : '');
  }
  function nombreDe(x) { return typeof x === 'string' ? x : (x && typeof x === 'object' ? String(x.name || '') : ''); }
  function avisoDe(doc) {
    var r = { titulo: '', empresa: '', texto: '' }, nodos = lista(doc.querySelectorAll('script[type="application/ld+json"]')), i, j, k, xs, x, raiz;
    for (i = 0; i < nodos.length && !r.texto; i++) {
      try { j = JSON.parse(nodos[i].textContent || ''); } catch (e) { continue; }
      xs = Array.isArray(j) ? j : (j && Array.isArray(j['@graph']) ? j['@graph'] : [j]);
      for (k = 0; k < xs.length; k++) {
        x = xs[k];
        if (x && (x['@type'] === 'JobPosting' || (Array.isArray(x['@type']) && x['@type'].indexOf('JobPosting') >= 0))) {
          r.titulo = recorta(x.title, 160);
          r.empresa = recorta(nombreDe(x.hiringOrganization), 120);
          r.texto = recorta(textoDeHtml(doc, x.description), MAX_TEXTO_AVISO);
          break;
        }
      }
    }
    if (r.texto.length < 300) {
      raiz = doc.querySelector('main, article, [role=main]') || doc.body;
      r.texto = recorta(raiz ? (raiz.innerText || raiz.textContent || '') : '', MAX_TEXTO_AVISO);
    }
    return r;
  }
  function leer(doc) {
    var ps = campos(doc).slice(0, MAX_PREGUNTAS).map(function (c) {
      return { id: c.id, etiqueta: c.etiqueta, tipo: c.tipo, opciones: c.opciones, max: c.max, requerido: c.requerido, formato: c.formato || {} };
    }), av;
    try { av = avisoDe(doc); } catch (e) { av = { titulo: '', empresa: '', texto: '' }; }
    var archivos = [];
    raices(doc).forEach(function (root) { lista(root.querySelectorAll('input[type=file]')).forEach(function (el) { if (!el.disabled) archivos.push({ etiqueta: etiquetaDe(el) || el.name || 'Archivo', tipo: 'archivo', destino: el === campoArchivo(doc) ? 'cv' : /carta|cover|letter/.test(plano(etiquetaDe(el) + ' ' + el.name + ' ' + el.id)) ? 'carta' : 'otro', requerido: !!el.required, formato: formato(el), accept: el.accept || '' }); }); });
    return { url: String(ventana(doc).location.href).split('#')[0], titulo: recorta(doc.title, 160), preguntas: ps, archivos: archivos, archivo: !!campoArchivo(doc), aviso: av };
  }
  /* Adjunta el CV que mandó el servidor ({nombre, b64}) al campo de archivo. Devuelve el nombre si quedó puesto; si no, vacío. */
  function adjuntar(doc, cv) {
    return ponerArchivo(campoArchivo(doc), cv);
  }
  /* 17/12/2026 (caso WOM en Buk): el campo de archivo que pide el título («Certificado de Título», «Título profesional»). Nunca el del CV,
     la carta, la foto ni los antecedentes. Lo mismo que pide_certificado_titulo() del servidor. */
  function pideTitulo(el) {
    var et = plano(etiquetaDe(el) + ' ' + (el.name || '') + ' ' + (el.id || '')).replace(/[^a-z0-9 ]/g, ' ');
    return /\b(titulo|titulacion|titulado|diploma)\b|grado academico|certificado de estudios superiores/.test(et) &&
      !/\b(cv|curriculum|curriculo|curricular|resume|carta|cover|letter|foto|fotografia|antecedentes|cedula|carnet|identidad|portafolio|portfolio|licencia|afp|salud|isapre|fonasa|nacimiento|residencia|cargo|puesto|oferta|aviso)\b/.test(et);
  }
  function camposTitulo(doc) {
    var cv = campoArchivo(doc), out = [];
    raices(doc).forEach(function (root) { lista(root.querySelectorAll('input[type=file]')).forEach(function (el) { if (el !== cv && !el.disabled && pideTitulo(el)) out.push(el); }); });
    return out;
  }
  /* Adjunta el certificado de título ({nombre, b64} del servidor) en cada campo que lo pide. Devuelve el nombre si quedó en alguno. */
  function adjuntarCertificado(doc, cert) {
    var puesto = '';
    if (!cert) return '';
    camposTitulo(doc).forEach(function (el) { puesto = ponerArchivo(el, cert) || puesto; });
    return puesto;
  }
  function ponerArchivo(el, cv) {
    var w, bin, arr, i, f, dt;
    if (!el || !cv || !cv.b64 || !cv.nombre) return '';
    if (el.files && el.files.length) return '';
    w = ventana(el.ownerDocument);
    try {
      bin = w.atob(String(cv.b64));
      arr = new w.Uint8Array(bin.length);
      for (i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      if (arr.length > 5 * 1024 * 1024) return '';
      f = new w.File([arr], String(cv.nombre), { type: 'application/pdf' });
      dt = new w.DataTransfer();
      dt.items.add(f);
      el.files = dt.files;
      evento(el, 'input');
      evento(el, 'change');
      return el.files && el.files.length ? String(cv.nombre) : '';
    } catch (e) {
      return '';
    }
  }

  /* ---------- rellenar ---------- */
  function evento(el, tipo) {
    var w = ventana(el.ownerDocument), e;
    try {
      if (tipo === 'input') e = new w.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText' });
      else if (tipo === 'blur') e = new w.FocusEvent('blur', { bubbles: false });
      else if (tipo === 'focusout') e = new w.FocusEvent('focusout', { bubbles: true });
      else e = new w.Event(tipo, { bubbles: true });
    } catch (x) {
      e = el.ownerDocument.createEvent('Event');
      e.initEvent(tipo, tipo !== 'blur', true);
    }
    el.dispatchEvent(e);
  }
  function setterNativo(el, v) {
    var w = ventana(el.ownerDocument), tag = el.tagName;
    var proto = tag === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : tag === 'SELECT' ? w.HTMLSelectElement.prototype : w.HTMLInputElement.prototype;
    if (el.isContentEditable) {
      // Como si se tecleara: Quill y otros editores escuchan la edición nativa y sincronizan su campo oculto. Si el navegador no lo permite, texto directo.
      try {
        var doc = el.ownerDocument, sel = w.getSelection(), r = doc.createRange();
        r.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(r);
        if (doc.execCommand('insertText', false, v) && norm(el.textContent) === norm(v)) return;
      } catch (e) { }
      el.textContent = v; return;
    }
    var d = Object.getOwnPropertyDescriptor(proto, 'value');
    if (d && d.set) d.set.call(el, v); else el.value = v;
  }
  function escribir(el, v) {
    try { el.focus(); } catch (e) { }
    setterNativo(el, v);
    evento(el, 'input');
    evento(el, 'change');
    evento(el, 'blur');
    evento(el, 'focusout');
  }
  function mismoValor(el, v) {
    if (el.type === 'number') return Number(el.value) === Number(String(v).replace(',', '.')) || el.value === String(v);
    return norm(el.isContentEditable ? el.textContent : el.value) === norm(v);
  }
  function elegirOpcion(opciones, texto) {
    var t = plano(texto), i, o;
    if (!t || /^(seleccione|selecciona|choose|select)/.test(t)) return null;
    for (i = 0; i < opciones.length; i++) if (plano(opciones[i].text) === t) return opciones[i];
    for (i = 0; i < opciones.length; i++) if (plano(opciones[i].value) === t) return opciones[i];
    for (i = 0; i < opciones.length; i++) {
      o = plano(opciones[i].text);
      if (o && (o.indexOf(t) === 0 || t.indexOf(o) === 0)) return opciones[i];
    }
    return null;
  }
  /* 17/12/2026: autocompletar sin select original. Se escribe la respuesta en el buscador (sin salir del campo, para que la lista no se
     cierre) y, cuando el formulario muestra las opciones, se elige la que coincide. Si no aparece ninguna, queda pendiente. */
  function opcionVisible(el, texto) {
    var t = plano(texto), ops = lista(el.ownerDocument.querySelectorAll('[role=option]')).filter(function (op) { return visible(op) && !(op.tagName === 'BUTTON' && op.type !== 'button'); }), i;
    for (i = 0; i < ops.length; i++) if (plano(ops[i].textContent) === t) return ops[i];
    for (i = 0; i < ops.length; i++) if (plano(ops[i].textContent).indexOf(t) === 0) return ops[i];
    return null;
  }
  function buscarYElegir(el, texto) {
    var elegida = null;
    if (elegidoEnAutocompletar(el) && plano(elegidoEnAutocompletar(el)) === plano(texto)) return function () { return true; };
    try { el.focus(); } catch (e) { }
    setterNativo(el, texto);
    evento(el, 'input');
    return function () {
      if (!elegida) { elegida = opcionVisible(el, texto); if (elegida) elegida.click(); }
      return plano(elegidoEnAutocompletar(el)) === plano(texto) || plano(elegidoEnAutocompletar(el)).indexOf(plano(texto)) === 0;
    };
  }
  /* 17/12/2026 (caso WOM en Buk): un select2 que trae las opciones por ajax al escribir (el select solo tiene el texto de ayuda). Abre la
     lista como el mouse, escribe en su buscador y elige el resultado que calza. Lento: rellenar espera hasta ~6 s a que llegue. */
  /* Solo mousedown, mouseenter y mouseup (nunca un clic, que es lo que envía un formulario) y solo dentro de un select2. */
  function mouse(el, tipo) {
    var w = ventana(el.ownerDocument), Raton = w.MouseEvent;
    if (!/^(mousedown|mouseenter|mouseup)$/.test(tipo) || !el.closest || !el.closest('.select2-container')) return;
    try { el.dispatchEvent(new Raton(tipo, { bubbles: true, cancelable: true, view: w })); } catch (e) { }
  }
  function resultadoLista(doc, texto) {
    var t = plano(texto), ops = lista(doc.querySelectorAll('.select2-container--open .select2-results__option, .select2-dropdown .select2-results__option')).filter(function (op) {
      return visible(op) && !/loading-results|select2-results__message/.test(op.className) && op.getAttribute('aria-disabled') !== 'true';
    }), i;
    for (i = 0; i < ops.length; i++) if (plano(ops[i].textContent) === t) return ops[i];
    for (i = 0; i < ops.length; i++) if (plano(ops[i].textContent).indexOf(t) === 0) return ops[i];
    return null;
  }
  function buscarEnLista(el, texto) {
    var doc = el.ownerDocument, cont = (el.nextElementSibling && el.nextElementSibling.matches && el.nextElementSibling.matches('.select2-container') ? el.nextElementSibling : null) || envoltorioLista(el);
    var caja = cont && cont.querySelector('.select2-selection'), buscador, elegida = null, intentos = 0, listo;
    if (!caja) return null;
    listo = function () { return el.selectedIndex >= 0 && !!el.value && plano(el.options[el.selectedIndex].text).indexOf(plano(texto)) === 0; };
    if (listo()) return function () { return true; };
    mouse(caja, 'mousedown'); mouse(caja, 'mouseup');
    buscador = doc.querySelector('.select2-container--open .select2-search__field') || cont.querySelector('.select2-search__field');
    if (buscador) {
      try { buscador.focus(); } catch (e) { }
      setterNativo(buscador, texto);
      evento(buscador, 'input');
      try { buscador.dispatchEvent(new (ventana(doc).KeyboardEvent)('keyup', { bubbles: true, key: 'n' })); } catch (e) { }
    }
    var check = function () {
      if (listo()) return true;
      if (!elegida && intentos++ < 40) {
        elegida = resultadoLista(doc, texto);
        if (elegida) { mouse(elegida, 'mouseenter'); mouse(elegida, 'mousedown'); mouse(elegida, 'mouseup'); }
      }
      return listo();
    };
    check.lento = true;
    return check;
  }
  function pintar(el) {
    var d = el;
    if (/^(radio|checkbox)$/.test(String(el.type))) d = el.closest('label') || el.parentElement || el;
    d.style.outline = '2px solid rgba(46,160,67,.55)';
    d.style.outlineOffset = '1px';
  }
  function respuestasDe(R) {
    var s;
    if (typeof R === 'string') {
      s = R.trim();
      if (s.charAt(0) !== '{' && s.charAt(0) !== '[') {
        try { s = decodeURIComponent(escape(atob(s))); } catch (e) { return null; }
      }
      try { R = JSON.parse(s); } catch (e2) { return null; }
    }
    if (Array.isArray(R)) R = { respuestas: R };
    return R && Array.isArray(R.respuestas) ? R : null;
  }
  function soloDigitos(f) {
    return f.inputmode === 'numeric' || /^(?:\[0-9\]|\\d)(?:[+*]|\{[0-9]+(?:,[0-9]*)?\})?$/.test(f.pattern || '');
  }
  function valorFormato(reg, texto, alternativo) {
    var el = reg.els[0], f = reg.formato || {}, t = String(texto), m;
    if (/fecha|date/.test(plano(reg.etiqueta)) || f.type === 'date') {
      m = t.match(/^(\d{4})[-/.](\d{2})[-/.](\d{2})$/);
      if (!m) { var n = t.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/); if (n) m = [t, n[3], n[2], n[1]]; }
      if (m && alternativo && f.type !== 'date') return m[1] + '-' + m[2] + '-' + m[3];
      if (m) return f.type === 'date' || /yyyy|aaaa/.test(plano(f.placeholder).slice(0, 4)) ? m[1] + '-' + m[2] + '-' + m[3] : m[3] + (f.placeholder && f.placeholder.indexOf('-') >= 0 ? '-' : '/') + m[2] + (f.placeholder && f.placeholder.indexOf('-') >= 0 ? '-' : '/') + m[1];
    }
    if (/rut|run|documento/.test(plano(reg.etiqueta)) && alternativo) return t.replace(/[.\s]/g, '');
    if (soloDigitos(f) || (alternativo && reg.tipo === 'numero')) {
      if (/telefono|celular|rut|run|documento/.test(plano(reg.etiqueta))) return t.replace(/[.\s+()-]/g, '');
      return /^[+-]?[0-9]{1,3}(?:[.\s][0-9]{3})+$/.test(t) ? t.replace(/[.\s]/g, '') : t.replace(/\s/g, '').replace(/^\+/, '');
    }
    return t;
  }
  function problema(reg) {
    var el = reg.els[0], vacio, msg = '';
    if (reg.tipo === 'radio' || reg.tipo === 'casillas') vacio = !reg.els.some(function (e) { return e.checked; });
    else vacio = !norm(el.isContentEditable ? el.textContent : el.value || el.getAttribute('aria-valuetext') || elegidoEnAutocompletar(el));
    if (el.readOnly) return 'calendario de solo lectura: complétalo tú';
    if (reg.requerido && vacio) return 'campo requerido vacío';
    reg.els.forEach(function (e) {
      if (e.getAttribute('aria-invalid') === 'true' || (e.validity && !e.validity.valid)) msg = 'el formulario rechaza el formato';
      var ids = e.getAttribute('aria-errormessage') || e.getAttribute('aria-describedby');
      if (ids) String(ids).split(/\s+/).forEach(function (id) { var n = e.getRootNode().getElementById(id); if (n && visible(n) && /error|invalid|solo acepta|hasta \d|obligatorio/i.test(n.textContent)) msg = recorta(n.textContent, 100); });
      var cont = e.parentElement;
      if (cont) lista(cont.querySelectorAll('[role=alert],.field-error,.error-message')).forEach(function (n) { if (visible(n) && norm(n.textContent)) msg = recorta(n.textContent, 100); });
    });
    return msg;
  }
  function aplicar(reg, texto) {
    var el = reg.els[0], op, partes, i, pos, t, o, unico, sino;
    if (reg.tipo === 'texto' || reg.tipo === 'numero') {
      if (el.readOnly) return null;
      texto = valorFormato(reg, texto, false);
      escribir(el, texto);
      return function () { return mismoValor(el, texto); };
    }
    if (reg.tipo === 'seleccion') {
      if (el.getAttribute('role') === 'combobox' || el.getAttribute('role') === 'listbox') {
        op = (reg.nodos || []).filter(function (n) { return plano(n.textContent) === plano(texto); })[0];
        if (/^(seleccione|selecciona|choose|select)/.test(plano(texto))) return null;
        if (!op && esBuscadorAutocompletar(el)) return buscarYElegir(el, texto);
        if (!op) return null;
        if (op.tagName === 'BUTTON' && op.type !== 'button') return null;
        op.click();
        return function () { return op.getAttribute('aria-selected') === 'true' || plano(el.value || el.getAttribute('aria-valuetext') || el.textContent) === plano(texto); };
      }
      op = elegirOpcion(reg.nodos || [], texto);
      if (!op && selectConWidget(el)) return buscarEnLista(el, texto);
      if (!op) return null;
      escribir(el, op.value);
      return function () { return el.selectedIndex >= 0 && el.options[el.selectedIndex] === op; };
    }
    if (reg.tipo === 'radio') {
      pos = -1;
      t = plano(texto);
      for (i = 0; i < reg.els.length; i++) if (plano(etiquetaOpcion(reg.els[i])) === t) { pos = i; break; }
      if (pos < 0) {
        for (i = 0; i < reg.els.length; i++) {
          o = plano(etiquetaOpcion(reg.els[i]));
          if (o && (o.indexOf(t) === 0 || t.indexOf(o) === 0)) { pos = i; break; }
        }
      }
      if (pos < 0) return null;
      if (!reg.els[pos].checked) reg.els[pos].click();
      return function () { return reg.els[pos].checked; };
    }
    partes = String(texto).split('|').map(plano).filter(Boolean);
    if (reg.nodos) {
      reg.nodos.forEach(function (n) { n.selected = partes.indexOf(plano(n.text)) >= 0; });
      evento(el, 'input');
      evento(el, 'change');
      return function () { return true; };
    }
    unico = reg.els.length === 1;
    sino = /^(si|true|marcar|marcado|1|yes|acepto)$/.test(plano(texto));
    reg.els.forEach(function (c) {
      var quiere = partes.indexOf(plano(etiquetaOpcion(c))) >= 0 || (unico && sino);
      if (c.checked !== quiere) c.click();
    });
    return function () { return true; };
  }
  /** Rellena lo que trae `R` (objeto, JSON o base64 de JSON) y llama a `listo(resultado)` tras una pausa corta para que el formulario asiente los valores. */
  function rellenar(doc, R, listo) {
    var w = ventana(doc), datos = respuestasDe(R), regs, porId = {}, hechos = [], fallos = [], cvPuesto = '', certPuesto = '', esperas = 0;
    if (soloCopiar(w.location.hostname) || (datos && datos.modo === 'solo_copiar')) {
      listo({ modo: 'solo_copiar', llenadas: 0, total: 0, no_llenadas: [], aviso: 'Este portal no se rellena: copia las respuestas desde la app.' });
      return;
    }
    if (!datos) { listo({ modo: 'error', llenadas: 0, total: 0, no_llenadas: [], aviso: 'No entendí las respuestas que llegaron.' }); return; }
    cvPuesto = adjuntar(doc, datos.cv);
    certPuesto = adjuntarCertificado(doc, datos.certificado);
    regs = campos(doc);
    regs.forEach(function (r) { porId[r.id] = r; });
    datos.respuestas.forEach(function (a) {
      var reg, check;
      if (!a || typeof a !== 'object') return;
      reg = porId[a.id];
      if (a.ok !== true || !norm(a.respuesta)) {
        fallos.push({ id: String(a.id), etiqueta: reg ? reg.etiqueta : String(a.etiqueta || ''), motivo: String(a.motivo || 'sin respuesta lista') });
        return;
      }
      if (!reg) { fallos.push({ id: String(a.id), etiqueta: String(a.etiqueta || ''), motivo: 'no encontré el campo en la página' }); return; }
      try { check = aplicar(reg, String(a.respuesta)); } catch (e) { check = null; }
      if (!check) { fallos.push({ id: reg.id, etiqueta: reg.etiqueta, motivo: problema(reg) || 'no pude elegir esa opción' }); return; }
      hechos.push({ reg: reg, check: check, texto: String(a.respuesta) });
    });
    w.setTimeout(function () {
      hechos.forEach(function (h) {
        if ((!h.check() || problema(h.reg)) && /^(texto|numero)$/.test(h.reg.tipo)) {
          var alt = valorFormato(h.reg, h.texto, true);
          if (alt !== h.reg.els[0].value && !h.reg.els[0].readOnly && h.reg.tipo !== 'seleccion') { escribir(h.reg.els[0], alt); h.check = function () { return mismoValor(h.reg.els[0], alt); }; }
        }
      });
      w.setTimeout(function final() {
        var llenadas = 0, vistos = {};
        if (esperas++ < 20 && hechos.some(function (h) { return h.check.lento && !h.check(); })) { w.setTimeout(final, 300); return; }
        hechos.forEach(function (h) {
          var motivo = problema(h.reg);
          vistos[h.reg.id] = true;
          if (h.check() && !motivo) { llenadas++; h.reg.els.forEach(pintar); }
          else fallos.push({ id: h.reg.id, etiqueta: h.reg.etiqueta, motivo: motivo || 'el formulario no aceptó el valor' });
        });
        campos(doc).forEach(function (r) {
          var motivo = problema(r);
          if (!vistos[r.id] && motivo && !fallos.some(function (f) { return f.id === r.id; })) fallos.push({ id: r.id, etiqueta: r.etiqueta, motivo: motivo });
        });
        raices(doc).forEach(function (root) {
          lista(root.querySelectorAll('input[type=file]')).forEach(function (el) {
            if (!el.disabled && !el.files.length && (el.required || el.getAttribute('aria-required') === 'true')) fallos.push({ etiqueta: etiquetaDe(el) || el.name || 'Archivo', motivo: el === campoArchivo(doc) ? 'adjunta el CV manualmente (revisa el tamaño que acepta el portal)' : pideTitulo(el) ? 'adjunta el certificado de título tú (el servidor no lo tiene)' : 'adjunta este archivo tú' });
          });
        });
        listo({ modo: 'rellenar', llenadas: llenadas, total: datos.respuestas.length, no_llenadas: fallos, cv: cvPuesto, certificado: certPuesto, mensaje: norm(datos.mensaje).slice(0, 300) });
      }, 250);
    }, 250);
  }

  /** Aviso flotante (marcadores): no tapa el formulario y se va solo. */
  function aviso(doc, texto, href) {
    var d = doc.createElement('div'), a;
    d.setAttribute('style', 'position:fixed;left:8px;right:8px;bottom:12px;z-index:2147483647;background:#1B2430;color:#fff;font:15px/1.4 -apple-system,Arial,sans-serif;padding:12px 14px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.35)');
    d.textContent = texto;
    if (href) {
      a = doc.createElement('a');
      a.href = href;
      a.target = '_blank';
      a.textContent = ' Abrir la app';
      a.setAttribute('style', 'color:#D8BE8A;font-weight:700;margin-left:6px');
      d.appendChild(a);
    }
    doc.body.appendChild(d);
    ventana(doc).setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, href ? 20000 : 7000);
    return d;
  }
  function resumen(r) {
    var t;
    if (r.modo === 'solo_copiar' || r.modo === 'error') return r.aviso;
    t = r.total ? 'Llené ' + r.llenadas + ' de ' + r.total + '.' : '';
    if (r.cv) t += (t ? ' ' : '') + 'Adjunté ' + r.cv + '.';
    if (r.certificado) t += (t ? ' ' : '') + 'Adjunté el certificado de título.';
    if (!t && r.mensaje) return r.mensaje;
    if (!t) t = 'No había preguntas para llenar.';
    if (r.no_llenadas.length) t += ' Revisa: ' + r.no_llenadas.map(function (f) { return f.etiqueta.slice(0, 60) + ' (' + f.motivo + ')'; }).join('; ') + '.';
    return t + ' Revisa y toca Enviar tú.';
  }
  function base64url(texto) {
    return btoa(unescape(encodeURIComponent(texto))).split('+').join('-').split('/').join('_').replace(/=+$/, '');
  }
  return { pideTitulo: pideTitulo, etiquetaDe: etiquetaDe, etiquetaOpcion: etiquetaOpcion, plano: plano, proxyDeLista: proxyDeLista, selectConWidget: selectConWidget,
    elegidoEnAutocompletar: elegidoEnAutocompletar, campos: campos, leer: leer, rellenar: rellenar, aviso: aviso, resumen: resumen, base64url: base64url, soloCopiar: soloCopiar, norm: norm, textoAnterior: textoAnterior };
})();
/* F-019: inventario independiente, acciones locales y verificación acotada. */
AT.v2 = (function () {
  var SELECTOR = 'input,select,textarea,[contenteditable],[role=textbox],[role=combobox],[role=listbox],[role=radio],[role=checkbox],[role=radiogroup],[role=spinbutton],[role=switch],[role=option],form [tabindex]';
  function lista(xs) { return Array.prototype.slice.call(xs || []); }
  function visible(e) { return !!e.getClientRects().length && e.ownerDocument.defaultView.getComputedStyle(e).visibility !== 'hidden'; }
  function raices(doc) {
    var roots = [], barreras = [];
    function visitar(root) {
      roots.push(root);
      lista(root.querySelectorAll('*')).forEach(function (el) {
        if (el.shadowRoot) visitar(el.shadowRoot);
        if (/^(IFRAME|FRAME)$/.test(el.tagName) && visible(el)) {
          try { if (el.contentDocument && el.contentDocument.body) visitar(el.contentDocument); else barreras.push({ etiqueta: el.title || 'Marco externo', motivo: 'iframe inaccesible: completa este marco tú' }); } catch (e) { barreras.push({ etiqueta: el.title || 'Marco externo', motivo: 'iframe de otro origen' }); }
        }
      });
    }
    visitar(doc);
    return { roots: roots, barreras: barreras };
  }
  function id(el) {
    var doc = el.ownerDocument;
    if (!el.__atV2Id) { doc.__atV2Sec = (doc.__atV2Sec || 0) + 1; el.__atV2Id = 'v2_' + doc.__atV2Sec; }
    return el.__atV2Id;
  }
  function etiqueta(el) {
    if (el.type === 'file') { var ef = AT.etiquetaDe(el); if (ef && legible(ef) && ef !== el.name && ef !== el.id) return AT.norm(ef).slice(0, 300); }
    var root = el.getRootNode(), ids = el.getAttribute('aria-labelledby') || '', tx = ids.split(/\s+/).map(function (i) { var n = root.getElementById(i); return n ? n.textContent : ''; }).join(' ');
    var lab = el.closest('label');
    return AT.norm(tx || el.getAttribute('aria-label') || (lab && lab.textContent) || el.getAttribute('placeholder') || (el.previousElementSibling && el.previousElementSibling.textContent) || ((el.isContentEditable || el.tagName === 'TEXTAREA' || el.getAttribute('role') === 'textbox') && AT.textoAnterior(el)) || el.name || el.id || el.getAttribute('role') || 'Control sin etiqueta').slice(0, 300);
  }
  // 05/12 Selenios (Kavak): el teléfono trae «+56» escrito de antemano; eso no es un campo lleno.
  function soloPrefijo(v) { return /^\s*\+\d{1,4}\s*$/.test(String(v || '')); }
  function normalNombre(s) { return AT.norm(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function textoCV(el) {
    var partes = [], n = el, pasos = 0, root = el.getRootNode();
    function suma(x) { if (!x) return; ['aria-label','title','data-file-name','data-filename','id','name','class'].forEach(function (k) { partes.push(x.getAttribute(k) || ''); }); partes.push(x.textContent || ''); }
    if (el.id) lista(root.querySelectorAll('label')).forEach(function (l) { if (l.htmlFor === el.id) suma(l); });
    while (n && n.tagName !== 'FORM' && n.tagName !== 'BODY' && pasos < 4) {
      if (n !== el && n.querySelectorAll('[role=radio],input[type=radio]').length > 1) break;
      suma(n); n = n.parentElement; pasos++;
    }
    return partes.join(' ');
  }
  function esCV(el) { return /curr[ií]cul|resume|(?:^|[^a-z])cv(?:[^a-z]|$)|\.pdf/i.test(textoCV(el)); }
  function legible(t) { return /[a-záéíóúñ]{2}/i.test(t) && !/^(?:ember|urn|input|field|resume|jobs-easy-apply)[a-z0-9_:.-]*[0-9][a-z0-9_:.-]*$/i.test(AT.norm(t)) && !/^(seleccionado|selected|resume|cv|radio|checkbox|switch|textbox|button|control sin etiqueta|ember[0-9]+|input[-_0-9]+)$/i.test(AT.norm(t)); }
  function tarjetasCV(doc) { var out = []; raices(doc).roots.forEach(function (root) { lista(root.querySelectorAll('[role=radio],input[type=radio]')).forEach(function (el) { if (esCV(el)) out.push(el); }); }); return out; }
  function tarjetaPara(doc, nombre) {
    var objetivo = normalNombre(nombre), xs = tarjetasCV(doc), exactas = xs.filter(function (e) { return normalNombre(textoCV(e)).indexOf(objetivo) >= 0; });
    if (exactas.length) return exactas[0];
    var cortas = xs.filter(function (e) {
      var textos = [e.textContent || ''], l = e.closest('label');
      if (l) textos.push(l.textContent);
      if (e.id) lista(e.getRootNode().querySelectorAll('label')).forEach(function (n) { if (n.htmlFor === e.id) textos.push(n.textContent); });
      return textos.some(function (texto) { var t = AT.norm(texto); if (!/[….]{1,3}$/.test(t)) return false; var pref = normalNombre(t.replace(/[….]+$/, '')); return pref.length >= 12 && objetivo.indexOf(pref) === 0; });
    });
    return cortas.length ? cortas[0] : null;
  }
  function seleccionarCV(doc, nombre) {
    var e = tarjetaPara(doc, nombre);
    if (!e || (e.tagName === 'BUTTON' && e.type !== 'button') || e.disabled) return false;
    if (!e.checked && e.getAttribute('aria-checked') !== 'true') e.click();
    return !!e.checked || e.getAttribute('aria-checked') === 'true';
  }
  function grupoSeleccionado(el) {
    var g = el.closest('[role=radiogroup]');
    if (g) return !!g.querySelector('[aria-checked=true]');
    return el.parentElement && lista(el.parentElement.children).some(function (n) { return n.getAttribute('role') === 'radio' && n.getAttribute('aria-checked') === 'true'; });
  }
  function valor(el) { if (el.tagName === 'SELECT' && !el.multiple && el.selectedIndex >= 0 && /^(seleccione|selecciona|elige|choose|select|-{2,})/i.test(AT.norm(el.options[el.selectedIndex].text))) return ''; if (el.tagName === 'INPUT' && AT.elegidoEnAutocompletar(el)) return AT.elegidoEnAutocompletar(el); return el.type === 'file' ? lista(el.files).map(function (f) { return f.name; }).join('|') : /radio|checkbox|switch/.test(el.getAttribute('role') || el.type) ? (el.checked || el.getAttribute('aria-checked') === 'true' ? 'true' : '') : AT.norm(el.isContentEditable ? el.textContent : el.value || el.getAttribute('aria-valuetext')); }
  function foto(doc, interno) {
    var rs = raices(doc), regs = AT.campos(doc), controles = [], excluidos = [], inventario = [], vistos = {}, nodos = {};
    rs.roots.forEach(function (root, ri) {
      lista(root.querySelectorAll(SELECTOR)).forEach(function (el) {
        if (!visible(el) && el.type !== 'file' && !AT.selectConWidget(el)) return;
        var rid = 'root' + ri + '_' + id(el), reg = regs.filter(function (r) { return r.els.indexOf(el) >= 0; })[0], tipo = el.getAttribute('role') || el.type || 'texto', et = reg ? reg.etiqueta : etiqueta(el), motivo = '';
        if (el.type !== 'file' && esCV(el) && !el.isContentEditable && (tipo === 'radio' || tipo === 'radiogroup' || el.tagName === 'BUTTON' || el.hasAttribute('tabindex'))) motivo = 'control de CV: lo resuelve el ejecutor local';
        else if (el.form && lista(el.form.querySelectorAll('input[type=password]')).some(visible)) motivo = 'formulario de acceso o creación de cuenta';
        else if (el.readOnly && !/fecha|date/i.test(et)) motivo = 'campo de solo lectura ajeno a edición';
        else if (el.disabled) motivo = 'control deshabilitado';
        else if (el.closest('[role=toolbar],.ql-toolbar,.tox-toolbar,.ck-toolbar')) motivo = 'barra de formato de un editor';
        else if (el.hasAttribute('contenteditable') && (el.getAttribute('tabindex') === '-1' || /(^|\s)ql-clipboard(\s|$)/.test(el.getAttribute('class') || ''))) motivo = 'zona interna de un editor';
        else if (AT.proxyDeLista(el)) motivo = 'vista o buscador de una lista desplegable: se llena por su lista original';
        else if (el.getAttribute('role') === 'button') motivo = 'botón, no campo';
        else if (/^(submit|button|reset|password|search|hidden)$/.test(el.type) && !/radio|checkbox|combobox/.test(tipo)) motivo = 'botón de navegación, envío o control ajeno';
        else if (el.closest('nav,[role=search],[role=navigation]') || /alerta de empleo|job alert|newsletter|buscar empleo|^crear alerta/i.test(et)) motivo = 'alerta, búsqueda o navegación';
        else if (/^(search for option|selected country|selecciona una ciudad|actualizar sueldo en mi cv)/i.test(et) || /^×/.test(et) || /^select2-[\w-]*-container$/i.test(et) || el.closest('.select2-search,.select2-selection__choice')) motivo = 'buscador o chip de una lista desplegable';
        else if (tipo === 'radio' && el.getAttribute('role') === 'radio' && el.getAttribute('aria-checked') !== 'true' && grupoSeleccionado(el)) motivo = 'alternativa de un grupo que ya tiene selección';
        else if (tipo === 'option' || tipo === 'radiogroup' || tipo === 'listbox' && lista(root.querySelectorAll('[aria-controls]')).some(function (n) { return n.getAttribute('aria-controls') === el.id; })) motivo = 'opción o contenedor de otro control';
        if (motivo) { excluidos.push({ id: rid, etiqueta: et, motivo: motivo }); inventario.push({ id: rid, excluido: true }); return; }
        var cid = reg ? reg.id : rid;
        inventario.push({ id: rid, campo: cid });
        if (vistos[cid]) return;
        vistos[cid] = true;
        var f = {}, tp = reg ? reg.tipo : /^(radio|checkbox|switch)$/.test(tipo) ? (tipo === 'radio' ? 'radio' : 'casillas') : el.type === 'file' ? 'archivo' : 'texto';
        ['pattern','maxlength','min','max','placeholder','inputmode'].forEach(function (k) { var v = el.getAttribute(k); if (v !== null) f[k] = v.slice(0, 300); });
        f.type = el.type || tipo; f.readonly = !!el.readOnly;
        var soportado = !!reg || el.isContentEditable || /^(radio|checkbox|switch|textbox|spinbutton)$/.test(tipo) || el.type === 'file';
        controles.push({ id: cid, etiqueta: et, tipo: tp, opciones: reg ? reg.opciones : /^(radio|casillas)$/.test(tp) ? ['Sí', 'No'] : [], max: reg ? reg.max : null, formato: f, readonly: !!el.readOnly, requerido: !!el.required || el.getAttribute('aria-required') === 'true', valor: (reg && /^(radio|casillas)$/.test(reg.tipo) ? (el.tagName === 'SELECT' ? lista(el.options).filter(function (o) { return o.selected; }).map(function (o) { return o.value; }).join('|') : reg.els.filter(function (e) { return e.checked; }).map(function (e) { return e.value || 'true'; }).join('|')) || el.__atRespuestaValida || '' : valor(el)).slice(0, 500), error: el.getAttribute('aria-invalid') === 'true' || !!(el.validity && !el.validity.valid), soportado: soportado, etiqueta_legible: legible(et) });
        nodos[cid] = { el: el, reg: reg };
      });
    });
    var out = { controles: controles, excluidos: excluidos, inventario: inventario, barreras: rs.barreras, cobertura: { inventario: inventario.length, clasificados: inventario.length, porcentaje: 100 } };
    if (interno) out.nodos = nodos;
    return out;
  }
  /* 17/12/2026 WOM en Buk: preguntas que solo valen si la anterior fue «Sí» («¿Quién refiere?», «En caso que tu respuesta anterior haya
     sido sí, señala…»). Con «No» en esa anterior se omiten: no se piden ni se dejan pendientes. Regla para todos los portales: la ancla es una
     pregunta Sí/No y la dependiente va justo después (o en cadena tras otra dependiente) y lo dice en su texto o pregunta por el detalle
     del mismo tema. */
  var CONDICIONAL = /(en caso (de )?que|si) (tu |la |su )?respuesta (anterior )?(haya sido|fue|es|sea)|en caso (de ser )?afirmativo|de ser (asi|afirmativo)|si (respondiste|marcaste|contestaste|indicaste) (que )?(si|afirmativ)|si (es asi|la respuesta es si)|en caso de que (sea|haya sido) si/;
  var DETALLE = /^(quien|quienes|nombre (de|del)|relacion|parentesco|especifica|especifique|indica cual|indique cual|cual(es)? (seria|serian)|detalla|detalle|describe|tipo de|que tipo)/;
  var DETALLE_FUERTE = /^(quien|quienes|relacion|parentesco|nombre (de|del) (quien|la persona|tu referido|el referido|tu contacto))/;
  function raices4(t) { return AT.plano(t).replace(/[^a-z ]/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 5 && !/^(tienes|tiene|algun|alguna|alguno|cuenta|puedes|puede|estas|quien|quienes|cuales|nombre|relacion|respuesta|anterior|proceso|indica|senala|especifica|detalla|describe)$/.test(w); }).map(function (w) { return w.slice(0, 4).replace(/i/g, 'e'); }); }
  function esSiNo(c) { var o = (c.opciones || []).map(AT.plano); return /^(radio|seleccion)$/.test(c.tipo) && o.indexOf('si') >= 0 && o.indexOf('no') >= 0 && o.length <= 4; }
  function respuestaSiNo(n) {
    var e = n && n.el, reg = n && n.reg, t = '';
    if (!e) return '';
    if (e.tagName === 'SELECT') t = e.selectedIndex >= 0 ? e.options[e.selectedIndex].text : '';
    else if (reg) reg.els.forEach(function (x) { if (x.checked) t = AT.etiquetaOpcion(x); });
    t = AT.plano(t);
    return t === 'si' || t === 'no' ? t : '';
  }
  /* Devuelve {id de la dependiente: id de su ancla} según el orden del formulario. */
  function dependientes(f) {
    var cs = f.controles, dep = {}, i, j, c, d, raizAncla, cadena;
    for (i = 0; i < cs.length; i++) {
      c = cs[i];
      if (!esSiNo(c)) continue;
      raizAncla = raices4(c.etiqueta);
      cadena = false;
      for (j = i + 1; j < cs.length; j++) {
        d = cs[j];
        if (esSiNo(d) || d.tipo === 'archivo') break;
        var et = AT.plano(d.etiqueta).replace(/^[¿¡\s]+/, '');
        var comparte = raices4(et).some(function (r) { return raizAncla.indexOf(r) >= 0; });
        if (CONDICIONAL.test(et) || (DETALLE.test(et) && (comparte || DETALLE_FUERTE.test(et) || cadena))) { dep[d.id] = c.id; cadena = true; continue; }
        break;
      }
    }
    return dep;
  }
  /* Ids de las dependientes cuya ancla dice «No»: la que está en la página o, si se va a llenar, la del plan. */
  function omitidas(f, plan) {
    var dep = dependientes(f), out = {}, id, anclaPlan = {};
    (plan || []).forEach(function (a) { if (a.accion !== 'dejar_a_rodrigo' && a.valor != null) anclaPlan[a.id] = AT.plano(a.valor); });
    for (id in dep) if ((anclaPlan[dep[id]] || respuestaSiNo(f.nodos[dep[id]])) === 'no') out[id] = dep[id];
    return out;
  }
  function leer(doc) {
    var r = AT.leer(doc); doc.__atPantalla = doc.__atPantalla || 'pantalla_' + Date.now(); r.pantalla = doc.__atPantalla; r.version = 3; r.foto = foto(doc); r.vuelta = 0; r.archivo = r.archivo || tarjetasCV(doc).length > 0;
    var omitir = omitidas(foto(doc, true));
    r.omitidas = Object.keys(omitir);
    r.preguntas = r.foto.controles.filter(function (c) { return !omitir[c.id] && c.tipo !== 'archivo' && c.etiqueta_legible && (!c.valor || soloPrefijo(c.valor) || c.error) && !(/\.pdf/i.test(c.etiqueta) && c.tipo === 'radio'); }).map(function (c) { return { id: c.id, etiqueta: c.etiqueta, tipo: c.tipo, opciones: c.opciones, max: c.max, requerido: c.requerido, formato: c.formato }; });
    if (new TextEncoder().encode(JSON.stringify(r)).length > 60000) throw new Error('Formulario mayor de 60 KB: no se omitieron campos; divide la postulación por pasos');
    return r;
  }
  /* 08/12/2026: burbuja «Poner». Tras Rellenar la página queda atenta: al tocar un campo, abajo (sobre el teclado) aparece la respuesta preparada para ese campo y un botón que la escribe ahí. Nunca envía nada. */
  function escribirEditable(doc, el, v) {
    el.focus();
    try { var sel = doc.defaultView.getSelection(), rg = doc.createRange(); rg.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(rg); if (doc.execCommand('insertText', false, v) && AT.norm(el.textContent) === AT.norm(v)) return; } catch (x) { }
    el.textContent = v;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  }
  function burbuja(doc, acciones) {
    var porId = {}, porEtiqueta = {};
    acciones.forEach(function (a) {
      var ok = a.accion !== 'dejar_a_rodrigo' && a.valor != null && AT.norm(a.valor);
      var dato = ok ? { valor: String(a.valor) } : { motivo: a.motivo || '' };
      porId[a.id] = dato;
      if (ok && a.etiqueta) porEtiqueta[normalNombre(a.etiqueta)] = dato;
    });
    doc.__atBurbujaDatos = { porId: porId, porEtiqueta: porEtiqueta };
    if (doc.__atBurbuja) return doc.__atBurbuja;
    var w = doc.defaultView, caja = doc.createElement('div'), texto = doc.createElement('div'), boton = doc.createElement('button'), cerrar = doc.createElement('button'), actual = null, timer = null;
    caja.setAttribute('data-at-burbuja', '1');
    caja.style.cssText = 'position:fixed;left:8px;right:8px;z-index:2147483647;display:none;align-items:center;gap:10px;background:#1E2B38;color:#fff;border-radius:14px;padding:10px 12px;font:15px/1.35 -apple-system,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.35)';
    texto.style.cssText = 'flex:1;max-height:5.5em;overflow:auto;word-break:break-word';
    boton.type = 'button'; boton.textContent = 'Poner';
    boton.style.cssText = 'border:0;border-radius:10px;background:#fff;color:#1E2B38;font:800 15px -apple-system,system-ui,sans-serif;padding:10px 14px;min-height:44px';
    cerrar.type = 'button'; cerrar.textContent = '×'; cerrar.setAttribute('aria-label', 'Cerrar');
    cerrar.style.cssText = 'border:0;background:transparent;color:#fff;font:22px -apple-system,system-ui,sans-serif;min-width:36px;min-height:44px';
    caja.appendChild(texto); caja.appendChild(boton); caja.appendChild(cerrar);
    ['pointerdown', 'mousedown', 'touchstart'].forEach(function (t) { caja.addEventListener(t, function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false }); });
    function ubicar() {
      var vv = w.visualViewport;
      if (vv) { caja.style.bottom = 'auto'; caja.style.top = Math.max(8, vv.offsetTop + vv.height - caja.offsetHeight - 8) + 'px'; }
      else { caja.style.top = 'auto'; caja.style.bottom = '8px'; }
    }
    function ocultar() { caja.style.display = 'none'; actual = null; }
    function mostrar(t, conBoton) {
      var et = actual && actual.c ? AT.norm(actual.c.etiqueta).replace(/\*$/, '') : '';
      texto.textContent = '';
      if (et) { var s = doc.createElement('div'); s.textContent = et; s.style.cssText = 'font-size:12px;opacity:.7;margin-bottom:2px'; texto.appendChild(s); }
      texto.appendChild(doc.createTextNode(t)); boton.style.display = conBoton ? '' : 'none'; caja.style.display = 'flex'; ubicar(); }
    function control(el) {
      var f = foto(doc, true), id, n;
      for (id in f.nodos) { n = f.nodos[id]; if (n.el === el || (n.reg && n.reg.els.indexOf(el) >= 0) || (n.el.isContentEditable && n.el.contains(el))) return { id: id, nodo: n, etiqueta: (f.controles.filter(function (c) { return c.id === id; })[0] || {}).etiqueta || '' }; }
      return null;
    }
    function datoPara(c) {
      var d = doc.__atBurbujaDatos, x = d.porId[c.id];
      if (x && x.valor) return x;
      return d.porEtiqueta[normalNombre(c.etiqueta)] || x || null;
    }
    function alTocar(e) {
      if (caja.contains(e.target)) return;
      clearTimeout(timer);
      var c = control(e.target);
      if (!c) { ocultar(); return; }
      var d = datoPara(c);
      actual = { c: c, d: d };
      if (d && d.valor) mostrar(d.valor, true);
      else mostrar('No tengo una respuesta guardada para esta pregunta: escríbela tú.', false);
    }
    doc.addEventListener('focusin', alTocar, true);
    doc.addEventListener('click', function (e) { if (!caja.contains(e.target) && control(e.target)) alTocar(e); }, true);
    doc.addEventListener('focusout', function () { timer = w.setTimeout(function () { var a = doc.activeElement; if (!a || a === doc.body || !control(a)) ocultar(); }, 200); }, true);
    if (w.visualViewport) { w.visualViewport.addEventListener('resize', function () { if (actual) ubicar(); }); w.visualViewport.addEventListener('scroll', function () { if (actual) ubicar(); }); }
    cerrar.addEventListener('click', ocultar);
    boton.addEventListener('click', function () {
      if (!actual || !actual.d || !actual.d.valor) return;
      var n = actual.c.nodo, v = actual.d.valor, este = actual;
      function hecho(ok) { if (actual !== este) return; mostrar(ok ? 'Listo ✓' : 'No pude escribirla aquí. Respuesta: ' + v, !ok); if (ok) w.setTimeout(function () { if (actual === este) ocultar(); }, 1200); }
      if (n.reg) { AT.rellenar(doc, { respuestas: [{ id: n.reg.id, ok: true, respuesta: v }] }, function (r) { hecho(!(r.no_llenadas || []).some(function (x) { return x.id === n.reg.id; })); }); return; }
      if (n.el.isContentEditable) { escribirEditable(doc, n.el, v); hecho(AT.norm(n.el.textContent) === AT.norm(v)); return; }
      hecho(false);
    });
    doc.body.appendChild(caja);
    doc.__atBurbuja = caja;
    return caja;
  }
  function rellenar(doc, datos, listo) {
    if (typeof datos === 'string') { var original = datos; try { datos = JSON.parse(datos); } catch (e) { try { datos = JSON.parse(decodeURIComponent(escape(atob(datos)))); } catch (x) { AT.rellenar(doc, original, listo); return; } } }
    if (!datos || (!Array.isArray(datos.respuestas) && !Array.isArray(datos.plan))) { AT.rellenar(doc, datos, listo); return; }
    if (!datos.plan && datos.respuestas && !datos.respuestas.length && datos.mensaje && !datos.cv) { listo({ modo: 'rellenar', total: 0, llenadas: 0, no_llenadas: [], mensaje: datos.mensaje }); return; }
    if (!Array.isArray(datos.plan)) {
      var actuales = foto(doc);
      datos.plan = datos.respuestas.map(function (a) {
        var c = actuales.controles.filter(function (x) { return x.id === a.id; })[0];
        return { id: a.id, accion: (a.ok !== true && !AT.norm(a.respuesta || '')) ? 'dejar_a_rodrigo' : c && /^(radio|seleccion)$/.test(c.tipo) ? 'elegir' : c && c.tipo === 'casillas' ? 'marcar' : 'escribir', valor: (c && soloPrefijo(c.valor) && a.respuesta && !/^\s*\+/.test(a.respuesta)) ? c.valor.trim() + ' ' + a.respuesta : a.respuesta, motivo: a.motivo || 'sin respuesta confirmada' };
      });
    }
    if (datos.modo === 'solo_copiar') { AT.rellenar(doc, datos, listo); return; }
    var vueltas = 0, puestos = {}, motivos = {}, cv = '', cert = '', acciones = datos.plan;
    function vuelta() {
      vueltas++;
      var f = foto(doc, true), respuestas = [], omitir = omitidas(f, acciones);
      acciones.forEach(function (a) {
        var n = f.nodos[a.id]; if (!n) { motivos[a.id] = 'no encontré el campo en la página'; return; }
        if (omitir[a.id]) return;
        if (a.accion === 'dejar_a_rodrigo') { motivos[a.id] = a.motivo || 'falta el dato'; return; }
        if (a.accion === 'adjuntar_cv') return;
        if (a.accion === 'adjuntar_carta') { motivos[a.id] = 'adjunta la carta tú'; return; }
        if (a.valor == null || !AT.norm(a.valor)) { motivos[a.id] = 'sin respuesta confirmada'; return; }
        if (n.el.readOnly) { motivos[a.id] = 'calendario que no acepta escritura'; return; }
        if (n.reg) { respuestas.push({ id: n.reg.id, ok: true, respuesta: String(a.valor) }); puestos[a.id] = true; return; }
        if (a.accion === 'marcar' || a.accion === 'elegir') {
          if (!/^(radio|checkbox|switch)$/.test(n.el.getAttribute('role') || '')) { motivos[a.id] = 'control sin selección segura'; return; }
          if (n.el.tagName === 'BUTTON' && n.el.type !== 'button') { motivos[a.id] = 'botón que podría enviar'; return; }
          var quiere = !/^(no|false|0)$/i.test(String(a.valor));
          if ((n.el.getAttribute('aria-checked') === 'true') !== quiere) n.el.click();
        } else if (n.el.isContentEditable) { n.el.focus(); try { var sel = doc.defaultView.getSelection(), rg = doc.createRange(); rg.selectNodeContents(n.el); sel.removeAllRanges(); sel.addRange(rg); if (!doc.execCommand('insertText', false, String(a.valor)) || AT.norm(n.el.textContent) !== AT.norm(a.valor)) n.el.textContent = String(a.valor); } catch (x) { n.el.textContent = String(a.valor); } n.el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' })); n.el.dispatchEvent(new Event('change', { bubbles: true })); n.el.blur(); }
        else { motivos[a.id] = 'control sin escritura segura'; return; }
        puestos[a.id] = true;
      });
      var yaEnLista = datos.cv && tarjetaPara(doc, datos.cv.nombre);
      if (yaEnLista) seleccionarCV(doc, datos.cv.nombre);
      if (vueltas === 1 && datos.cv && !yaEnLista) {
      }
      AT.rellenar(doc, { respuestas: respuestas, cv: vueltas === 1 && !yaEnLista ? datos.cv : null, certificado: vueltas === 1 ? datos.certificado : null, mensaje: datos.mensaje }, function (r) {
        cv = r.cv || cv; cert = r.certificado || cert;
        if (!cv && datos.cv) raices(doc).roots.forEach(function (root) { lista(root.querySelectorAll('input[type=file]')).forEach(function (e) { if (e.files.length && e.files[0].name === datos.cv.nombre) cv = datos.cv.nombre; }); });
        if (datos.cv) seleccionarCV(doc, datos.cv.nombre);
        var rechazados = {}; (r.no_llenadas || []).forEach(function (e) { rechazados[e.id || e.etiqueta] = e.motivo; });
        respuestas.forEach(function (a) { var n = f.nodos[a.id]; if (n && n.reg.tipo === 'casillas' && !rechazados[a.id] && /^(no|false|0)$/i.test(a.respuesta)) n.el.__atRespuestaValida = 'No'; });
        var fin = foto(doc), pendientes = [], llenos = 0, omitirFin = omitidas(foto(doc, true)), saltadas = [];
        fin.controles.forEach(function (c) {
          if (omitirFin[c.id] && !c.valor) { saltadas.push({ id: c.id, etiqueta: c.etiqueta, motivo: 'se omite: la pregunta anterior es «No»' }); return; }
          if ((c.tipo === 'archivo' && yaEnLista && !c.error && esCV(f.nodos[c.id].el) && !/carta|cover|letter/i.test(c.etiqueta)) || (c.valor && !soloPrefijo(c.valor) && !c.error && !rechazados[c.id])) llenos++;
          else pendientes.push({ id: c.id, etiqueta: c.etiqueta, motivo: rechazados[c.id] || rechazados[c.etiqueta] || motivos[c.id] || (c.tipo === 'archivo' ? (/carta|cover|letter/i.test(c.etiqueta) ? 'adjunta la carta tú' : f.nodos[c.id] && AT.pideTitulo(f.nodos[c.id].el) ? 'adjunta el certificado de título tú (el servidor no lo tiene)' : 'adjunta este archivo tú') : !c.etiqueta_legible ? 'control sin etiqueta identificable: revísalo tú' : !c.soportado ? 'control no soportado: complétalo tú' : c.readonly ? 'calendario que no acepta escritura' : c.error ? 'el formulario rechaza el valor' : 'campo sin respuesta: vuelve a ejecutar el Atajo para planificarlo') });
        });
        acciones.forEach(function (a) { if (!f.nodos[a.id] && motivos[a.id] && !omitir[a.id]) pendientes.push({ id: a.id, etiqueta: a.id, motivo: motivos[a.id] }); });
        if (datos.cv && tarjetasCV(doc).length && !seleccionarCV(doc, datos.cv.nombre)) pendientes.push({ etiqueta: 'CV ajustado', motivo: 'Marca tú el CV ' + datos.cv.nombre });
        fin.barreras.forEach(function (b) { pendientes.push(b); });
        var solicitud = leer(doc); solicitud.foto = fin; solicitud.vuelta = Math.min(3, (datos.vuelta || 0) + 1);
        try { burbuja(doc, acciones); } catch (x) { }
        listo({ solicitud: solicitud, mensaje: datos.mensaje, modo: 'rellenar', total: fin.controles.length, llenadas: llenos, no_llenadas: pendientes, omitidas: saltadas, cv: cv, certificado: cert, vueltas: vueltas, foto: fin });
      });
    }
    vuelta();
  }
  function resumen(r) {
    if (r.modo === 'error' || r.modo === 'solo_copiar') return r.aviso;
    if (!r.total && r.mensaje && !r.no_llenadas.length) return AT.norm(r.mensaje);
    var om = (r.omitidas || []).length ? ' Omití ' + r.omitidas.length + ' que dependen de un «No».' : '';
    var adj = [r.cv, r.certificado ? 'el certificado de título' : ''].filter(Boolean).join(' y ');
    if (!r.no_llenadas.length) return 'Listo: revisa y postula' + (adj ? '. Adjunté ' + adj + '.' : '') + om;
    return (adj ? 'Adjunté ' + adj + '. ' : '') + 'Quedan ' + r.no_llenadas.length + ': toca Rellenar otra vez. ' + r.no_llenadas.map(function (x) { return x.etiqueta + ' (' + x.motivo + ')'; }).join('; ') + '.' + om;
  }
  return { foto: foto, leer: leer, rellenar: rellenar, resumen: resumen, burbuja: burbuja };
})();
try {
  AT.v2.rellenar(document, RESPUESTAS, function (r) {
    window.__atajoResultado = r;
    completion(AT.v2.resumen(r));
  });
} catch (e) {
  completion('No pude rellenar: ' + String(e && e.message ? e.message : e));
}
