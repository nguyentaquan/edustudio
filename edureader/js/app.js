/**
 * EduReader Main Controller — 100% Offline, Mobile-first (Samsung A51 ready)
 * Includes native bridge window.EduReaderOpenBase64 for Android APK Intent handling.
 */
(function () {
  const $ = (id) => document.getElementById(id);

  const el = {
    btnHome: $('btnHome'),
    headerTitle: $('headerTitle'),
    headerSub: $('headerSub'),
    btnTabsToggle: $('btnTabsToggle'),
    docTabsBar: $('docTabsBar'),
    docTabsList: $('docTabsList'),
    btnAddMoreTab: $('btnAddMoreTab'),
    btnCloseAllTabs: $('btnCloseAllTabs'),
    btnOpenFileHero: $('btnOpenFileHero'),
    btnInstallPwa: $('btnInstallPwa'),
    btnEditDoc: $('btnEditDoc'),
    btnSaveDoc: $('btnSaveDoc'),
    btnPrintDoc: $('btnPrintDoc'),
    btnToggleSearch: $('btnToggleSearch'),
    btnDocxMode: $('btnDocxMode'),
    editBanner: $('editBanner'),
    editBannerText: $('editBannerText'),
    btnQuickCopy: $('btnQuickCopy'),
    btnQuickPaste: $('btnQuickPaste'),
    btnAddExcelRow: $('btnAddExcelRow'),
    editModal: $('editModal'),
    editModalInput: $('editModalInput'),
    btnModalCopy: $('btnModalCopy'),
    btnModalPaste: $('btnModalPaste'),
    btnEditModalClose: $('btnEditModalClose'),
    btnEditModalCancel: $('btnEditModalCancel'),
    btnEditModalApply: $('btnEditModalApply'),
    btnTheme: $('btnTheme'),
    searchBar: $('searchBar'),
    searchInput: $('searchInput'),
    searchCount: $('searchCount'),
    btnSearchPrev: $('btnSearchPrev'),
    btnSearchNext: $('btnSearchNext'),
    btnSearchClose: $('btnSearchClose'),
    homeView: $('homeView'),
    dropZone: $('dropZone'),
    recentList: $('recentList'),
    btnClearRecent: $('btnClearRecent'),
    readerView: $('readerView'),
    sheetTabsBar: $('sheetTabsBar'),
    loadingBox: $('loadingBox'),
    loadingText: $('loadingText'),
    docStage: $('docStage'),
    readerBar: $('readerBar'),
    btnZoomOut: $('btnZoomOut'),
    btnZoomIn: $('btnZoomIn'),
    btnZoomReset: $('btnZoomReset'),
    zoomLabel: $('zoomLabel'),
    pageNavGroup: $('pageNavGroup'),
    btnPrevPage: $('btnPrevPage'),
    btnNextPage: $('btnNextPage'),
    pageInput: $('pageInput'),
    pageTotal: $('pageTotal'),
    btnScrollTop: $('btnScrollTop'),
    fileInput: $('fileInput'),
    toast: $('toast'),
    offlineStatus: $('offlineStatus')
  };

  let activeReader = null;
  let activeFileName = '';
  let activeExt = '';
  let isEditMode = false;
  let isDirty = false;
  let modalApplyCb = null;
  let lastFocusedEditable = null;
  let openTabs = []; // [{ id, name, ext, buffer }]
  let activeTabId = null;
  let currentZoom = 1.0;
  let currentPage = 1;
  let totalPages = 1;
  let searchMarks = [];
  let searchIdx = -1;
  let deferredInstallPrompt = null;

  const THEMES = ['light', 'sepia', 'dark'];
  const THEME_ICONS = { light: '☀️', sepia: '📜', dark: '🌙' };

  function showToast(msg, ms = 2400) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.toast.classList.add('hidden'), ms);
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function getExt(name) {
    const m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return m ? m[1] : '';
  }

  function badgeClass(ext) {
    if (ext === 'pdf') return 'pdf';
    if (ext === 'docx' || ext === 'doc') return 'docx';
    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') return 'xlsx';
    if (ext === 'pptx' || ext === 'ppt') return 'pptx';
    return 'txt';
  }

  /* =========================================================
   * THEME
   * ========================================================= */
  function applyTheme(t) {
    const theme = THEMES.includes(t) ? t : 'light';
    document.body.setAttribute('data-theme', theme);
    el.btnTheme.textContent = THEME_ICONS[theme];
    try { localStorage.setItem('edureader_theme', theme); } catch (_) {}
  }

  el.btnTheme.addEventListener('click', () => {
    const cur = document.body.getAttribute('data-theme') || 'light';
    const next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
    applyTheme(next);
    const label = next === 'light' ? 'Nền Sáng' : next === 'sepia' ? 'Nền Giấy vàng dịu mắt' : 'Chế độ Ban đêm';
    showToast(label, 1400);
  });

  applyTheme(localStorage.getItem('edureader_theme') || 'light');

  /* =========================================================
   * RECENT FILES LIST
   * ========================================================= */
  async function refreshRecent() {
    const list = await window.EduReaderStorage.listRecent();
    el.btnClearRecent.classList.toggle('hidden', list.length === 0);
    if (!list.length) {
      el.recentList.innerHTML = '<div class="empty-state">Chưa có tệp nào được mở. Chạm nút <b>Chọn tệp</b> phía trên để bắt đầu đọc.</div>';
      return;
    }
    el.recentList.innerHTML = '';
    for (const item of list) {
      const row = document.createElement('div');
      row.className = 'recent-item';
      const dt = new Date(item.openedAt);
      const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')} ${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
      row.innerHTML = `
        <span class="fmt-badge ${badgeClass(item.ext)}">${(item.ext || 'FILE').toUpperCase()}</span>
        <div class="recent-info">
          <div class="recent-name"></div>
          <div class="recent-meta">${formatBytes(item.size)} • Mở lúc ${timeStr}</div>
        </div>
        <button class="recent-del" title="Xóa khỏi lịch sử">✕</button>
      `;
      row.querySelector('.recent-name').textContent = item.name;
      row.addEventListener('click', async (ev) => {
        if (ev.target.closest('.recent-del')) return;
        const full = await window.EduReaderStorage.getRecent(item.id);
        if (full && full.data) {
          openBuffer(full.name, full.data, false);
        } else {
          showToast('Không tìm thấy dữ liệu tệp trong bộ nhớ tạm.');
        }
      });
      row.querySelector('.recent-del').addEventListener('click', async (ev) => {
        ev.stopPropagation();
        await window.EduReaderStorage.deleteRecent(item.id);
        refreshRecent();
      });
      el.recentList.appendChild(row);
    }
  }

  el.btnClearRecent.addEventListener('click', async () => {
    await window.EduReaderStorage.clearAll();
    refreshRecent();
    showToast('Đã xóa toàn bộ lịch sử tệp vừa mở.');
  });

  /* =========================================================
   * NAVIGATION: HOME <-> READER
   * ========================================================= */
  function showHome() {
    closeSearch();
    if (activeReader) {
      try { activeReader.destroy(); } catch (_) {}
      activeReader = null;
    }
    el.docStage.innerHTML = '';
    el.readerView.classList.add('hidden');
    el.readerBar.classList.add('hidden');
    el.btnHome.classList.add('hidden');
    el.btnEditDoc.classList.add('hidden');
    el.btnSaveDoc.classList.add('hidden');
    el.editBanner.classList.add('hidden');
    el.btnAddExcelRow.classList.add('hidden');
    el.btnPrintDoc.classList.add('hidden');
    el.btnToggleSearch.classList.add('hidden');
    el.btnDocxMode.classList.add('hidden');
    isEditMode = false;
    isDirty = false;
    el.homeView.classList.remove('hidden');
    el.headerTitle.textContent = 'EduReader v1.2.0';
    el.headerSub.textContent = 'PDF • Word • Excel • PowerPoint';
    activeTabId = null;
    renderDocTabs();
    refreshRecent();
  }

  el.btnHome.addEventListener('click', showHome);

  /* =========================================================
   * MULTI-FILE TAB MANAGER (Open / Switch / Close multiple files)
   * ========================================================= */
  function renderDocTabs() {
    el.btnTabsToggle.textContent = `📑 Tệp (${openTabs.length})`;
    el.docTabsList.innerHTML = '';
    if (!openTabs.length) {
      el.docTabsBar.classList.add('hidden');
      return;
    }
    for (const tab of openTabs) {
      const chip = document.createElement('div');
      chip.className = 'doc-tab-item' + (tab.id === activeTabId ? ' active' : '');
      chip.innerHTML = `<span class="doc-tab-name"></span><button class="doc-tab-close" title="Đóng tệp này">✕</button>`;
      chip.querySelector('.doc-tab-name').textContent = tab.name;
      chip.addEventListener('click', (ev) => {
        if (ev.target.closest('.doc-tab-close')) return;
        if (tab.id !== activeTabId) {
          activeTabId = tab.id;
          openBuffer(tab.name, tab.buffer, false, tab.id);
        } else if (el.readerView.classList.contains('hidden')) {
          openBuffer(tab.name, tab.buffer, false, tab.id);
        }
      });
      chip.querySelector('.doc-tab-close').addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeTab(tab.id);
      });
      el.docTabsList.appendChild(chip);
    }
  }

  function closeTab(tabId) {
    const idx = openTabs.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    openTabs.splice(idx, 1);
    if (activeTabId === tabId) {
      if (openTabs.length) {
        const next = openTabs[Math.max(0, idx - 1)];
        activeTabId = next.id;
        openBuffer(next.name, next.buffer, false, next.id);
      } else {
        showHome();
      }
    } else {
      renderDocTabs();
    }
  }

  el.btnTabsToggle.addEventListener('click', () => {
    if (!openTabs.length) {
      el.fileInput.click();
      return;
    }
    el.docTabsBar.classList.toggle('hidden');
  });

  el.btnAddMoreTab.addEventListener('click', () => el.fileInput.click());

  el.btnCloseAllTabs.addEventListener('click', () => {
    openTabs = [];
    activeTabId = null;
    showHome();
    showToast('Đã đóng tất cả các tệp đang mở.');
  });

  /* =========================================================
   * OPEN FILE PIPELINE
   * ========================================================= */
  async function openBuffer(fileName, buffer, shouldSave = true, existingTabId = null) {
    const ext = getExt(fileName);
    const supported = ['pdf', 'docx', 'xlsx', 'xls', 'csv', 'pptx', 'txt', 'md', 'json'];
    if (!supported.includes(ext)) {
      if (ext === 'doc' || ext === 'ppt') {
        showToast(`Định dạng cũ .${ext} (Office 97-2003): hãy lưu sang .${ext}x hoặc .pdf để đọc nét nhất.`, 4200);
        return;
      }
      showToast(`Chưa hỗ trợ định dạng .${ext || '?'} — hãy chọn PDF, DOCX, XLSX, XLS hoặc PPTX.`, 3500);
      return;
    }

    // Register or reuse multi-file tab
    const tabId = existingTabId || `${fileName}__${buffer.byteLength}`;
    let tab = openTabs.find((t) => t.id === tabId);
    if (!tab) {
      tab = { id: tabId, name: fileName, ext, buffer: buffer.slice(0) };
      openTabs.push(tab);
    }
    activeTabId = tab.id;
    renderDocTabs();
    el.docTabsBar.classList.remove('hidden');

    if (activeReader) {
      try { activeReader.destroy(); } catch (_) {}
      activeReader = null;
    }
    closeSearch();
    currentZoom = 1.0;
    isEditMode = false;
    isDirty = false;
    activeFileName = fileName;
    activeExt = ext;
    el.zoomLabel.textContent = '100%';
    el.editBanner.classList.add('hidden');
    el.btnAddExcelRow.classList.add('hidden');
    el.btnSaveDoc.classList.add('hidden');
    el.btnEditDoc.classList.remove('active');
    el.btnEditDoc.textContent = '✏️ Sửa';

    el.homeView.classList.add('hidden');
    el.readerView.classList.remove('hidden');
    el.readerBar.classList.remove('hidden');
    el.btnHome.classList.remove('hidden');
    el.btnPrintDoc.classList.remove('hidden');
    el.btnToggleSearch.classList.remove('hidden');
    el.btnDocxMode.classList.toggle('hidden', ext !== 'docx');
    el.btnDocxMode.textContent = '📱 Gọn';
    el.btnEditDoc.classList.toggle('hidden', ext === 'pdf');
    el.headerTitle.textContent = fileName;
    el.headerSub.textContent = `${ext.toUpperCase()} • ${formatBytes(buffer.byteLength)} • Ngoại tuyến`;
    el.loadingBox.classList.remove('hidden');
    el.loadingText.textContent = `Đang mở ${fileName}...`;

    const hooks = {
      setPageCount(total, cur) {
        totalPages = total;
        currentPage = cur;
        el.pageInput.max = String(total);
        el.pageInput.value = String(cur);
        el.pageTotal.textContent = `/ ${total}`;
        el.pageNavGroup.classList.toggle('hidden', total <= 1);
      },
      onCurrentPage(p) {
        currentPage = p;
        el.pageInput.value = String(p);
      },
      getCurrentPage() { return currentPage; },
      getZoom() { return currentZoom; },
      onDirty() {
        isDirty = true;
        el.btnSaveDoc.classList.remove('hidden');
      }
    };

    try {
      const engines = window.EduReaderEngines;
      if (ext === 'pdf') {
        activeReader = await engines.renderPdf(buffer, el.docStage, hooks);
      } else if (ext === 'docx') {
        activeReader = await engines.renderDocx(buffer, el.docStage, hooks);
      } else if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
        activeReader = await engines.renderExcel(buffer, el.docStage, hooks, el.sheetTabsBar);
      } else if (ext === 'pptx') {
        activeReader = await engines.renderPptx(buffer, el.docStage, hooks);
      } else {
        activeReader = await engines.renderText(buffer, el.docStage, hooks);
      }
      el.docStage.scrollTop = 0;
      if (shouldSave) {
        window.EduReaderStorage.saveRecent(fileName, ext, buffer, 1);
      }
    } catch (err) {
      console.error('EduReader open error:', err);
      el.docStage.innerHTML = `<div class="empty-state" style="margin:24px auto;max-width:460px;">⚠️ Không thể đọc tệp <b>${fileName}</b>.<br/><small>${err.message || err}</small></div>`;
      showToast('Không thể mở tệp này. Vui lòng kiểm tra tệp có bị hỏng hoặc đặt mật khẩu không.', 4000);
    } finally {
      el.loadingBox.classList.add('hidden');
    }
  }

  function handleFileObject(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => openBuffer(file.name, reader.result, true);
    reader.onerror = () => showToast('Lỗi đọc tệp từ bộ nhớ máy.');
    reader.readAsArrayBuffer(file);
  }

  el.btnOpenFileHero.addEventListener('click', () => el.fileInput.click());
  el.fileInput.addEventListener('change', (e) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    files.forEach((f) => handleFileObject(f));
    el.fileInput.value = '';
  });

  // Drag & drop on desktop
  ['dragenter', 'dragover'].forEach((ev) => {
    el.dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      el.dropZone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    el.dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      el.dropZone.classList.remove('dragover');
    });
  });
  el.dropZone.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleFileObject(f);
  });

  /* =========================================================
   * ZOOM & PAGE NAVIGATION
   * ========================================================= */
  function setZoom(z) {
    currentZoom = Math.max(0.6, Math.min(2.5, Math.round(z * 100) / 100));
    el.zoomLabel.textContent = Math.round(currentZoom * 100) + '%';
    if (activeReader && activeReader.onZoom) activeReader.onZoom(currentZoom);
  }

  el.btnZoomIn.addEventListener('click', () => setZoom(currentZoom + 0.15));
  el.btnZoomOut.addEventListener('click', () => setZoom(currentZoom - 0.15));
  el.btnZoomReset.addEventListener('click', () => setZoom(1.0));

  el.btnPrevPage.addEventListener('click', () => {
    if (activeReader) activeReader.goToPage(currentPage - 1);
  });
  el.btnNextPage.addEventListener('click', () => {
    if (activeReader) activeReader.goToPage(currentPage + 1);
  });
  el.pageInput.addEventListener('change', () => {
    const p = parseInt(el.pageInput.value, 10);
    if (!isNaN(p) && activeReader) activeReader.goToPage(p);
  });
  el.btnScrollTop.addEventListener('click', () => {
    el.docStage.scrollTo({ top: 0, behavior: 'smooth' });
  });

  el.btnDocxMode.addEventListener('click', () => {
    if (!activeReader || !activeReader.toggleReflow) return;
    const isReflow = activeReader.toggleReflow();
    el.btnDocxMode.textContent = isReflow ? '📄 Gốc A4' : '📱 Gọn';
    showToast(isReflow ? 'Chế độ Đọc di động (tự co gọn bảng & chữ to)' : 'Chế độ Trang A4 gốc (đủ 100% chiều ngang)', 1800);
  });

  el.btnPrintDoc.addEventListener('click', () => {
    const title = el.headerTitle.textContent || 'EduReader_Document';
    if (window.AndroidBridge && typeof window.AndroidBridge.printPage === 'function') {
      window.AndroidBridge.printPage(title);
    } else {
      window.print();
    }
  });

  /* =========================================================
   * COPY / PASTE CLIPBOARD (Works on Web + Android WebView APK)
   * ========================================================= */
  async function copyToClipboard(text) {
    const val = String(text || '');
    if (!val) {
      showToast('Chưa có nội dung để sao chép.');
      return;
    }
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.copyText === 'function') {
        window.AndroidBridge.copyText(val);
        showToast('📋 Đã sao chép vào bộ nhớ tạm!', 1600);
        return;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(val);
        showToast('📋 Đã sao chép vào bộ nhớ tạm!', 1600);
        return;
      }
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('📋 Đã sao chép!', 1600);
    } catch (_) {
      showToast('Không thể sao chép tự động trên thiết bị này.');
    }
  }

  async function readFromClipboard() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.pasteText === 'function') {
        return window.AndroidBridge.pasteText() || '';
      }
      if (navigator.clipboard && navigator.clipboard.readText) {
        return await navigator.clipboard.readText();
      }
    } catch (_) {}
    return '';
  }

  // Track last focused contenteditable cell (for Excel/Text Copy & Paste buttons)
  el.docStage.addEventListener('focusin', (e) => {
    if (e.target && e.target.isContentEditable) {
      lastFocusedEditable = e.target;
    }
  });

  el.btnQuickCopy.addEventListener('click', () => {
    const sel = window.getSelection ? window.getSelection().toString() : '';
    const txt = sel || (lastFocusedEditable ? lastFocusedEditable.textContent : '');
    copyToClipboard(txt);
  });

  el.btnQuickPaste.addEventListener('click', async () => {
    const clip = await readFromClipboard();
    if (!clip) {
      showToast('Bộ nhớ tạm đang trống.');
      return;
    }
    if (lastFocusedEditable && lastFocusedEditable.isContentEditable) {
      lastFocusedEditable.focus();
      if (!document.execCommand('insertText', false, clip)) {
        lastFocusedEditable.textContent = (lastFocusedEditable.textContent || '') + clip;
      }
      lastFocusedEditable.dispatchEvent(new Event('input', { bubbles: true }));
      showToast('📌 Đã dán nội dung!', 1500);
    } else {
      showToast('Hãy chạm vào ô cần dán trước rồi bấm Paste.');
    }
  });

  el.btnModalCopy.addEventListener('click', () => {
    const ta = el.editModalInput;
    const sel = ta.value.substring(ta.selectionStart, ta.selectionEnd);
    copyToClipboard(sel || ta.value);
  });

  el.btnModalPaste.addEventListener('click', async () => {
    const clip = await readFromClipboard();
    if (!clip) {
      showToast('Bộ nhớ tạm đang trống.');
      return;
    }
    const ta = el.editModalInput;
    const start = ta.selectionStart || 0;
    const end = ta.selectionEnd || 0;
    ta.value = ta.value.slice(0, start) + clip + ta.value.slice(end);
    ta.selectionStart = ta.selectionEnd = start + clip.length;
    ta.focus();
    showToast('📌 Đã dán!', 1400);
  });

  /* =========================================================
   * SAFE EDIT & EXPORT (Word, Excel, PPTX, Text)
   * ========================================================= */
  function openEditModal(curText, onApply) {
    modalApplyCb = onApply;
    el.editModalInput.value = curText;
    el.editModal.classList.remove('hidden');
    setTimeout(() => el.editModalInput.focus(), 50);
  }

  function closeEditModal() {
    el.editModal.classList.add('hidden');
    modalApplyCb = null;
  }

  el.btnEditModalClose.addEventListener('click', closeEditModal);
  el.btnEditModalCancel.addEventListener('click', closeEditModal);
  el.btnEditModalApply.addEventListener('click', () => {
    if (modalApplyCb) modalApplyCb(el.editModalInput.value);
    closeEditModal();
  });

  el.btnEditDoc.addEventListener('click', () => {
    if (!activeReader || !activeReader.canEdit) {
      showToast('Định dạng này chỉ hỗ trợ xem/in.');
      return;
    }
    isEditMode = !isEditMode;
    el.btnEditDoc.classList.toggle('active', isEditMode);
    el.btnEditDoc.textContent = isEditMode ? '✓ Xong' : '✏️ Sửa';
    el.editBanner.classList.toggle('hidden', !isEditMode);
    el.btnAddExcelRow.classList.toggle('hidden', !(isEditMode && activeReader.type === 'excel'));
    if (activeReader.type === 'excel') {
      el.editBannerText.textContent = '✏️ Chạm trực tiếp vào ô để sửa số liệu/chữ, xong bấm 💾 Lưu.';
    } else if (activeReader.type === 'text') {
      el.editBannerText.textContent = '✏️ Gõ sửa trực tiếp văn bản bên dưới, xong bấm 💾 Lưu.';
    } else {
      el.editBannerText.textContent = '✏️ Chạm vào đoạn văn bản/ô bảng muốn sửa (giữ nguyên 100% khung bảng & công thức Toán).';
    }
    activeReader.setEditMode(isEditMode, openEditModal);
  });

  el.btnAddExcelRow.addEventListener('click', () => {
    if (activeReader && activeReader.addRow) {
      activeReader.addRow();
      showToast('Đã thêm 1 dòng mới vào cuối bảng.');
    }
  });

  function arrayBufferToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function mimeForExt(ext) {
    if (ext === 'docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (ext === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (ext === 'pptx') return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    return 'text/plain';
  }

  el.btnSaveDoc.addEventListener('click', async () => {
    if (!activeReader || !activeReader.exportEditedBuffer) return;
    try {
      el.loadingBox.classList.remove('hidden');
      el.loadingText.textContent = 'Đang xuất tệp đã chỉnh sửa...';
      const outBuf = await activeReader.exportEditedBuffer();
      const outExt = (activeExt === 'xls' || activeExt === 'csv') ? 'xlsx' : activeExt;
      const baseName = activeFileName.replace(/\.[^.]+$/, '');
      const outName = `${baseName}_da_sua.${outExt}`;
      const mime = mimeForExt(outExt);

      // Update local recent storage too
      window.EduReaderStorage.saveRecent(outName, outExt, outBuf, currentPage);

      if (window.AndroidBridge && typeof window.AndroidBridge.saveFileBase64 === 'function') {
        const b64 = arrayBufferToBase64(outBuf);
        window.AndroidBridge.saveFileBase64(outName, mime, b64);
      } else {
        const blob = new Blob([outBuf], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = outName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast(`Đã lưu tệp: ${outName}`, 3200);
      }
      isDirty = false;
    } catch (err) {
      console.error('Save error:', err);
      showToast('Lỗi khi xuất tệp: ' + (err.message || err), 3500);
    } finally {
      el.loadingBox.classList.add('hidden');
    }
  });

  /* =========================================================
   * IN-DOCUMENT SEARCH
   * ========================================================= */
  function clearDomHighlights() {
    const marks = el.docStage.querySelectorAll('mark.er-hl');
    marks.forEach((m) => {
      const parent = m.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(m.textContent), m);
        parent.normalize();
      }
    });
    searchMarks = [];
    searchIdx = -1;
    el.searchCount.textContent = '0/0';
  }

  function closeSearch() {
    clearDomHighlights();
    el.searchInput.value = '';
    el.searchBar.classList.add('hidden');
  }

  async function runSearch() {
    const q = el.searchInput.value.trim();
    clearDomHighlights();
    if (!q || !activeReader) return;

    if (activeReader.type === 'pdf' && activeReader.search) {
      const matches = await activeReader.search(q);
      searchMarks = matches;
      if (!matches.length) {
        el.searchCount.textContent = '0/0';
        showToast('Không tìm thấy từ khóa trong PDF.');
        return;
      }
      searchIdx = 0;
      el.searchCount.textContent = `1/${matches.length}`;
      activeReader.goToPage(matches[0].page);
      showToast(`Tìm thấy trên ${matches.length} trang PDF.`);
      return;
    }

    // DOM highlight for Word, Excel, PPTX, Text
    const qLower = q.toLowerCase();
    const walker = document.createTreeWalker(el.docStage, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && node.nodeValue.toLowerCase().includes(qLower)) {
        textNodes.push(node);
      }
    }
    for (const tn of textNodes) {
      const val = tn.nodeValue;
      const lower = val.toLowerCase();
      let pos = 0;
      const frag = document.createDocumentFragment();
      while (true) {
        const hit = lower.indexOf(qLower, pos);
        if (hit === -1) {
          frag.appendChild(document.createTextNode(val.slice(pos)));
          break;
        }
        if (hit > pos) frag.appendChild(document.createTextNode(val.slice(pos, hit)));
        const mark = document.createElement('mark');
        mark.className = 'er-hl';
        mark.textContent = val.slice(hit, hit + q.length);
        frag.appendChild(mark);
        searchMarks.push(mark);
        pos = hit + q.length;
      }
      tn.parentNode.replaceChild(frag, tn);
    }

    if (searchMarks.length) {
      jumpSearch(0);
    } else {
      el.searchCount.textContent = '0/0';
      showToast('Không tìm thấy từ khóa.');
    }
  }

  function jumpSearch(nextIdx) {
    if (!searchMarks.length) return;
    if (activeReader && activeReader.type === 'pdf') {
      searchIdx = (nextIdx + searchMarks.length) % searchMarks.length;
      el.searchCount.textContent = `${searchIdx + 1}/${searchMarks.length}`;
      activeReader.goToPage(searchMarks[searchIdx].page);
      return;
    }
    if (searchIdx >= 0 && searchMarks[searchIdx]) {
      searchMarks[searchIdx].classList.remove('active');
    }
    searchIdx = (nextIdx + searchMarks.length) % searchMarks.length;
    const target = searchMarks[searchIdx];
    target.classList.add('active');
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.searchCount.textContent = `${searchIdx + 1}/${searchMarks.length}`;
  }

  el.btnToggleSearch.addEventListener('click', () => {
    const willShow = el.searchBar.classList.contains('hidden');
    el.searchBar.classList.toggle('hidden', !willShow);
    if (willShow) el.searchInput.focus();
    else closeSearch();
  });
  el.btnSearchClose.addEventListener('click', closeSearch);
  el.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runSearch();
  });
  el.btnSearchNext.addEventListener('click', () => {
    if (!searchMarks.length) runSearch();
    else jumpSearch(searchIdx + 1);
  });
  el.btnSearchPrev.addEventListener('click', () => {
    if (!searchMarks.length) runSearch();
    else jumpSearch(searchIdx - 1);
  });

  /* =========================================================
   * PWA INSTALL + SERVICE WORKER + FILE HANDLER + APK BRIDGE
   * ========================================================= */
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    el.btnInstallPwa.classList.remove('hidden');
  });

  el.btnInstallPwa.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    el.btnInstallPwa.classList.add('hidden');
  });

  const isNativeApk = !!(window.AndroidBridge || location.hostname === 'appassets.androidplatform.net');

  if ('serviceWorker' in navigator) {
    if (isNativeApk) {
      // Inside Android APK: assets are already 100% bundled offline.
      // Unregister any old SW & clear caches so APK updates ALWAYS show immediately!
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister());
      });
      if ('caches' in window) {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
      }
      el.offlineStatus.textContent = '🟢 Ứng dụng Android Offline 100% (v1.2.0)';
    } else {
      navigator.serviceWorker.register('/edureader/sw.js', { scope: '/edureader' })
        .then(() => {
          el.offlineStatus.textContent = '🟢 Đã kích hoạt chế độ Offline 100% — Đọc được cả khi tắt mạng (v1.2.0)';
        })
        .catch(() => {});
    }
  }

  // PWA File Handling API (Desktop & Android Chrome)
  if ('launchQueue' in window) {
    window.launchQueue.setConsumer(async (launchParams) => {
      if (launchParams.files && launchParams.files.length) {
        const handle = launchParams.files[0];
        const file = await handle.getFile();
        handleFileObject(file);
      }
    });
  }

  // Native Android APK Bridge (used by EduReader.apk when opening from Zalo/Drive/Files)
  window.EduReaderOpenBase64 = function (fileName, base64Data) {
    try {
      const binStr = atob(base64Data);
      const len = binStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
      openBuffer(fileName || 'tai-lieu.pdf', bytes.buffer, true);
    } catch (e) {
      showToast('Không thể nhận tệp từ hệ thống Android.');
    }
  };

  // Init recent files
  refreshRecent();
})();
