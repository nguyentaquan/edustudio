/**
 * EduSketch Main Controller
 * Tối ưu cảm ứng mượt cho Samsung Galaxy A51 & PC/Laptop
 */
(function () {
  const STORAGE_KEY = 'edusketch_board_state_v1';

  const canvas = document.getElementById('boardCanvas');
  const ctx = canvas.getContext('2d');
  const stage = document.getElementById('stage');
  const statusPill = document.getElementById('statusPill');
  const emptyHint = document.getElementById('emptyHint');
  const selectionBar = document.getElementById('selectionBar');
  const aiCompareBar = document.getElementById('aiCompareBar');

  const btnUndo = document.getElementById('btnUndo');
  const btnRedo = document.getElementById('btnRedo');
  const btnGrid = document.getElementById('btnGrid');
  const btnExport = document.getElementById('btnExport');
  const btnSettings = document.getElementById('btnSettings');
  const btnDashed = document.getElementById('btnDashed');
  const dashLabel = document.getElementById('dashLabel');
  const btnArrow = document.getElementById('btnArrow');
  const arrowSample = document.getElementById('arrowSample');
  const arrowLabel = document.getElementById('arrowLabel');
  const btnClear = document.getElementById('btnClear');
  const btnSelDash = document.getElementById('btnSelDash');
  const btnSelArrow = document.getElementById('btnSelArrow');
  const btnSelFlip = document.getElementById('btnSelFlip');
  const btnSelDelete = document.getElementById('btnSelDelete');
  const btnInstallPwa = document.getElementById('btnInstallPwa');
  const btnToggleOriginal = document.getElementById('btnToggleOriginal');
  const btnKeepAi = document.getElementById('btnKeepAi');
  const btnDiscardAi = document.getElementById('btnDiscardAi');

  let dpr = Math.max(1, window.devicePixelRatio || 1);
  let width = 0, height = 0;

  let objects = [];
  let history = [];
  let redoStack = [];
  let selectedId = null;

  let currentTool = 'auto'; // 'auto' | 'freehand' | 'select' | 'eraser'
  let currentStyle = { color: '#111827', width: 3, dashed: false, arrow: 'none' }; // arrow: 'none' | 'end' | 'both'
  let showGrid = true;
  let deferredInstallPrompt = null;

  // Live interaction state
  let isPointerDown = false;
  let activePointerId = null;
  let currentPoints = [];
  let dragMode = null; // 'move' | 'handle'
  let dragHandleIdx = -1;
  let lastDragPt = null;

  // AI SVG overlay state (Before/After comparison)
  let aiSvgPreview = null; // { svg, img, x, y, w, h, showOriginal: false }
  let lastMathItems = [];

  function setStatus(msg) {
    statusPill.textContent = msg;
  }

  function snapshot() {
    history.push(JSON.stringify(objects));
    if (history.length > 50) history.shift();
    redoStack = [];
    updateHistoryButtons();
    persistBoard();
  }

  function updateHistoryButtons() {
    btnUndo.disabled = history.length === 0;
    btnRedo.disabled = redoStack.length === 0;
  }

  function persistBoard() {
    try {
      const serializable = objects.map(o => {
        if (o.type === 'svgOverlay') {
          const { _img, ...rest } = o;
          return rest;
        }
        return o;
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
    } catch (_) {}
  }

  function restoreBoard() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        objects = parsed;
        for (const o of objects) {
          if (o.type === 'svgOverlay' && o.svg) {
            hydrateSvgObject(o);
          }
        }
      }
    } catch (_) {}
  }

  function hydrateSvgObject(obj) {
    const img = new Image();
    const blob = new Blob([obj.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      obj._img = img;
      URL.revokeObjectURL(url);
      render();
    };
    img.src = url;
  }

  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    width = Math.max(100, Math.floor(rect.width));
    height = Math.max(100, Math.floor(rect.height));
    dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    render();
  }

  function drawGrid(targetCtx, w, h) {
    const step = 28;
    targetCtx.save();
    targetCtx.strokeStyle = '#EEF2F6';
    targetCtx.lineWidth = 1;
    targetCtx.beginPath();
    for (let x = step; x < w; x += step) {
      targetCtx.moveTo(x + 0.5, 0);
      targetCtx.lineTo(x + 0.5, h);
    }
    for (let y = step; y < h; y += step) {
      targetCtx.moveTo(0, y + 0.5);
      targetCtx.lineTo(w, y + 0.5);
    }
    targetCtx.stroke();
    targetCtx.restore();
  }

  function getArrowHeadTriangle(fromPt, toPt, lineWidth) {
    const dx = toPt.x - fromPt.x;
    const dy = toPt.y - fromPt.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return null;
    const ux = dx / len, uy = dy / len;
    const headLen = Math.min(len * 0.45, Math.max(12, (lineWidth || 3) * 4.2));
    const halfW = headLen * 0.34;
    const baseX = toPt.x - ux * headLen;
    const baseY = toPt.y - uy * headLen;
    const left = { x: baseX - uy * halfW, y: baseY + ux * halfW };
    const right = { x: baseX + uy * halfW, y: baseY - ux * halfW };
    const shaftStop = { x: toPt.x - ux * headLen * 0.72, y: toPt.y - uy * headLen * 0.72 };
    return { tip: toPt, left, right, shaftStop };
  }

  function drawArrowHead(targetCtx, tri, color) {
    if (!tri) return;
    targetCtx.save();
    targetCtx.setLineDash([]);
    targetCtx.fillStyle = color || '#111827';
    targetCtx.beginPath();
    targetCtx.moveTo(tri.tip.x, tri.tip.y);
    targetCtx.lineTo(tri.left.x, tri.left.y);
    targetCtx.lineTo(tri.right.x, tri.right.y);
    targetCtx.closePath();
    targetCtx.fill();
    targetCtx.restore();
  }

  function drawObject(targetCtx, obj, isSelected) {
    targetCtx.save();
    targetCtx.strokeStyle = obj.color || '#111827';
    targetCtx.fillStyle = obj.color || '#111827';
    targetCtx.lineWidth = obj.width || 3;
    targetCtx.lineCap = 'round';
    targetCtx.lineJoin = 'round';
    if (obj.dashed) {
      targetCtx.setLineDash([8, 6]);
    } else {
      targetCtx.setLineDash([]);
    }

    if (obj.type === 'line' || obj.type === 'arrow') {
      const arrowMode = obj.type === 'arrow' ? 'end' : (obj.arrow || 'none');
      let startPt = obj.p1, endPt = obj.p2;
      let triEnd = null, triStart = null;
      if (arrowMode === 'end' || arrowMode === 'both') {
        triEnd = getArrowHeadTriangle(obj.p1, obj.p2, obj.width);
        if (triEnd) endPt = triEnd.shaftStop;
      }
      if (arrowMode === 'both') {
        triStart = getArrowHeadTriangle(obj.p2, obj.p1, obj.width);
        if (triStart) startPt = triStart.shaftStop;
      }
      targetCtx.beginPath();
      targetCtx.moveTo(startPt.x, startPt.y);
      targetCtx.lineTo(endPt.x, endPt.y);
      targetCtx.stroke();
      if (triEnd) drawArrowHead(targetCtx, triEnd, obj.color);
      if (triStart) drawArrowHead(targetCtx, triStart, obj.color);
    } else if (obj.type === 'polygon' || obj.type === 'polyline') {
      if (obj.points.length >= 2) {
        targetCtx.beginPath();
        targetCtx.moveTo(obj.points[0].x, obj.points[0].y);
        for (let i = 1; i < obj.points.length; i++) {
          targetCtx.lineTo(obj.points[i].x, obj.points[i].y);
        }
        if (obj.type === 'polygon') targetCtx.closePath();
        targetCtx.stroke();
      }
    } else if (obj.type === 'circle') {
      targetCtx.beginPath();
      targetCtx.arc(obj.cx, obj.cy, obj.r, 0, Math.PI * 2);
      targetCtx.stroke();
    } else if (obj.type === 'ellipse') {
      targetCtx.beginPath();
      targetCtx.ellipse(obj.cx, obj.cy, obj.rx, obj.ry, 0, 0, Math.PI * 2);
      targetCtx.stroke();
    } else if (obj.type === 'freehand') {
      drawSmoothPath(targetCtx, obj.points);
    } else if (obj.type === 'svgOverlay') {
      if (obj._img) {
        targetCtx.drawImage(obj._img, obj.x, obj.y, obj.w, obj.h);
      }
    }

    if (isSelected) {
      targetCtx.setLineDash([]);
      const handles = GeometryEngine.getHandles(obj);
      for (const h of handles) {
        targetCtx.beginPath();
        targetCtx.arc(h.x, h.y, 6, 0, Math.PI * 2);
        targetCtx.fillStyle = '#FFFFFF';
        targetCtx.fill();
        targetCtx.lineWidth = 2.5;
        targetCtx.strokeStyle = '#2563EB';
        targetCtx.stroke();
      }
      if (obj.type === 'svgOverlay') {
        targetCtx.strokeStyle = '#2563EB';
        targetCtx.lineWidth = 1.5;
        targetCtx.setLineDash([5, 4]);
        targetCtx.strokeRect(obj.x, obj.y, obj.w, obj.h);
      }
    }

    targetCtx.restore();
  }

  function drawSmoothPath(targetCtx, pts) {
    if (!pts || pts.length === 0) return;
    targetCtx.beginPath();
    if (pts.length === 1) {
      targetCtx.arc(pts[0].x, pts[0].y, Math.max(1.5, targetCtx.lineWidth / 2), 0, Math.PI * 2);
      targetCtx.fill();
      return;
    }
    targetCtx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      targetCtx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    targetCtx.lineTo(last.x, last.y);
    targetCtx.stroke();
  }

  function render() {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (showGrid) drawGrid(ctx, width, height);

    // If AI SVG preview is active and not showing original, draw AI preview cleanly
    if (aiSvgPreview && !aiSvgPreview.showOriginal) {
      if (aiSvgPreview.img) {
        ctx.drawImage(aiSvgPreview.img, aiSvgPreview.x, aiSvgPreview.y, aiSvgPreview.w, aiSvgPreview.h);
      }
    } else {
      for (const obj of objects) {
        drawObject(ctx, obj, obj.id === selectedId);
      }
    }

    // Live stroke while drawing
    if (isPointerDown && (currentTool === 'auto' || currentTool === 'freehand') && currentPoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = currentStyle.color;
      ctx.fillStyle = currentStyle.color;
      ctx.lineWidth = currentStyle.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (currentStyle.dashed) ctx.setLineDash([8, 6]);
      drawSmoothPath(ctx, currentPoints);
      ctx.restore();
    }

    ctx.restore();

    // Update UI helpers
    emptyHint.classList.toggle('hidden', objects.length > 0 || isPointerDown || !!aiSvgPreview);
    const selObj = selectedId ? objects.find(o => o.id === selectedId) : null;
    const showSelBar = !!selObj && currentTool === 'select' && !aiSvgPreview;
    selectionBar.classList.toggle('hidden', !showSelBar);
    if (showSelBar) {
      const isLine = selObj.type === 'line' || selObj.type === 'arrow';
      btnSelArrow.classList.toggle('hidden', !isLine);
      if (isLine) {
        const am = selObj.type === 'arrow' ? 'end' : (selObj.arrow || 'none');
        btnSelArrow.textContent = am === 'none' ? 'Thêm mũi tên →' : (am === 'end' ? 'Mũi tên ↔' : 'Bỏ mũi tên');
        btnSelFlip.classList.toggle('hidden', am !== 'end');
      } else {
        btnSelFlip.classList.add('hidden');
      }
    }
    aiCompareBar.classList.toggle('hidden', !aiSvgPreview);
  }

  function getCanvasPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  // ==================== POINTER EVENTS (TOUCH & MOUSE) ====================
  canvas.addEventListener('pointerdown', (e) => {
    if (aiSvgPreview) return;
    if (activePointerId !== null && activePointerId !== e.pointerId) return;
    activePointerId = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    isPointerDown = true;

    const pt = getCanvasPoint(e);

    if (currentTool === 'auto' || currentTool === 'freehand') {
      selectedId = null;
      currentPoints = [pt];
      render();
      return;
    }

    if (currentTool === 'eraser') {
      eraseAt(pt);
      return;
    }

    if (currentTool === 'select') {
      // Check handle hit on currently selected object first
      if (selectedId) {
        const sel = objects.find(o => o.id === selectedId);
        if (sel) {
          const handles = GeometryEngine.getHandles(sel);
          for (let i = 0; i < handles.length; i++) {
            if (GeometryEngine.dist(pt, handles[i]) <= 18) {
              snapshot();
              dragMode = 'handle';
              dragHandleIdx = i;
              lastDragPt = pt;
              return;
            }
          }
        }
      }
      // Hit test from top-most object
      let found = null;
      for (let i = objects.length - 1; i >= 0; i--) {
        if (GeometryEngine.hitTest(objects[i], pt, 16)) {
          found = objects[i];
          break;
        }
      }
      selectedId = found ? found.id : null;
      if (found) {
        snapshot();
        dragMode = 'move';
        lastDragPt = pt;
        setStatus(`Đang chọn: ${found.label || 'Đối tượng'}`);
      } else {
        dragMode = null;
      }
      render();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!isPointerDown || e.pointerId !== activePointerId) return;
    const pt = getCanvasPoint(e);

    if (currentTool === 'auto' || currentTool === 'freehand') {
      const prev = currentPoints[currentPoints.length - 1];
      if (!prev || GeometryEngine.dist(prev, pt) >= 2.2) {
        currentPoints.push(pt);
        render();
      }
      return;
    }

    if (currentTool === 'eraser') {
      eraseAt(pt);
      return;
    }

    if (currentTool === 'select' && selectedId && dragMode) {
      const sel = objects.find(o => o.id === selectedId);
      if (!sel) return;
      if (dragMode === 'handle') {
        const others = objects.filter(o => o.id !== selectedId);
        GeometryEngine.moveHandle(sel, dragHandleIdx, pt.x, pt.y, others);
      } else if (dragMode === 'move') {
        GeometryEngine.moveObject(sel, pt.x - lastDragPt.x, pt.y - lastDragPt.y);
      }
      lastDragPt = pt;
      render();
    }
  });

  function finishStroke(e) {
    if (!isPointerDown || e.pointerId !== activePointerId) return;
    isPointerDown = false;
    activePointerId = null;

    if ((currentTool === 'auto' || currentTool === 'freehand') && currentPoints.length > 0) {
      snapshot();
      const obj = GeometryEngine.recognizeStroke(
        currentPoints,
        currentStyle,
        objects,
        currentTool === 'auto'
      );
      objects.push(obj);
      persistBoard();
      setStatus(obj.type === 'freehand' ? 'Giữ nét viết tay mượt' : `Đã tinh chỉnh: ${obj.label}`);
      currentPoints = [];
      render();
      return;
    }

    if (currentTool === 'select' && dragMode) {
      dragMode = null;
      dragHandleIdx = -1;
      persistBoard();
      render();
    }
  }

  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);

  function eraseAt(pt) {
    for (let i = objects.length - 1; i >= 0; i--) {
      if (GeometryEngine.hitTest(objects[i], pt, 16)) {
        snapshot();
        objects.splice(i, 1);
        if (selectedId && !objects.some(o => o.id === selectedId)) selectedId = null;
        persistBoard();
        setStatus('Đã xóa 1 nét');
        render();
        return;
      }
    }
  }

  // ==================== TOOLBAR ACTIONS ====================
  document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentTool = btn.dataset.tool;
      if (currentTool !== 'select') selectedId = null;
      canvas.style.cursor = currentTool === 'select' ? 'default' : (currentTool === 'eraser' ? 'cell' : 'crosshair');
      const labels = {
        auto: 'Chế độ Tự nắn hình học',
        freehand: 'Chế độ Viết tay tự do',
        select: 'Chạm vào hình để kéo chỉnh',
        eraser: 'Chạm vào nét để tẩy'
      };
      setStatus(labels[currentTool]);
      render();
    });
  });

  document.querySelectorAll('.color-dot').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.color-dot').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentStyle.color = btn.dataset.color;
      if (selectedId) {
        const sel = objects.find(o => o.id === selectedId);
        if (sel) { snapshot(); sel.color = currentStyle.color; persistBoard(); render(); }
      }
    });
  });

  document.querySelectorAll('.width-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.width-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentStyle.width = Number(btn.dataset.width);
      if (selectedId) {
        const sel = objects.find(o => o.id === selectedId);
        if (sel) { snapshot(); sel.width = currentStyle.width; persistBoard(); render(); }
      }
    });
  });

  btnDashed.addEventListener('click', () => {
    currentStyle.dashed = !currentStyle.dashed;
    btnDashed.classList.toggle('active', currentStyle.dashed);
    dashLabel.textContent = currentStyle.dashed ? 'Đứt' : 'Liền';
    if (selectedId) {
      const sel = objects.find(o => o.id === selectedId);
      if (sel) { snapshot(); sel.dashed = currentStyle.dashed; persistBoard(); render(); }
    }
  });

  function updateArrowButtonUI() {
    const mode = currentStyle.arrow;
    btnArrow.classList.toggle('active', mode !== 'none');
    if (mode === 'none') {
      arrowSample.textContent = '―';
      arrowLabel.textContent = 'Thẳng';
    } else if (mode === 'end') {
      arrowSample.textContent = '→';
      arrowLabel.textContent = 'Mũi tên';
    } else {
      arrowSample.textContent = '↔';
      arrowLabel.textContent = '2 đầu';
    }
  }

  btnArrow.addEventListener('click', () => {
    const order = ['none', 'end', 'both'];
    const nextIdx = (order.indexOf(currentStyle.arrow) + 1) % order.length;
    currentStyle.arrow = order[nextIdx];
    updateArrowButtonUI();
    if (currentStyle.arrow !== 'none' && currentTool !== 'auto') {
      document.querySelector('.tool-btn[data-tool="auto"]')?.click();
    }
    const msgs = {
      none: 'Đã tắt mũi tên (vẽ đoạn thẳng)',
      end: 'Bật mũi tên 1 đầu (vẽ trục Ox, Oy, vectơ)',
      both: 'Bật mũi tên 2 đầu (↔)'
    };
    setStatus(msgs[currentStyle.arrow]);
  });

  btnSelArrow.addEventListener('click', () => {
    if (!selectedId) return;
    const sel = objects.find(o => o.id === selectedId);
    if (!sel || (sel.type !== 'line' && sel.type !== 'arrow')) return;
    snapshot();
    sel.type = 'line';
    const cur = sel.arrow || 'none';
    sel.arrow = cur === 'none' ? 'end' : (cur === 'end' ? 'both' : 'none');
    sel.label = sel.arrow === 'both' ? 'Mũi tên 2 đầu' : (sel.arrow === 'end' ? 'Trục / Mũi tên' : 'Đoạn thẳng');
    persistBoard();
    setStatus(`Đã đổi thành: ${sel.label}`);
    render();
  });

  btnSelFlip.addEventListener('click', () => {
    if (!selectedId) return;
    const sel = objects.find(o => o.id === selectedId);
    if (!sel || (sel.type !== 'line' && sel.type !== 'arrow')) return;
    snapshot();
    const tmp = sel.p1;
    sel.p1 = sel.p2;
    sel.p2 = tmp;
    persistBoard();
    setStatus('Đã đảo chiều mũi tên');
    render();
  });

  btnSelDash.addEventListener('click', () => {
    if (!selectedId) return;
    const sel = objects.find(o => o.id === selectedId);
    if (!sel) return;
    snapshot();
    sel.dashed = !sel.dashed;
    persistBoard();
    render();
  });

  btnSelDelete.addEventListener('click', () => {
    if (!selectedId) return;
    snapshot();
    objects = objects.filter(o => o.id !== selectedId);
    selectedId = null;
    persistBoard();
    setStatus('Đã xóa đối tượng');
    render();
  });

  btnUndo.addEventListener('click', () => {
    if (history.length === 0) return;
    redoStack.push(JSON.stringify(objects.map(o => o.type === 'svgOverlay' ? (({ _img, ...r }) => r)(o) : o)));
    objects = JSON.parse(history.pop());
    objects.forEach(o => { if (o.type === 'svgOverlay' && o.svg) hydrateSvgObject(o); });
    selectedId = null;
    updateHistoryButtons();
    persistBoard();
    setStatus('Đã hoàn tác');
    render();
  });

  btnRedo.addEventListener('click', () => {
    if (redoStack.length === 0) return;
    history.push(JSON.stringify(objects.map(o => o.type === 'svgOverlay' ? (({ _img, ...r }) => r)(o) : o)));
    objects = JSON.parse(redoStack.pop());
    objects.forEach(o => { if (o.type === 'svgOverlay' && o.svg) hydrateSvgObject(o); });
    selectedId = null;
    updateHistoryButtons();
    persistBoard();
    setStatus('Đã làm lại');
    render();
  });

  btnGrid.addEventListener('click', () => {
    showGrid = !showGrid;
    btnGrid.classList.toggle('active', showGrid);
    render();
  });

  btnClear.addEventListener('click', () => {
    if (objects.length === 0 && !aiSvgPreview) return;
    if (!confirm('Xóa toàn bộ nội dung trên bảng vẽ hiện tại?')) return;
    snapshot();
    objects = [];
    selectedId = null;
    aiSvgPreview = null;
    persistBoard();
    setStatus('Đã làm sạch bảng');
    render();
  });

  // Keyboard shortcuts for PC/Laptop
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault(); btnUndo.click();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault(); btnRedo.click();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
      e.preventDefault(); btnSelDelete.click();
    }
  });

  // ==================== CONTENT BOUNDING BOX & EXPORT ====================
  function computeContentBounds() {
    if (aiSvgPreview && !aiSvgPreview.showOriginal) {
      return { x: aiSvgPreview.x, y: aiSvgPreview.y, w: aiSvgPreview.w, h: aiSvgPreview.h };
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const obj of objects) {
      const pad = (obj.width || 3) + (obj.arrow && obj.arrow !== 'none' ? 14 : 6);
      if (obj.type === 'line' || obj.type === 'arrow') {
        minX = Math.min(minX, obj.p1.x - pad, obj.p2.x - pad);
        minY = Math.min(minY, obj.p1.y - pad, obj.p2.y - pad);
        maxX = Math.max(maxX, obj.p1.x + pad, obj.p2.x + pad);
        maxY = Math.max(maxY, obj.p1.y + pad, obj.p2.y + pad);
      } else if (obj.type === 'polygon' || obj.type === 'polyline' || obj.type === 'freehand') {
        for (const p of obj.points) {
          minX = Math.min(minX, p.x - pad); minY = Math.min(minY, p.y - pad);
          maxX = Math.max(maxX, p.x + pad); maxY = Math.max(maxY, p.y + pad);
        }
      } else if (obj.type === 'circle') {
        minX = Math.min(minX, obj.cx - obj.r - pad); minY = Math.min(minY, obj.cy - obj.r - pad);
        maxX = Math.max(maxX, obj.cx + obj.r + pad); maxY = Math.max(maxY, obj.cy + obj.r + pad);
      } else if (obj.type === 'ellipse') {
        minX = Math.min(minX, obj.cx - obj.rx - pad); minY = Math.min(minY, obj.cy - obj.ry - pad);
        maxX = Math.max(maxX, obj.cx + obj.rx + pad); maxY = Math.max(maxY, obj.cy + obj.ry + pad);
      } else if (obj.type === 'svgOverlay') {
        minX = Math.min(minX, obj.x); minY = Math.min(minY, obj.y);
        maxX = Math.max(maxX, obj.x + obj.w); maxY = Math.max(maxY, obj.y + obj.h);
      }
    }
    if (!isFinite(minX)) return null;
    const margin = 20;
    const x = Math.max(0, Math.floor(minX - margin));
    const y = Math.max(0, Math.floor(minY - margin));
    const w = Math.min(width - x, Math.ceil(maxX - x + margin));
    const h = Math.min(height - y, Math.ceil(maxY - y + margin));
    return { x, y, w: Math.max(60, w), h: Math.max(60, h) };
  }

  function renderCroppedCanvas(bgWhite = true, scale = 3) {
    const b = computeContentBounds();
    if (!b) return null;
    const off = document.createElement('canvas');
    off.width = Math.round(b.w * scale);
    off.height = Math.round(b.h * scale);
    const octx = off.getContext('2d');
    octx.scale(scale, scale);
    if (bgWhite) {
      octx.fillStyle = '#FFFFFF';
      octx.fillRect(0, 0, b.w, b.h);
    }
    octx.translate(-b.x, -b.y);
    if (aiSvgPreview && !aiSvgPreview.showOriginal && aiSvgPreview.img) {
      octx.drawImage(aiSvgPreview.img, aiSvgPreview.x, aiSvgPreview.y, aiSvgPreview.w, aiSvgPreview.h);
    } else {
      for (const obj of objects) drawObject(octx, obj, false);
    }
    return { canvas: off, bounds: b };
  }

  function buildBoardSVG() {
    if (aiSvgPreview && !aiSvgPreview.showOriginal) return aiSvgPreview.svg;
    const b = computeContentBounds();
    if (!b) return null;
    const els = [];
    for (const obj of objects) {
      const dash = obj.dashed ? ' stroke-dasharray="8,6"' : '';
      const common = `fill="none" stroke="${obj.color}" stroke-width="${obj.width}" stroke-linecap="round" stroke-linejoin="round"${dash}`;
      if (obj.type === 'line' || obj.type === 'arrow') {
        const arrowMode = obj.type === 'arrow' ? 'end' : (obj.arrow || 'none');
        let sPt = obj.p1, ePt = obj.p2;
        let triEnd = null, triStart = null;
        if (arrowMode === 'end' || arrowMode === 'both') {
          triEnd = getArrowHeadTriangle(obj.p1, obj.p2, obj.width);
          if (triEnd) ePt = triEnd.shaftStop;
        }
        if (arrowMode === 'both') {
          triStart = getArrowHeadTriangle(obj.p2, obj.p1, obj.width);
          if (triStart) sPt = triStart.shaftStop;
        }
        els.push(`<line x1="${(sPt.x - b.x).toFixed(1)}" y1="${(sPt.y - b.y).toFixed(1)}" x2="${(ePt.x - b.x).toFixed(1)}" y2="${(ePt.y - b.y).toFixed(1)}" ${common}/>`);
        if (triEnd) {
          const pts = [triEnd.tip, triEnd.left, triEnd.right].map(p => `${(p.x - b.x).toFixed(1)},${(p.y - b.y).toFixed(1)}`).join(' ');
          els.push(`<polygon points="${pts}" fill="${obj.color}"/>`);
        }
        if (triStart) {
          const pts = [triStart.tip, triStart.left, triStart.right].map(p => `${(p.x - b.x).toFixed(1)},${(p.y - b.y).toFixed(1)}`).join(' ');
          els.push(`<polygon points="${pts}" fill="${obj.color}"/>`);
        }
      } else if (obj.type === 'polygon' || obj.type === 'polyline') {
        const pstr = obj.points.map(p => `${(p.x - b.x).toFixed(1)},${(p.y - b.y).toFixed(1)}`).join(' ');
        const tag = obj.type === 'polygon' ? 'polygon' : 'polyline';
        els.push(`<${tag} points="${pstr}" ${common}/>`);
      } else if (obj.type === 'circle') {
        els.push(`<circle cx="${(obj.cx - b.x).toFixed(1)}" cy="${(obj.cy - b.y).toFixed(1)}" r="${obj.r.toFixed(1)}" ${common}/>`);
      } else if (obj.type === 'ellipse') {
        els.push(`<ellipse cx="${(obj.cx - b.x).toFixed(1)}" cy="${(obj.cy - b.y).toFixed(1)}" rx="${obj.rx.toFixed(1)}" ry="${obj.ry.toFixed(1)}" ${common}/>`);
      } else if (obj.type === 'freehand' && obj.points.length >= 2) {
        let d = `M ${(obj.points[0].x - b.x).toFixed(1)} ${(obj.points[0].y - b.y).toFixed(1)}`;
        for (let i = 1; i < obj.points.length; i++) {
          d += ` L ${(obj.points[i].x - b.x).toFixed(1)} ${(obj.points[i].y - b.y).toFixed(1)}`;
        }
        els.push(`<path d="${d}" ${common}/>`);
      } else if (obj.type === 'svgOverlay') {
        els.push(`<g transform="translate(${(obj.x - b.x).toFixed(1)},${(obj.y - b.y).toFixed(1)})">${obj.svg}</g>`);
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.w} ${b.h}" width="${b.w}" height="${b.h}">\n${els.join('\n')}\n</svg>`;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ==================== MODALS HELPERS ====================
  function openModal(id) { document.getElementById(id).classList.remove('hidden'); }
  function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll('.modal-backdrop').forEach(bg => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) bg.classList.add('hidden');
    });
  });

  // Export modal bindings
  btnExport.addEventListener('click', () => {
    if (objects.length === 0 && !aiSvgPreview) {
      alert('Bảng vẽ đang trống. Hãy vẽ hình hoặc viết công thức trước khi xuất nhé!');
      return;
    }
    openModal('modalExport');
  });

  document.getElementById('btnExpPngTrans').addEventListener('click', () => {
    const res = renderCroppedCanvas(false, 3);
    if (!res) return;
    res.canvas.toBlob(blob => {
      triggerDownload(blob, `EduSketch_TrongSuot_${Date.now()}.png`);
      closeModal('modalExport');
      setStatus('Đã tải ảnh PNG nền trong suốt (300 DPI)');
    }, 'image/png');
  });

  document.getElementById('btnExpPngWhite').addEventListener('click', () => {
    const res = renderCroppedCanvas(true, 3);
    if (!res) return;
    res.canvas.toBlob(blob => {
      triggerDownload(blob, `EduSketch_NenTrang_${Date.now()}.png`);
      closeModal('modalExport');
      setStatus('Đã tải ảnh PNG nền trắng (300 DPI)');
    }, 'image/png');
  });

  document.getElementById('btnExpSvg').addEventListener('click', () => {
    const svg = buildBoardSVG();
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `EduSketch_Vector_${Date.now()}.svg`);
    closeModal('modalExport');
    setStatus('Đã tải tệp SVG Vector');
  });

  // Settings (BYOK) modal bindings
  const apiTestStatus = document.getElementById('apiTestStatus');

  function showApiStatus(cls, text) {
    apiTestStatus.className = `api-test-status ${cls}`;
    apiTestStatus.textContent = text;
  }

  btnSettings.addEventListener('click', () => {
    document.getElementById('inputApiKey').value = AIRefiner.getApiKey();
    const selModel = document.getElementById('selectModel');
    const saved = AIRefiner.getModel();
    selModel.value = [...selModel.options].some(o => o.value === saved) ? saved : 'gemini-2.5-flash';
    apiTestStatus.className = 'api-test-status hidden';
    openModal('modalSettings');
  });

  document.getElementById('btnTestApiKey').addEventListener('click', async () => {
    const keyVal = document.getElementById('inputApiKey').value.trim();
    const modelVal = document.getElementById('selectModel').value;
    if (!keyVal) {
      showApiStatus('err', 'Vui lòng dán Gemini API Key cá nhân trước khi kiểm tra.');
      return;
    }
    showApiStatus('info', `Đang kiểm tra kết nối tới ${modelVal}...`);
    const res = await AIRefiner.testApiKey(keyVal, modelVal);
    showApiStatus(res.ok ? 'ok' : 'err', (res.ok ? '✓ ' : '✕ ') + res.message);
  });

  document.getElementById('btnSaveSettings').addEventListener('click', () => {
    AIRefiner.setApiKey(document.getElementById('inputApiKey').value);
    AIRefiner.setModel(document.getElementById('selectModel').value);
    closeModal('modalSettings');
    setStatus('Đã lưu cài đặt Gemini API cá nhân');
  });

  document.getElementById('btnClearKey').addEventListener('click', () => {
    AIRefiner.setApiKey('');
    document.getElementById('inputApiKey').value = '';
    apiTestStatus.className = 'api-test-status hidden';
    setStatus('Đã xóa API Key khỏi thiết bị');
  });

  // ==================== AI REFINEMENT ====================
  const aiLoading = document.getElementById('aiLoading');
  const aiLoadingText = document.getElementById('aiLoadingText');

  document.getElementById('btnAiMenu').addEventListener('click', () => {
    if (objects.length === 0) {
      alert('Thầy hãy vẽ hình hoặc viết tay công thức lên bảng trước rồi bấm Tinh chỉnh AI nhé!');
      return;
    }
    if (!AIRefiner.getApiKey()) {
      openModal('modalSettings');
      setStatus('Vui lòng nhập Gemini API Key cá nhân trước');
      return;
    }
    aiLoading.classList.add('hidden');
    openModal('modalAi');
  });

  document.getElementById('btnAiSvg').addEventListener('click', async () => {
    const res = renderCroppedCanvas(true, 2);
    if (!res) return;
    const base64 = res.canvas.toDataURL('image/png').split(',')[1];
    aiLoadingText.textContent = 'Đang tinh chỉnh hình học & nhãn viết tay sang Vector SVG...';
    aiLoading.classList.remove('hidden');

    try {
      const { svg } = await AIRefiner.refineToSVG(base64, res.bounds.w, res.bounds.h);
      const img = new Image();
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      img.onload = () => {
        URL.revokeObjectURL(url);
        aiSvgPreview = {
          svg,
          img,
          x: res.bounds.x,
          y: res.bounds.y,
          w: res.bounds.w,
          h: res.bounds.h,
          showOriginal: false
        };
        aiLoading.classList.add('hidden');
        closeModal('modalAi');
        btnToggleOriginal.textContent = 'Xem nét gốc';
        setStatus('Đã tinh chỉnh hình học chuẩn Vector');
        render();
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        aiLoading.classList.add('hidden');
        alert('Không hiển thị được ảnh SVG từ AI. Thầy bấm thử lại nhé.');
      };
      img.src = url;
    } catch (err) {
      aiLoading.classList.add('hidden');
      if (err.message === 'NO_API_KEY') {
        closeModal('modalAi'); openModal('modalSettings');
      } else {
        alert('Lỗi Tinh chỉnh AI: ' + err.message);
      }
    }
  });

  btnToggleOriginal.addEventListener('click', () => {
    if (!aiSvgPreview) return;
    aiSvgPreview.showOriginal = !aiSvgPreview.showOriginal;
    btnToggleOriginal.textContent = aiSvgPreview.showOriginal ? 'Xem bản chuẩn AI' : 'Xem nét gốc';
    render();
  });

  btnKeepAi.addEventListener('click', () => {
    if (!aiSvgPreview) return;
    snapshot();
    const newObj = {
      id: 'svg_' + Date.now(),
      type: 'svgOverlay',
      svg: aiSvgPreview.svg,
      _img: aiSvgPreview.img,
      x: aiSvgPreview.x,
      y: aiSvgPreview.y,
      w: aiSvgPreview.w,
      h: aiSvgPreview.h,
      label: 'Hình chuẩn hóa AI'
    };
    objects = [newObj];
    aiSvgPreview = null;
    persistBoard();
    setStatus('Đã áp dụng hình chuẩn hóa AI');
    render();
  });

  btnDiscardAi.addEventListener('click', () => {
    aiSvgPreview = null;
    setStatus('Đã quay về bản vẽ gốc');
    render();
  });

  // Math / Text AI Refinement
  const mathRenderBox = document.getElementById('mathRenderBox');
  const rawLatexArea = document.getElementById('rawLatexArea');

  function renderMathItems(items) {
    mathRenderBox.innerHTML = '';
    const plainLines = [];
    for (const item of items) {
      const div = document.createElement('div');
      if (item.kind === 'math') {
        div.className = 'math-line-display';
        plainLines.push(`$$${item.content}$$`);
        if (window.katex) {
          try {
            window.katex.render(item.content, div, { displayMode: true, throwOnError: false });
          } catch (_) { div.textContent = item.content; }
        } else {
          div.textContent = item.content;
        }
      } else {
        div.className = 'math-line-block';
        plainLines.push(item.content);
        // Split inline $...$ segments
        const parts = item.content.split(/(\$[^$]+\$)/g);
        for (const part of parts) {
          if (part.startsWith('$') && part.endsWith('$') && part.length > 2 && window.katex) {
            const span = document.createElement('span');
            try {
              window.katex.render(part.slice(1, -1), span, { displayMode: false, throwOnError: false });
            } catch (_) { span.textContent = part; }
            div.appendChild(span);
          } else {
            div.appendChild(document.createTextNode(part));
          }
        }
      }
      mathRenderBox.appendChild(div);
    }
    rawLatexArea.value = plainLines.join('\n');
  }

  document.getElementById('btnAiMath').addEventListener('click', async () => {
    const res = renderCroppedCanvas(true, 2);
    if (!res) return;
    const base64 = res.canvas.toDataURL('image/png').split(',')[1];
    aiLoadingText.textContent = 'Đang nhận diện công thức Toán học & chữ viết tay...';
    aiLoading.classList.remove('hidden');

    try {
      const { items } = await AIRefiner.refineToMathText(base64);
      lastMathItems = items;
      renderMathItems(items);
      aiLoading.classList.add('hidden');
      closeModal('modalAi');
      openModal('modalMathResult');
      setStatus('Đã tinh chỉnh công thức & văn bản');
    } catch (err) {
      aiLoading.classList.add('hidden');
      if (err.message === 'NO_API_KEY') {
        closeModal('modalAi'); openModal('modalSettings');
      } else {
        alert('Lỗi nhận diện AI: ' + err.message);
      }
    }
  });

  document.getElementById('btnCopyLatex').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(rawLatexArea.value);
      setStatus('Đã sao chép văn bản / LaTeX');
      alert('Đã sao chép vào bộ nhớ tạm!');
    } catch (_) {
      rawLatexArea.select();
      document.execCommand('copy');
      setStatus('Đã sao chép');
    }
  });

  rawLatexArea.addEventListener('input', () => {
    const lines = rawLatexArea.value.split('\n');
    const items = lines.filter(l => l.trim()).map(l => {
      const t = l.trim();
      if (t.startsWith('$$') && t.endsWith('$$') && t.length > 4) {
        return { kind: 'math', content: t.slice(2, -2).trim() };
      }
      return { kind: 'text', content: t };
    });
    // Re-render mathRenderBox without overwriting textarea cursor
    mathRenderBox.innerHTML = '';
    for (const item of items) {
      const div = document.createElement('div');
      if (item.kind === 'math') {
        div.className = 'math-line-display';
        if (window.katex) {
          try { window.katex.render(item.content, div, { displayMode: true, throwOnError: false }); }
          catch (_) { div.textContent = item.content; }
        } else div.textContent = item.content;
      } else {
        div.className = 'math-line-block';
        const parts = item.content.split(/(\$[^$]+\$)/g);
        for (const part of parts) {
          if (part.startsWith('$') && part.endsWith('$') && part.length > 2 && window.katex) {
            const span = document.createElement('span');
            try { window.katex.render(part.slice(1, -1), span, { displayMode: false, throwOnError: false }); }
            catch (_) { span.textContent = part; }
            div.appendChild(span);
          } else {
            div.appendChild(document.createTextNode(part));
          }
        }
      }
      mathRenderBox.appendChild(div);
    }
  });

  document.getElementById('btnExportMathPng').addEventListener('click', async () => {
    if (window.html2canvas) {
      try {
        const rendered = await window.html2canvas(mathRenderBox, { scale: 3, backgroundColor: '#FFFFFF' });
        rendered.toBlob(blob => {
          triggerDownload(blob, `EduSketch_CongThuc_${Date.now()}.png`);
          setStatus('Đã tải ảnh công thức Toán 300 DPI');
        }, 'image/png');
        return;
      } catch (_) {}
    }
    const lines = rawLatexArea.value.split('\n').filter(l => l.trim());
    const off = document.createElement('canvas');
    const pad = 36, lineH = 44;
    off.width = 1200;
    off.height = Math.max(220, pad * 2 + lines.length * lineH);
    const octx = off.getContext('2d');
    octx.fillStyle = '#FFFFFF';
    octx.fillRect(0, 0, off.width, off.height);
    octx.fillStyle = '#0F172A';
    octx.font = '30px "Times New Roman", serif';
    lines.forEach((ln, idx) => {
      octx.fillText(ln.replace(/\$\$/g, ''), pad, pad + 32 + idx * lineH);
    });
    off.toBlob(blob => {
      triggerDownload(blob, `EduSketch_CongThuc_${Date.now()}.png`);
      setStatus('Đã tải ảnh công thức PNG');
    }, 'image/png');
  });

  // ==================== PWA INSTALL PROMPT ====================
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    btnInstallPwa.classList.remove('hidden');
  });

  btnInstallPwa.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      setStatus('Đang cài EduSketch lên màn hình chính...');
      btnInstallPwa.classList.add('hidden');
    }
    deferredInstallPrompt = null;
  });

  window.addEventListener('appinstalled', () => {
    btnInstallPwa.classList.add('hidden');
    deferredInstallPrompt = null;
    setStatus('Đã cài ứng dụng EduSketch thành công!');
  });

  // ==================== INIT ====================
  window.addEventListener('resize', resizeCanvas);
  restoreBoard();
  resizeCanvas();
  updateHistoryButtons();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('/edusketch/sw.js', { scope: '/edusketch/' }).catch(() => {});
  }
})();
