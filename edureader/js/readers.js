/**
 * EduReader Document Engines (100% Offline, zero external calls)
 * Supports: PDF, DOCX (with OMML Math rendering), XLSX/XLS/CSV, PPTX, TXT/MD
 */
window.EduReaderEngines = (function () {
  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/edureader/vendor/pdf.worker.min.js';
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* =========================================================
   * 1. PDF ENGINE (Lazy-rendered pages via IntersectionObserver)
   * ========================================================= */
  async function renderPdf(buffer, stage, hooks) {
    const loadingTask = window.pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const pdfDoc = await loadingTask.promise;
    const total = pdfDoc.numPages;
    hooks.setPageCount(total, 1);

    const container = document.createElement('div');
    container.className = 'pdf-container';
    stage.innerHTML = '';
    stage.appendChild(container);

    const baseWidth = Math.min(stage.clientWidth - 20, 860);
    const firstPage = await pdfDoc.getPage(1);
    const vp1 = firstPage.getViewport({ scale: 1 });
    const defaultAspect = vp1.height / vp1.width;

    let currentZoom = hooks.getZoom();
    const pageWraps = [];
    const renderedScale = new Map();
    const textCache = new Map();

    for (let i = 1; i <= total; i++) {
      const wrap = document.createElement('div');
      wrap.className = 'pdf-page-wrap';
      wrap.dataset.page = String(i);
      const w = Math.max(240, Math.round(baseWidth * currentZoom));
      wrap.style.width = w + 'px';
      wrap.style.minHeight = Math.round(w * defaultAspect) + 'px';

      const canvas = document.createElement('canvas');
      const badge = document.createElement('div');
      badge.className = 'pdf-page-num';
      badge.textContent = `${i} / ${total}`;
      wrap.appendChild(canvas);
      wrap.appendChild(badge);
      container.appendChild(wrap);
      pageWraps.push(wrap);
    }

    async function paintPage(pageNum) {
      const z = hooks.getZoom();
      if (renderedScale.get(pageNum) === z) return;
      renderedScale.set(pageNum, z);
      const wrap = pageWraps[pageNum - 1];
      if (!wrap) return;
      const page = await pdfDoc.getPage(pageNum);
      const unscaled = page.getViewport({ scale: 1 });
      const targetCssWidth = Math.max(240, Math.round(baseWidth * z));
      const scale = targetCssWidth / unscaled.width;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
      const viewport = page.getViewport({ scale: scale * dpr });

      wrap.style.width = targetCssWidth + 'px';
      wrap.style.minHeight = Math.round(targetCssWidth * (unscaled.height / unscaled.width)) + 'px';

      const canvas = wrap.querySelector('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
    }

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const p = Number(entry.target.dataset.page);
          paintPage(p);
          hooks.onCurrentPage(p);
        }
      }
    }, { root: stage, rootMargin: '320px 0px' });

    pageWraps.forEach((w) => observer.observe(w));
    await paintPage(1);
    if (total >= 2) paintPage(2);

    return {
      type: 'pdf',
      totalPages: total,
      goToPage(p) {
        const clamped = Math.max(1, Math.min(total, p));
        const wrap = pageWraps[clamped - 1];
        if (wrap) {
          wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
          paintPage(clamped);
          hooks.onCurrentPage(clamped);
        }
      },
      onZoom(z) {
        currentZoom = z;
        renderedScale.clear();
        pageWraps.forEach((wrap) => {
          const w = Math.max(240, Math.round(baseWidth * z));
          wrap.style.width = w + 'px';
          wrap.style.minHeight = Math.round(w * defaultAspect) + 'px';
        });
        const cur = hooks.getCurrentPage();
        for (let p = Math.max(1, cur - 1); p <= Math.min(total, cur + 1); p++) {
          paintPage(p);
        }
      },
      async search(query) {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        const matches = [];
        for (let i = 1; i <= total; i++) {
          let txt = textCache.get(i);
          if (txt === undefined) {
            const page = await pdfDoc.getPage(i);
            const tc = await page.getTextContent();
            txt = tc.items.map((it) => it.str).join(' ').toLowerCase();
            textCache.set(i, txt);
          }
          if (txt.includes(q)) matches.push({ page: i, el: pageWraps[i - 1] });
        }
        return matches;
      },
      destroy() {
        observer.disconnect();
        try { pdfDoc.destroy(); } catch (_) {}
      }
    };
  }

  /* =========================================================
   * 2. WORD DOCX ENGINE (docx-preview + OMML Math Enhancement)
   * ========================================================= */
  function ommlNodeToHtml(node) {
    if (!node) return '';
    const tag = node.localName;
    const kids = Array.from(node.childNodes).filter((n) => n.nodeType === 1);
    const byName = (name) => kids.find((k) => k.localName === name);
    const allKidsHtml = () => kids.map(ommlNodeToHtml).join('');

    switch (tag) {
      case 't':
        return escapeHtml(node.textContent || '');
      case 'r': {
        const tNodes = kids.filter((k) => k.localName === 't');
        return tNodes.map((t) => escapeHtml(t.textContent || '')).join('');
      }
      case 'f': {
        const num = ommlNodeToHtml(byName('num'));
        const den = ommlNodeToHtml(byName('den'));
        return `<span class="omml-frac"><span class="omml-num">${num}</span><span class="omml-den">${den}</span></span>`;
      }
      case 'sSup': {
        const e = ommlNodeToHtml(byName('e'));
        const sup = ommlNodeToHtml(byName('sup'));
        return `${e}<sup class="omml-sup">${sup}</sup>`;
      }
      case 'sSub': {
        const e = ommlNodeToHtml(byName('e'));
        const sub = ommlNodeToHtml(byName('sub'));
        return `${e}<sub class="omml-sub">${sub}</sub>`;
      }
      case 'sSubSup': {
        const e = ommlNodeToHtml(byName('e'));
        const sub = ommlNodeToHtml(byName('sub'));
        const sup = ommlNodeToHtml(byName('sup'));
        return `${e}<sub class="omml-sub">${sub}</sub><sup class="omml-sup">${sup}</sup>`;
      }
      case 'rad': {
        const deg = byName('deg') ? ommlNodeToHtml(byName('deg')).trim() : '';
        const e = ommlNodeToHtml(byName('e'));
        const degHtml = deg ? `<span class="omml-rad-deg">${deg}</span>` : '';
        return `<span class="omml-rad">${degHtml}√<span class="omml-rad-body">${e}</span></span>`;
      }
      case 'd': {
        const dPr = byName('dPr');
        let beg = '(', end = ')';
        if (dPr) {
          const bEl = Array.from(dPr.childNodes).find((n) => n.localName === 'begChr');
          const eEl = Array.from(dPr.childNodes).find((n) => n.localName === 'endChr');
          if (bEl && bEl.getAttribute('m:val')) beg = bEl.getAttribute('m:val');
          if (eEl && eEl.getAttribute('m:val')) end = eEl.getAttribute('m:val');
        }
        const inner = kids.filter((k) => k.localName === 'e').map(ommlNodeToHtml).join(', ');
        return `${escapeHtml(beg)}${inner}${escapeHtml(end)}`;
      }
      case 'nary': {
        const nPr = byName('naryPr');
        let chr = '∑';
        if (nPr) {
          const cEl = Array.from(nPr.childNodes).find((n) => n.localName === 'chr');
          if (cEl && cEl.getAttribute('m:val')) chr = cEl.getAttribute('m:val');
        }
        const sub = byName('sub') ? `<sub class="omml-sub">${ommlNodeToHtml(byName('sub'))}</sub>` : '';
        const sup = byName('sup') ? `<sup class="omml-sup">${ommlNodeToHtml(byName('sup'))}</sup>` : '';
        const e = ommlNodeToHtml(byName('e'));
        return `<span style="font-style:normal">${escapeHtml(chr)}</span>${sub}${sup}${e}`;
      }
      case 'm': {
        const rows = kids.filter((k) => k.localName === 'mr').map((mr) => {
          const cells = Array.from(mr.childNodes).filter((n) => n.localName === 'e')
            .map((e) => `<td style="padding:1px 4px;border:none">${ommlNodeToHtml(e)}</td>`).join('');
          return `<tr>${cells}</tr>`;
        }).join('');
        return `<table style="display:inline-table;vertical-align:middle;border-collapse:collapse">${rows}</table>`;
      }
      case 'acc': {
        const e = ommlNodeToHtml(byName('e'));
        return `<span style="text-decoration:overline">${e}</span>`;
      }
      case 'e':
      case 'num':
      case 'den':
      case 'sup':
      case 'sub':
      case 'deg':
      case 'oMath':
      case 'oMathPara':
        return allKidsHtml();
      default:
        return allKidsHtml();
    }
  }

  async function extractOmmlEquations(buffer) {
    const equations = [];
    try {
      const zip = await window.JSZip.loadAsync(buffer);
      const docXmlFile = zip.file('word/document.xml');
      if (!docXmlFile) return { modifiedBuffer: buffer, equations };
      const xmlText = await docXmlFile.async('string');
      if (!xmlText.includes('oMath')) return { modifiedBuffer: buffer, equations };

      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
      const mathNodes = Array.from(xmlDoc.getElementsByTagName('*')).filter((el) => el.localName === 'oMath');
      if (!mathNodes.length) return { modifiedBuffer: buffer, equations };

      const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
      mathNodes.forEach((mNode, idx) => {
        const html = `<span class="omml-eq">${ommlNodeToHtml(mNode)}</span>`;
        const token = `[[ERMATH_${idx}]]`;
        equations.push({ token, html });

        const rEl = xmlDoc.createElementNS(W_NS, 'w:r');
        const tEl = xmlDoc.createElementNS(W_NS, 'w:t');
        tEl.textContent = token;
        rEl.appendChild(tEl);
        if (mNode.parentNode) {
          mNode.parentNode.replaceChild(rEl, mNode);
        }
      });

      const serializer = new XMLSerializer();
      zip.file('word/document.xml', serializer.serializeToString(xmlDoc));
      const newBuf = await zip.generateAsync({ type: 'arraybuffer' });
      return { modifiedBuffer: newBuf, equations };
    } catch (e) {
      console.warn('OMML preprocess fallback:', e);
      return { modifiedBuffer: buffer, equations: [] };
    }
  }

  async function renderDocx(buffer, stage, hooks) {
    stage.innerHTML = '';
    const viewport = document.createElement('div');
    viewport.className = 'docx-viewport';
    const shell = document.createElement('div');
    shell.className = 'docx-shell';
    viewport.appendChild(shell);
    stage.appendChild(viewport);

    const { modifiedBuffer, equations } = await extractOmmlEquations(buffer);

    await window.docx.renderAsync(modifiedBuffer, shell, null, {
      className: 'docx',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: true,
      breakPages: true,
      useBase64URL: true
    });

    // Restore OMML HTML formulas
    if (equations.length) {
      const walker = document.createTreeWalker(shell, NodeFilter.SHOW_TEXT);
      const nodes = [];
      let n;
      while ((n = walker.nextNode())) {
        if (n.nodeValue && n.nodeValue.includes('[[ERMATH_')) nodes.push(n);
      }
      for (const textNode of nodes) {
        let html = escapeHtml(textNode.nodeValue);
        for (const eq of equations) {
          if (html.includes(eq.token)) {
            html = html.split(eq.token).join(eq.html);
          }
        }
        const span = document.createElement('span');
        span.innerHTML = html;
        textNode.parentNode.replaceChild(span, textNode);
      }
    }

    // Measure TRUE unscaled page/table width (fixes right-column table clipping on A51!)
    const sections = Array.from(shell.querySelectorAll('section.docx'));
    const total = Math.max(1, sections.length);
    hooks.setPageCount(total, 1);

    let naturalW = 794;
    sections.forEach((sec) => {
      naturalW = Math.max(naturalW, sec.scrollWidth || 0, sec.offsetWidth || 0);
    });
    shell.querySelectorAll('table').forEach((tbl) => {
      const tw = (tbl.scrollWidth || tbl.offsetWidth || 0) + 48;
      if (tw > naturalW) naturalW = tw;
    });

    let isReflow = false;
    let editMode = false;
    const docxPatches = []; // { oldText, newText } applied safely to original word/document.xml

    function applyFitAndZoom(z) {
      if (isReflow) {
        shell.classList.add('reflow-mode');
        shell.style.transform = '';
        shell.style.width = '100%';
        shell.style.fontSize = Math.round(z * 100) + '%';
        viewport.style.height = 'auto';
        return;
      }
      shell.classList.remove('reflow-mode');
      shell.style.fontSize = '';
      const avail = Math.max(280, stage.clientWidth - 16);
      const fitScale = avail / naturalW;
      const finalScale = fitScale * z;
      shell.style.width = naturalW + 'px';
      shell.style.transform = `scale(${finalScale})`;
      // Measure natural height after unscaled width applied, then shrink outer viewport height accurately
      const naturalH = shell.scrollHeight || 1120;
      viewport.style.height = Math.ceil(naturalH * finalScale + 16) + 'px';
      viewport.style.width = Math.max(avail, Math.ceil(naturalW * finalScale)) + 'px';
      if (naturalW * finalScale < avail) {
        viewport.style.margin = '0 auto';
      } else {
        viewport.style.margin = '0';
      }
    }

    applyFitAndZoom(hooks.getZoom());

    return {
      type: 'docx',
      canEdit: true,
      totalPages: total,
      toggleReflow() {
        isReflow = !isReflow;
        applyFitAndZoom(hooks.getZoom());
        return isReflow;
      },
      setEditMode(on, onPickParagraph) {
        editMode = on;
        const targets = Array.from(shell.querySelectorAll('p, li'));
        targets.forEach((p) => {
          // Skip paragraphs containing OMML formulas or images to preserve 100% fidelity
          if (p.querySelector('.omml-eq, img, table')) return;
          const txt = (p.textContent || '').trim();
          if (!txt) return;
          if (on) {
            p.classList.add('er-editable');
            p._erClick = (ev) => {
              ev.stopPropagation();
              const curText = p.textContent || '';
              onPickParagraph(curText, (newText) => {
                if (newText !== curText) {
                  docxPatches.push({ oldText: curText.trim(), newText: newText.trim() });
                  p.textContent = newText;
                  p.classList.add('er-edited');
                  hooks.onDirty && hooks.onDirty();
                }
              });
            };
            p.addEventListener('click', p._erClick);
          } else {
            p.classList.remove('er-editable');
            if (p._erClick) {
              p.removeEventListener('click', p._erClick);
              delete p._erClick;
            }
          }
        });
      },
      async exportEditedBuffer() {
        // Safe-XML Patch on ORIGINAL untouched buffer (keeps 100% tables, OMML, images, margins)
        const zip = await window.JSZip.loadAsync(buffer);
        const docXmlFile = zip.file('word/document.xml');
        if (!docXmlFile) throw new Error('Không tìm thấy word/document.xml');
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(await docXmlFile.async('string'), 'application/xml');
        const pNodes = Array.from(xmlDoc.getElementsByTagName('*')).filter((el) => el.localName === 'p');

        for (const patch of docxPatches) {
          for (const pNode of pNodes) {
            const tNodes = Array.from(pNode.getElementsByTagName('*')).filter((el) => el.localName === 't');
            if (!tNodes.length) continue;
            const joined = tNodes.map((t) => t.textContent || '').join('').trim();
            if (joined === patch.oldText) {
              tNodes[0].textContent = patch.newText;
              tNodes[0].setAttribute('xml:space', 'preserve');
              for (let k = 1; k < tNodes.length; k++) tNodes[k].textContent = '';
              break;
            }
          }
        }
        const serializer = new XMLSerializer();
        zip.file('word/document.xml', serializer.serializeToString(xmlDoc));
        return await zip.generateAsync({ type: 'arraybuffer' });
      },
      goToPage(p) {
        const clamped = Math.max(1, Math.min(total, p));
        if (sections[clamped - 1]) {
          sections[clamped - 1].scrollIntoView({ behavior: 'smooth', block: 'start' });
          hooks.onCurrentPage(clamped);
        }
      },
      onZoom(z) {
        applyFitAndZoom(z);
      },
      destroy() {}
    };
  }

  /* =========================================================
   * 3. EXCEL ENGINE (XLSX, XLS, CSV via SheetJS)
   * ========================================================= */
  async function renderExcel(buffer, stage, hooks, sheetTabsBar) {
    const wb = window.XLSX.read(new Uint8Array(buffer), { type: 'array' });
    const names = wb.SheetNames || [];
    if (!names.length) throw new Error('Tệp bảng tính trống.');

    sheetTabsBar.innerHTML = '';
    sheetTabsBar.classList.remove('hidden');
    hooks.setPageCount(names.length, 1);

    let activeIdx = 0;
    let editMode = false;
    const sheetDataCache = names.map((n) => window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }));

    function showSheet(idx) {
      activeIdx = Math.max(0, Math.min(names.length - 1, idx));
      Array.from(sheetTabsBar.children).forEach((btn, i) => {
        btn.classList.toggle('active', i === activeIdx);
      });
      hooks.onCurrentPage(activeIdx + 1);

      const rows = sheetDataCache[activeIdx];

      stage.innerHTML = '';
      const wrap = document.createElement('div');
      wrap.className = 'excel-wrap';

      if (!rows.length) {
        wrap.innerHTML = '<div class="empty-state">Trang tính này chưa có dữ liệu.</div>';
        stage.appendChild(wrap);
        return;
      }

      const maxCols = Math.max(1, Math.min(50, rows.reduce((m, r) => Math.max(m, r.length), 0)));
      const maxRows = Math.min(rows.length, 2000);

      const table = document.createElement('table');
      table.className = 'excel-table';

      // Header row (Excel A, B, C...)
      const thead = document.createElement('thead');
      const trH = document.createElement('tr');
      const th0 = document.createElement('th');
      th0.textContent = '#';
      trH.appendChild(th0);
      for (let c = 0; c < maxCols; c++) {
        const th = document.createElement('th');
        th.textContent = window.XLSX.utils.encode_col(c);
        trH.appendChild(th);
      }
      thead.appendChild(trH);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      for (let r = 0; r < maxRows; r++) {
        const tr = document.createElement('tr');
        const tdNum = document.createElement('td');
        tdNum.className = 'excel-row-num';
        tdNum.textContent = String(r + 1);
        tr.appendChild(tdNum);
        const row = rows[r] || [];
        for (let c = 0; c < maxCols; c++) {
          const td = document.createElement('td');
          td.textContent = row[c] !== undefined && row[c] !== null ? String(row[c]) : '';
          td.dataset.r = String(r);
          td.dataset.c = String(c);
          if (editMode) td.contentEditable = 'true';
          td.addEventListener('input', () => {
            const rr = Number(td.dataset.r);
            const cc = Number(td.dataset.c);
            while (rows.length <= rr) rows.push([]);
            const raw = td.textContent || '';
            const num = Number(raw.replace(',', '.'));
            rows[rr][cc] = (raw.trim() !== '' && !isNaN(num) && /^-?\d+([.,]\d+)?$/.test(raw.trim())) ? num : raw;
            hooks.onDirty && hooks.onDirty();
          });
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      wrap.appendChild(table);
      stage.appendChild(wrap);
      applyZoom(hooks.getZoom());
    }

    function applyZoom(z) {
      const tbl = stage.querySelector('.excel-table');
      if (tbl) tbl.style.fontSize = (0.84 * z).toFixed(3) + 'rem';
    }

    names.forEach((name, idx) => {
      const btn = document.createElement('button');
      btn.className = 'sheet-tab' + (idx === 0 ? ' active' : '');
      btn.textContent = name;
      btn.onclick = () => showSheet(idx);
      sheetTabsBar.appendChild(btn);
    });

    showSheet(0);

    return {
      type: 'excel',
      canEdit: true,
      totalPages: names.length,
      setEditMode(on) {
        editMode = on;
        stage.querySelectorAll('.excel-table tbody td:not(.excel-row-num)').forEach((td) => {
          td.contentEditable = on ? 'true' : 'false';
        });
      },
      addRow() {
        const rows = sheetDataCache[activeIdx];
        const cols = Math.max(1, rows.reduce((m, r) => Math.max(m, r.length), 0));
        rows.push(new Array(cols).fill(''));
        showSheet(activeIdx);
        hooks.onDirty && hooks.onDirty();
      },
      async exportEditedBuffer() {
        const outWb = window.XLSX.utils.book_new();
        names.forEach((name, idx) => {
          const ws = window.XLSX.utils.aoa_to_sheet(sheetDataCache[idx]);
          window.XLSX.utils.book_append_sheet(outWb, ws, name);
        });
        const outArr = window.XLSX.write(outWb, { bookType: 'xlsx', type: 'array' });
        return outArr;
      },
      goToPage(p) { showSheet(p - 1); },
      onZoom(z) { applyZoom(z); },
      destroy() {
        sheetTabsBar.classList.add('hidden');
        sheetTabsBar.innerHTML = '';
      }
    };
  }

  /* =========================================================
   * 4. POWERPOINT PPTX ENGINE (Pure JSZip XML + Images + Tables)
   * ========================================================= */
  async function renderPptx(buffer, stage, hooks) {
    const zip = await window.JSZip.loadAsync(buffer);
    const parser = new DOMParser();

    // Determine exact slide order from ppt/presentation.xml + rels
    let slidePaths = [];
    const presFile = zip.file('ppt/presentation.xml');
    const presRelsFile = zip.file('ppt/_rels/presentation.xml.rels');
    if (presFile && presRelsFile) {
      const presDoc = parser.parseFromString(await presFile.async('string'), 'application/xml');
      const relsDoc = parser.parseFromString(await presRelsFile.async('string'), 'application/xml');
      const relMap = {};
      Array.from(relsDoc.getElementsByTagName('Relationship')).forEach((r) => {
        relMap[r.getAttribute('Id')] = r.getAttribute('Target');
      });
      const sldIds = Array.from(presDoc.getElementsByTagName('*')).filter((el) => el.localName === 'sldId');
      for (const s of sldIds) {
        const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
        if (rid && relMap[rid]) {
          let target = relMap[rid].replace(/^\/+/, '');
          if (!target.startsWith('ppt/')) target = 'ppt/' + target;
          slidePaths.push(target);
        }
      }
    }
    if (!slidePaths.length) {
      slidePaths = Object.keys(zip.files)
        .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
        .sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]));
    }

    const total = Math.max(1, slidePaths.length);
    hooks.setPageCount(total, 1);

    stage.innerHTML = '';
    const container = document.createElement('div');
    container.className = 'pptx-container';
    stage.appendChild(container);

    const blobUrls = [];
    const slideEls = [];
    const pptxPatches = []; // { slidePath, oldText, newText }

    for (let i = 0; i < slidePaths.length; i++) {
      const sPath = slidePaths[i];
      const sFile = zip.file(sPath);
      if (!sFile) continue;
      const sXml = parser.parseFromString(await sFile.async('string'), 'application/xml');

      // Slide relationships for embedded images
      const relPath = sPath.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
      const relMap = {};
      const relFile = zip.file(relPath);
      if (relFile) {
        const rDoc = parser.parseFromString(await relFile.async('string'), 'application/xml');
        Array.from(rDoc.getElementsByTagName('Relationship')).forEach((r) => {
          relMap[r.getAttribute('Id')] = r.getAttribute('Target');
        });
      }

      const card = document.createElement('article');
      card.className = 'pptx-slide';
      card.dataset.slidePath = sPath;
      card.innerHTML = `<div class="pptx-slide-head"><span>TRANG TRÌNH CHIẾU ${i + 1} / ${total}</span><span>PPTX</span></div>`;

      // Extract paragraphs grouped by shape
      const shapes = Array.from(sXml.getElementsByTagName('*')).filter((el) => el.localName === 'sp');
      let isFirstHeading = true;
      for (const sp of shapes) {
        const paras = Array.from(sp.getElementsByTagName('*')).filter((el) => el.localName === 'p');
        for (const p of paras) {
          const texts = Array.from(p.getElementsByTagName('*'))
            .filter((el) => el.localName === 't')
            .map((t) => t.textContent || '')
            .join('')
            .trim();
          if (!texts) continue;
          const el = document.createElement(isFirstHeading ? 'h3' : 'p');
          if (isFirstHeading) {
            el.className = 'pptx-slide-title';
            isFirstHeading = false;
          }
          el.textContent = texts;
          card.appendChild(el);
        }
      }

      // Extract tables inside slide
      const tbls = Array.from(sXml.getElementsByTagName('*')).filter((el) => el.localName === 'tbl');
      for (const tbl of tbls) {
        const table = document.createElement('table');
        const rows = Array.from(tbl.childNodes).filter((n) => n.localName === 'tr');
        for (const r of rows) {
          const tr = document.createElement('tr');
          const cells = Array.from(r.childNodes).filter((n) => n.localName === 'tc');
          for (const c of cells) {
            const td = document.createElement('td');
            const txts = Array.from(c.getElementsByTagName('*'))
              .filter((el) => el.localName === 't')
              .map((t) => t.textContent || '')
              .join(' ')
              .trim();
            td.textContent = txts;
            tr.appendChild(td);
          }
          table.appendChild(tr);
        }
        card.appendChild(table);
      }

      // Extract embedded images
      const blips = Array.from(sXml.getElementsByTagName('*')).filter((el) => el.localName === 'blip');
      for (const blip of blips) {
        const embedId = blip.getAttribute('r:embed') ||
          blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
        if (!embedId || !relMap[embedId]) continue;
        const rawTarget = relMap[embedId].replace(/^\.\.\//, 'ppt/');
        const imgFile = zip.file(rawTarget);
        if (!imgFile) continue;
        const blob = await imgFile.async('blob');
        const url = URL.createObjectURL(blob);
        blobUrls.push(url);
        const img = document.createElement('img');
        img.src = url;
        img.alt = `Hình minh họa trang ${i + 1}`;
        card.appendChild(img);
      }

      container.appendChild(card);
      slideEls.push(card);
    }

    function applyZoom(z) {
      container.style.fontSize = (z * 100).toFixed(0) + '%';
      slideEls.forEach((el) => {
        el.style.maxWidth = Math.round(820 * z) + 'px';
      });
    }

    return {
      type: 'pptx',
      canEdit: true,
      totalPages: total,
      setEditMode(on, onPickParagraph) {
        slideEls.forEach((card) => {
          const sPath = card.dataset.slidePath;
          const els = Array.from(card.querySelectorAll('h3, p, td'));
          els.forEach((node) => {
            if (on) {
              node.classList.add('er-editable');
              node._erClick = (ev) => {
                ev.stopPropagation();
                const curText = node.textContent || '';
                onPickParagraph(curText, (newText) => {
                  if (newText !== curText) {
                    pptxPatches.push({ slidePath: sPath, oldText: curText.trim(), newText: newText.trim() });
                    node.textContent = newText;
                    node.classList.add('er-edited');
                    hooks.onDirty && hooks.onDirty();
                  }
                });
              };
              node.addEventListener('click', node._erClick);
            } else {
              node.classList.remove('er-editable');
              if (node._erClick) {
                node.removeEventListener('click', node._erClick);
                delete node._erClick;
              }
            }
          });
        });
      },
      async exportEditedBuffer() {
        const outZip = await window.JSZip.loadAsync(buffer);
        const bySlide = {};
        for (const p of pptxPatches) {
          if (!bySlide[p.slidePath]) bySlide[p.slidePath] = [];
          bySlide[p.slidePath].push(p);
        }
        const ser = new XMLSerializer();
        for (const [sPath, list] of Object.entries(bySlide)) {
          const sf = outZip.file(sPath);
          if (!sf) continue;
          const xdoc = parser.parseFromString(await sf.async('string'), 'application/xml');
          const paras = Array.from(xdoc.getElementsByTagName('*')).filter((el) => el.localName === 'p');
          for (const patch of list) {
            for (const pNode of paras) {
              const tNodes = Array.from(pNode.getElementsByTagName('*')).filter((el) => el.localName === 't');
              if (!tNodes.length) continue;
              const joined = tNodes.map((t) => t.textContent || '').join('').trim();
              if (joined === patch.oldText) {
                tNodes[0].textContent = patch.newText;
                for (let k = 1; k < tNodes.length; k++) tNodes[k].textContent = '';
                break;
              }
            }
          }
          outZip.file(sPath, ser.serializeToString(xdoc));
        }
        return await outZip.generateAsync({ type: 'arraybuffer' });
      },
      goToPage(p) {
        const clamped = Math.max(1, Math.min(total, p));
        if (slideEls[clamped - 1]) {
          slideEls[clamped - 1].scrollIntoView({ behavior: 'smooth', block: 'start' });
          hooks.onCurrentPage(clamped);
        }
      },
      onZoom(z) { applyZoom(z); },
      destroy() {
        blobUrls.forEach((u) => URL.revokeObjectURL(u));
      }
    };
  }

  /* =========================================================
   * 5. PLAIN TEXT / MARKDOWN ENGINE
   * ========================================================= */
  async function renderText(buffer, stage, hooks) {
    const decoder = new TextDecoder('utf-8');
    const text = decoder.decode(new Uint8Array(buffer));
    stage.innerHTML = '';
    const pre = document.createElement('div');
    pre.className = 'text-paper';
    pre.textContent = text;
    stage.appendChild(pre);
    hooks.setPageCount(1, 1);

    return {
      type: 'text',
      canEdit: true,
      totalPages: 1,
      setEditMode(on) {
        pre.contentEditable = on ? 'true' : 'false';
        pre.style.outline = on ? '2px dashed #2563eb' : 'none';
        if (on && !pre._erInput) {
          pre._erInput = () => hooks.onDirty && hooks.onDirty();
          pre.addEventListener('input', pre._erInput);
        }
      },
      async exportEditedBuffer() {
        return new TextEncoder().encode(pre.textContent || '').buffer;
      },
      goToPage() {},
      onZoom(z) { pre.style.fontSize = (0.88 * z).toFixed(3) + 'rem'; },
      destroy() {}
    };
  }

  return { renderPdf, renderDocx, renderExcel, renderPptx, renderText };
})();
