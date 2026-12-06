/**
 * ==============================================================================
 * VIETSCHOOL PRO-STYLE TKB UI CONTROLLER v4.0 (NHÚNG TRONG EDUSTO)
 * Giao diện 6 Tab chuẩn VietSchool + Split-View Kéo-Thả 3 màu + Dạy thay + MC 6
 * Kế thừa toàn vẹn dữ liệu & tiện ích chuyên sâu (PPCT 35 tuần, Lũy kế, Excel)
 * ==============================================================================
 * Chủ quản: Thầy Nguyễn Tá Quan
 */

import { VietSchoolTKBEngine } from './tkb-vietschool-engine.js?v=4.0.0';
import { SmartTKBUI } from './tkb-ui.js?v=3.10.63';

export class VietSchoolTKBUI {
    constructor(app) {
        this.app = app;
        this.engine = new VietSchoolTKBEngine();

        // Cầu nối kế thừa tiện ích cao cấp từ SmartTKBUI cũ (PPCT 35 tuần, Lũy kế TKB, Xuất/Nhập Excel đa sheet)
        try {
            this.legacyHelper = new SmartTKBUI(app);
            this.legacyHelper.engine = this.engine;
            // Tự động ủy quyền (delegate) toàn bộ phương thức modal cũ (PPCT, Lũy kế, Báo giảng) để 0% lỗi khi tương tác bên trong modal
            const legacyProto = Object.getPrototypeOf(this.legacyHelper);
            for (const key of Object.getOwnPropertyNames(legacyProto)) {
                if (key === 'constructor' || typeof this.legacyHelper[key] !== 'function') continue;
                if (typeof this[key] !== 'function') {
                    this[key] = (...args) => {
                        this.legacyHelper.engine = this.engine;
                        return this.legacyHelper[key](...args);
                    };
                }
            }
        } catch (e) {
            this.legacyHelper = null;
        }

        // Trạng thái giao diện 6 Tab VietSchool
        this.activeTab = 'board'; // 'params' | 'pccm' | 'constraints' | 'board' | 'substitute' | 'print'
        this.paramsSubTab = 'school'; // 'school' | 'classes' | 'subjects' | 'rooms' | 'teachers'
        this.pccmViewMode = 'matrix'; // 'matrix' | 'list'
        this.pccmFilterClass = 'ALL';
        this.pccmFilterTeacher = 'ALL';
        this.constraintsSubTab = 'teacher_matrix'; // 'fixed' | 'teacher_matrix' | 'subject_rules' | 'class_rules' | 'advanced'
        this.selectedConstraintTeacher = '';

        // Trạng thái Bàn cờ Split-View (Tab 4)
        this.boardViewMode = 'school'; // 'school' | 'class' | 'teacher' | 'room'
        this.selectedClassView = '';
        this.selectedTeacherView = '';
        this.selectedRoomView = '';
        this.sidePanelCollapsed = false;

        // Trạng thái tương tác chọn ô / kéo thả 3 màu
        this.selectedSource = null; // { type: 'grid', classId, day, period } | { type: 'unplaced', index }
        this.highlightedTeacher = '';
        this.dragPayload = null;

        // Trạng thái Tab 5 (Dạy thay)
        this.subAbsentTeacher = '';
        this.subSelectedSlot = null; // { day, period, classId, subject }

        // Trạng thái Tab 6 (In ấn MC 6)
        this.printTemplate = 'school_master'; // 'school_master' | 'by_class' | 'by_teacher' | 'by_dept' | 'by_room'
        this.printMonochrome = false;

        // Đăng ký global cho các nút gọi nhanh trong EduStudio
        window.smartTKBUI = this;
        window.vsTKB = this;
    }

    init() {
        this.engine.syncPeriodsWithSessionMode();
        if (!this.selectedClassView && this.engine.classes.length) {
            this.selectedClassView = this.engine.classes[0];
        }
        const teachers = this.engine.getAllTeachers();
        if (teachers.length) {
            this.selectedTeacherView = teachers[0];
            this.selectedConstraintTeacher = teachers[0];
            this.subAbsentTeacher = teachers[0];
        }
        if (this.engine.specialRooms?.length) {
            this.selectedRoomView = this.engine.specialRooms[0].id;
        }
        this.renderCurrentView();
    }

    onUserSwitched(user) {
        try {
            if (typeof this.engine.loadState === 'function') this.engine.loadState();
            this.engine.loadVSExtensions();
            this.engine.syncPeriodsWithSessionMode();
            this.renderCurrentView();
        } catch (e) {
            console.warn('[VietSchoolTKBUI] onUserSwitched:', e);
        }
    }

    showToast(msg, type = 'info') {
        const old = document.getElementById('vsTkbToastBox');
        if (old) old.remove();
        const div = document.createElement('div');
        div.id = 'vsTkbToastBox';
        div.className = 'vs-toast';
        if (type === 'success') div.style.borderLeftColor = '#16a34a';
        if (type === 'error') div.style.borderLeftColor = '#dc2626';
        if (type === 'warn') div.style.borderLeftColor = '#d97706';
        div.textContent = msg;
        document.body.appendChild(div);
        setTimeout(() => { if (div.parentNode) div.remove(); }, 3400);
    }

    esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    shortTeacherName(fullName) {
        if (!fullName) return '';
        const parts = String(fullName).trim().split(/\s+/);
        if (parts.length <= 2) return fullName;
        return parts.slice(-2).join(' ');
    }

    // Các hàm tương thích ngược khi nút bên ngoài trong EduStudio gọi vào window.smartTKBUI
    openMasterDeclarationModal() { this.switchTab('params'); }
    openPCCMDetailModal() { this.switchTab('pccm'); }
    openCurriculumConfigModal() {
        if (this.legacyHelper && typeof this.legacyHelper.openCurriculumConfigModal === 'function') {
            this.legacyHelper.engine = this.engine;
            this.legacyHelper.openCurriculumConfigModal();
        } else {
            this.showToast('Khung PPCT 35 tuần đang sẵn sàng ở mục Tham số môn học.');
        }
    }
    openCumulativePriorModal() {
        if (this.legacyHelper && typeof this.legacyHelper.openCumulativePriorModal === 'function') {
            this.legacyHelper.engine = this.engine;
            this.legacyHelper.openCumulativePriorModal();
        } else {
            this.showToast('Đã đồng bộ dữ liệu Lũy kế TKB.');
        }
    }
    triggerMasterPackageImport() {
        const inp = document.getElementById('vsTkbImportInput');
        if (inp) inp.click();
    }
    handleImportFile(event) {
        const file = event?.target?.files?.[0];
        if (!file) return;
        if (file.name.toLowerCase().endsWith('.json')) {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const ok = this.engine.importJSON(e.target.result);
                    if (ok) {
                        this.engine.syncPeriodsWithSessionMode();
                        this.showToast(`✅ Đã nạp thành công gói TKB JSON: ${file.name}`, 'success');
                        this.renderCurrentView();
                    } else {
                        this.showToast('❌ Tệp JSON không đúng định dạng TKB.', 'error');
                    }
                } catch (err) {
                    this.showToast('❌ Lỗi đọc tệp JSON: ' + err.message, 'error');
                }
            };
            reader.readAsText(file);
        } else if (this.legacyHelper && typeof this.legacyHelper.handleMasterPackageFile === 'function') {
            this.legacyHelper.engine = this.engine;
            this.legacyHelper.handleMasterPackageFile(event);
            setTimeout(() => {
                this.engine.syncPeriodsWithSessionMode();
                this.renderCurrentView();
            }, 600);
        }
        event.target.value = '';
    }
    exportMasterTKBPackage() {
        if (this.legacyHelper && typeof this.legacyHelper.exportMasterTKBPackage === 'function') {
            this.legacyHelper.engine = this.engine;
            this.legacyHelper.exportMasterTKBPackage();
            this.showToast('📥 Đang xuất gói Excel (.xlsx) đa Sheet chuẩn hành chính...', 'success');
        } else {
            this.exportCleanExcelFallback();
        }
    }

    exportCleanExcelFallback() {
        if (typeof window.XLSX === 'undefined') {
            this.exportJSONBackup();
            return;
        }
        const wb = window.XLSX.utils.book_new();
        const totalP = this.engine.getTotalPeriodsPerDay();
        const rows = [['Thứ', 'Tiết', ...this.engine.classes]];
        for (let d = 0; d < this.engine.DAYS.length; d++) {
            for (let p = 0; p < totalP; p++) {
                const r = [this.engine.DAYS[d], this.engine.getPeriodLabel(p)];
                for (const c of this.engine.classes) {
                    const cell = this.engine.timetable?.[c]?.[d]?.[p];
                    r.push(cell ? `${cell.subject} (${this.shortTeacherName(cell.teacher)})` : '');
                }
                rows.push(r);
            }
        }
        const ws = window.XLSX.utils.aoa_to_sheet(rows);
        window.XLSX.utils.book_append_sheet(wb, ws, 'TKB_Toan_Truong');
        const fname = `TKB_${(this.engine.schoolConfig?.schoolName || 'Truong').replace(/\s+/g, '_')}.xlsx`;
        window.XLSX.writeFile(wb, fname);
        this.showToast(`📥 Đã xuất file Excel: ${fname}`, 'success');
    }

    exportJSONBackup() {
        const jsonStr = this.engine.exportJSON();
        const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `EduSto_VietSchool_TKB_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        this.showToast('💾 Đã tải xuống bản sao lưu JSON đầy đủ!', 'success');
    }

    // =========================================================================
    // RENDER CHÍNH (TOP RIBBON + 6 TAB VIETSCHOOL + WORKSPACE)
    // =========================================================================

    switchTab(tabId) {
        this.activeTab = tabId;
        this.selectedSource = null;
        this.renderCurrentView();
    }

    renderCurrentView() {
        const root = document.getElementById('vsTkbAppRoot');
        if (!root) return;

        const quality = this.engine.evaluateQuality();
        const snaps = this.engine.getYearlySnapshotsList ? this.engine.getYearlySnapshotsList() : [];
        const scoreCls = quality.score >= 85 ? 'good' : (quality.score >= 60 ? 'mid' : 'bad');

        root.innerHTML = `
            <input type="file" id="vsTkbImportInput" accept=".xlsx,.xls,.json" style="display:none;" onchange="window.vsTKB.handleImportFile(event)">

            <!-- 1. TOP RIBBON CHUẨN VIETSCHOOL PRO -->
            <div class="vs-topbar">
                <div class="vs-brand">
                    <div class="vs-brand-logo">📅</div>
                    <div>
                        <div class="vs-brand-title">
                            <span>PHÂN THỜI KHÓA BIỂU VIETSCHOOL PRO</span>
                            <span class="vs-pro-tag">EDUSTO v4.0</span>
                        </div>
                        <div class="vs-brand-sub">
                            🏫 ${this.esc(this.engine.schoolConfig?.schoolName || 'Trường THCS Bán trú Canh Thuận')}
                            • ${this.esc(this.engine.schoolConfig?.academicYear || '2026 - 2027')} (${this.esc(this.engine.schoolConfig?.semester || 'Học kỳ I')})
                            • Áp dụng: <strong>${this.esc(this.engine.schoolConfig?.applyFromDate || '02/11/2026')}</strong>
                        </div>
                    </div>
                </div>

                <div class="vs-topbar-controls">
                    <select class="vs-select-top" title="Chọn Mã Thời khóa biểu theo thời điểm" onchange="window.vsTKB.onSelectSnapshot(this.value)">
                        ${snaps.map(s => `<option value="${this.esc(s.id)}" ${s.isActive ? 'selected' : ''}>📌 ${this.esc(s.shortName || s.name)}</option>`).join('')}
                    </select>

                    <div class="vs-session-pill" title="Chuyển đổi nhanh mô hình 1 Buổi / 2 Buổi">
                        <button type="button" class="${this.engine.sessionMode === '1_session' ? 'active' : ''}" onclick="window.vsTKB.onToggleSessionMode('1_session')">☀️ 1 Buổi</button>
                        <button type="button" class="${this.engine.sessionMode === '2_sessions' ? 'active' : ''}" onclick="window.vsTKB.onToggleSessionMode('2_sessions')">🌓 2 Buổi</button>
                    </div>

                    <button type="button" class="vs-top-btn" onclick="window.vsTKB.openCurriculumConfigModal()" title="Mở Khung Phân phối chương trình 35 tuần & KHBD 5512">📚 PPCT 35t</button>
                    <button type="button" class="vs-top-btn" onclick="window.vsTKB.openCumulativePriorModal()" title="Xem Lũy kế TKB liền kề trước">📊 Lũy kế</button>
                    <button type="button" class="vs-top-btn" onclick="window.vsTKB.triggerMasterPackageImport()" title="Nhập từ Excel (.xls/.xlsx) hoặc JSON">📤 Nhập</button>
                    <button type="button" class="vs-top-btn" onclick="window.vsTKB.exportMasterTKBPackage()" title="Xuất Excel đa Sheet chuẩn hành chính">📥 Xuất Excel</button>
                    <button type="button" class="vs-top-btn" onclick="window.vsTKB.onLoadSampleData()" title="Nạp lại dữ liệu mẫu Canh Thuận">📁 Mẫu</button>
                    <button type="button" class="vs-top-btn" onclick="window.vsTKB.onCreateBlankTKB()" title="Khởi tạo TKB trắng mới cho trường khác">➕ Mới</button>

                    <div class="vs-score-chip ${scoreCls}" onclick="window.vsTKB.switchTab('board')" title="Điểm chất lượng tối ưu TKB (0-100)">
                        <span>⭐</span> <span>${quality.score}/100</span>
                    </div>
                </div>
            </div>

            <!-- 2. THANH 6 TAB PHÂN HỆ Y HỆT VIETSCHOOL -->
            <div class="vs-nav-tabs">
                <button type="button" class="vs-nav-tab ${this.activeTab === 'params' ? 'active' : ''}" onclick="window.vsTKB.switchTab('params')">
                    <span>⚙️</span> <span>1. Tham số hệ thống</span>
                    <span class="vs-tab-badge">${this.engine.classes.length} lớp</span>
                </button>
                <button type="button" class="vs-nav-tab ${this.activeTab === 'pccm' ? 'active' : ''}" onclick="window.vsTKB.switchTab('pccm')">
                    <span>📋</span> <span>2. Phân công giảng dạy</span>
                    <span class="vs-tab-badge">${(this.engine.assignments || []).length}</span>
                </button>
                <button type="button" class="vs-nav-tab ${this.activeTab === 'constraints' ? 'active' : ''}" onclick="window.vsTKB.switchTab('constraints')">
                    <span>🛡️</span> <span>3. Ràng buộc & Ép nâng cao</span>
                    <span class="vs-tab-badge">80+</span>
                </button>
                <button type="button" class="vs-nav-tab ${this.activeTab === 'board' ? 'active' : ''}" onclick="window.vsTKB.switchTab('board')">
                    <span>🗓️</span> <span>4. Xếp Thời khóa biểu</span>
                    ${quality.hardConflicts.length > 0
                        ? `<span class="vs-tab-badge alert">${quality.hardConflicts.length} lỗi</span>`
                        : (quality.unplacedCount > 0 ? `<span class="vs-tab-badge alert">${quality.unplacedCount} chờ</span>` : `<span class="vs-tab-badge">✔ Sẵn sàng</span>`)
                    }
                </button>
                <button type="button" class="vs-nav-tab ${this.activeTab === 'substitute' ? 'active' : ''}" onclick="window.vsTKB.switchTab('substitute')">
                    <span>🔄</span> <span>5. Dạy thay & Biến động</span>
                    <span class="vs-tab-badge">${(this.engine.substitutions || []).length}</span>
                </button>
                <button type="button" class="vs-nav-tab ${this.activeTab === 'print' ? 'active' : ''}" onclick="window.vsTKB.switchTab('print')">
                    <span>🖨️</span> <span>6. In ấn (MC 6) & Công bố</span>
                </button>
            </div>

            <!-- 3. KHÔNG GIAN LÀM VIỆC CỦA TAB HIỆN TẠI -->
            <div class="vs-workspace">
                ${this.renderActiveTabBody(quality)}
            </div>
        `;
    }

    renderActiveTabBody(quality) {
        switch (this.activeTab) {
            case 'params': return this.renderTabParams();
            case 'pccm': return this.renderTabPCCM();
            case 'constraints': return this.renderTabConstraints();
            case 'substitute': return this.renderTabSubstitute();
            case 'print': return this.renderTabPrint();
            case 'board':
            default:
                return this.renderTabBoard(quality);
        }
    }

    // =========================================================================
    // TAB 4 (TRỌNG TÂM): XẾP THỜI KHÓA BIỂU — SPLIT-VIEW KÉO THẢ 3 MÀU
    // =========================================================================

    renderTabBoard(quality) {
        const snaps = this.engine.getYearlySnapshotsList ? this.engine.getYearlySnapshotsList() : [];
        const diffData = this.engine.computeDiffWithSnapshot(this.engine.diffSnapshotId);
        const totalP = this.engine.getTotalPeriodsPerDay();
        const teachers = this.engine.getAllTeachers();

        return `
            <!-- THANH LỆNH 1 HÀNG CHUẨN VIETSCHOOL -->
            <div class="vs-action-bar">
                <div class="vs-btn-group">
                    <button type="button" class="vs-btn vs-btn-primary" onclick="window.vsTKB.runAutoSolve(false)" title="Xếp nhanh 100% TKB theo ràng buộc hiện tại">
                        ⚡ Xếp Tự Động 100%
                    </button>
                    <button type="button" class="vs-btn vs-btn-purple" onclick="window.vsTKB.runAutoSolve(true)" title="Chạy thuật toán 2 Pha CSP + Local Search tối ưu theo thanh trượt Ép nâng cao">
                        🎯 Xếp Tối Ưu Sâu
                    </button>
                    <button type="button" class="vs-btn" onclick="window.vsTKB.onUndo()" ${this.engine.undoStack.length === 0 ? 'disabled' : ''} title="Hoàn tác bước vừa làm (${this.engine.undoStack.length} bước)">
                        ↩️ Undo (${this.engine.undoStack.length})
                    </button>
                    <button type="button" class="vs-btn" onclick="window.vsTKB.onRedo()" ${this.engine.redoStack.length === 0 ? 'disabled' : ''} title="Làm lại bước vừa hoàn tác">
                        ↪️ Redo
                    </button>
                    <button type="button" class="vs-btn" onclick="window.vsTKB.onSaveSnapshotPrompt()" title="Lưu bản TKB hiện tại thành 1 phiên bản mới trong năm">
                        📸 Lưu Mã TKB
                    </button>
                    ${this.selectedSource && this.selectedSource.type === 'grid' ? `
                        <button type="button" class="vs-btn active" onclick="window.vsTKB.onToggleLockSelected()">🔒 Khóa/Mở ô chọn</button>
                        <button type="button" class="vs-btn vs-btn-danger" onclick="window.vsTKB.onMoveSelectedToUnplaced()">📤 Gỡ ra khay chờ</button>
                        <button type="button" class="vs-btn" onclick="window.vsTKB.clearSelection()">✖ Bỏ chọn</button>
                    ` : ''}
                </div>

                <div class="vs-btn-group">
                    <button type="button" class="vs-btn ${this.boardViewMode === 'school' ? 'active' : ''}" onclick="window.vsTKB.setBoardViewMode('school')">🏫 Toàn trường</button>
                    <button type="button" class="vs-btn ${this.boardViewMode === 'class' ? 'active' : ''}" onclick="window.vsTKB.setBoardViewMode('class')">👥 Từng Lớp</button>
                    <button type="button" class="vs-btn ${this.boardViewMode === 'teacher' ? 'active' : ''}" onclick="window.vsTKB.setBoardViewMode('teacher')">👨‍🏫 Từng GV</button>
                    <button type="button" class="vs-btn ${this.boardViewMode === 'room' ? 'active' : ''}" onclick="window.vsTKB.setBoardViewMode('room')">🔬 Phòng BM</button>

                    <select class="vs-select" title="So sánh sự thay đổi (Diff) với một bản TKB trước đó" onchange="window.vsTKB.onSelectDiffSnapshot(this.value)">
                        <option value="">🔍 So sánh Diff: Tắt</option>
                        ${snaps.map(s => `<option value="${this.esc(s.id)}" ${this.engine.diffSnapshotId === s.id ? 'selected' : ''}>So với: ${this.esc(s.shortName || s.name)}</option>`).join('')}
                    </select>

                    <button type="button" class="vs-btn" onclick="window.vsTKB.toggleSidePanel()" title="Ẩn/Hiện khung đồng bộ bên phải">
                        ${this.sidePanelCollapsed ? '◀ Mở khung GV' : '▶ Thu gọn'}
                    </button>
                </div>
            </div>

            ${diffData.active ? `
                <div style="background:#f5f3ff; border:1px solid #c4b5fd; border-left:4px solid #7c3aed; border-radius:6px; padding:6px 10px; font-size:0.76rem; color:#4c1d95; display:flex; justify-content:space-between; align-items:center;">
                    <span>🟣 <strong>Chế độ So sánh (Diff):</strong> Đang đối chiếu với <em>${this.esc(diffData.snapshotName)}</em> — Phát hiện <strong>${diffData.totalChanged} ô thay đổi</strong> (được tô viền tím trên bảng).</span>
                    <button type="button" class="vs-btn" style="height:24px;" onclick="window.vsTKB.onSelectDiffSnapshot('')">Tắt so sánh</button>
                </div>
            ` : ''}

            ${this.selectedSource ? `
                <div style="background:#eff6ff; border:1px solid #93c5fd; border-left:4px solid #0b5ed7; border-radius:6px; padding:6px 10px; font-size:0.76rem; color:#1e3a8a; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                    <span>
                        🎯 <strong>Đang chọn tiết để di chuyển/hoán đổi:</strong>
                        ${this.selectedSource.type === 'grid'
                            ? `Lớp <strong>${this.esc(this.selectedSource.classId)}</strong> • ${this.engine.DAYS[this.selectedSource.day]} ${this.engine.getPeriodLabel(this.selectedSource.period)} (<strong>${this.esc(this.engine.timetable?.[this.selectedSource.classId]?.[this.selectedSource.day]?.[this.selectedSource.period]?.subject || '')}</strong>)`
                            : `Khay chờ: Lớp <strong>${this.esc(this.engine.unplacedCards[this.selectedSource.index]?.classId)}</strong> - <strong>${this.esc(this.engine.unplacedCards[this.selectedSource.index]?.subject)}</strong>`
                        }
                        &nbsp;|&nbsp; <span style="color:#15803d;">🟩 Hợp lệ</span> • <span style="color:#b45309;">🟨 Cảnh báo mềm</span> • <span style="color:#dc2626;">🟥 Trùng cứng</span> — Bấm vào ô màu Xanh/Vàng để thả!
                    </span>
                    <button type="button" class="vs-btn" style="height:24px;" onclick="window.vsTKB.clearSelection()">Hủy chọn</button>
                </div>
            ` : ''}

            <!-- BỐ CỤC SPLIT-VIEW 2 KHUNG ĐỒNG BỘ -->
            <div class="vs-split-layout ${this.sidePanelCollapsed ? 'panel-collapsed' : ''}">
                <!-- KHUNG CHÍNH: BẢNG MA TRẬN TKB -->
                <div class="vs-card">
                    <div class="vs-card-header">
                        <span>
                            ${this.boardViewMode === 'school' ? `📋 BẢNG THỜI KHÓA BIỂU TỔNG TOÀN TRƯỜNG (${this.engine.classes.length} LỚP • ${this.engine.sessionMode === '2_sessions' ? '2 BUỔI SÁNG–CHIỀU' : '1 BUỔI SÁNG'})` : ''}
                            ${this.boardViewMode === 'class' ? `👥 THỜI KHÓA BIỂU CHI TIẾT LỚP ${this.esc(this.selectedClassView)}` : ''}
                            ${this.boardViewMode === 'teacher' ? `👨‍🏫 LỊCH GIẢNG DẠY GIÁO VIÊN: ${this.esc(this.selectedTeacherView)}` : ''}
                            ${this.boardViewMode === 'room' ? `🔬 LỊCH SỬ DỤNG PHÒNG BỘ MÔN` : ''}
                        </span>
                        <div style="display:flex; align-items:center; gap:6px;">
                            ${this.boardViewMode === 'class' ? `
                                <select class="vs-select" style="height:26px;" onchange="window.vsTKB.selectedClassView=this.value; window.vsTKB.renderCurrentView();">
                                    ${this.engine.classes.map(c => `<option value="${this.esc(c)}" ${c === this.selectedClassView ? 'selected' : ''}>Lớp ${this.esc(c)}</option>`).join('')}
                                </select>
                            ` : ''}
                            ${this.boardViewMode === 'teacher' ? `
                                <select class="vs-select" style="height:26px;" onchange="window.vsTKB.selectedTeacherView=this.value; window.vsTKB.highlightedTeacher=this.value; window.vsTKB.renderCurrentView();">
                                    ${teachers.map(t => `<option value="${this.esc(t)}" ${t === this.selectedTeacherView ? 'selected' : ''}>${this.esc(t)}</option>`).join('')}
                                </select>
                            ` : ''}
                            ${this.boardViewMode === 'room' ? `
                                <select class="vs-select" style="height:26px;" onchange="window.vsTKB.selectedRoomView=this.value; window.vsTKB.renderCurrentView();">
                                    ${(this.engine.specialRooms || []).map(r => `<option value="${this.esc(r.id)}" ${r.id === this.selectedRoomView ? 'selected' : ''}>${r.icon || '🏢'} ${this.esc(r.name)}</option>`).join('')}
                                </select>
                            ` : ''}
                            <span style="font-size:0.7rem; color:#64748b; font-weight:600;">💡 Kéo-thả hoặc Click 2 ô để đổi • Click đúp để Khóa ghim 🔒</span>
                        </div>
                    </div>

                    <div class="vs-grid-scroll">
                        ${this.renderBoardGridContent(totalP, diffData)}
                    </div>
                </div>

                <!-- KHUNG PHỤ TRỢ ĐỒNG BỘ (LỊCH GV + KHAY TIẾT CHỜ + AI CHẨN ĐOÁN) -->
                ${!this.sidePanelCollapsed ? this.renderBoardSidePanel(quality, totalP) : ''}
            </div>
        `;
    }

    renderBoardGridContent(totalP, diffData) {
        if (this.boardViewMode === 'class') return this.renderSingleClassGrid(this.selectedClassView || this.engine.classes[0], totalP, diffData);
        if (this.boardViewMode === 'teacher') return this.renderSingleTeacherGrid(this.selectedTeacherView || this.engine.getAllTeachers()[0], totalP);
        if (this.boardViewMode === 'room') return this.renderSingleRoomGrid(this.selectedRoomView, totalP);

        // Chế độ mặc định: Ma trận Toàn trường (Thứ/Tiết × Toàn bộ Lớp) chuẩn VietSchool
        if (!this.engine.classes.length) {
            return `<div style="padding:36px; text-align:center; color:#64748b;">Chưa có danh sách lớp học. Bấm <strong>📁 Mẫu</strong> để nạp nhanh dữ liệu Canh Thuận hoặc vào <strong>Tab 1 (Tham số hệ thống)</strong> để thêm lớp!</div>`;
        }

        let html = `<table class="vs-matrix-table"><thead><tr>
            <th class="vs-sticky-day">Thứ</th>
            <th class="vs-sticky-period">Tiết</th>
            ${this.engine.classes.map(c => {
                const gvcn = this.engine.getHomeroomTeacher(c);
                return `<th><div>${this.esc(c)}</div><div style="font-size:0.64rem; color:#475569; font-weight:600;">${gvcn ? this.esc(this.shortTeacherName(gvcn)) : '—'}</div></th>`;
            }).join('')}
        </tr></thead><tbody>`;

        for (let d = 0; d < this.engine.DAYS.length; d++) {
            for (let p = 0; p < totalP; p++) {
                const isDayStart = p === 0;
                const isAft = this.engine.isAfternoonPeriod(p);
                html += `<tr class="${isDayStart ? 'vs-row-day-start' : ''} ${isAft ? 'vs-row-afternoon' : ''}">`;
                if (p === 0) {
                    html += `<td class="vs-sticky-day" rowspan="${totalP}">${this.engine.DAYS[d].replace('Thứ ', 'T')}</td>`;
                }
                html += `<td class="vs-sticky-period">${this.engine.getPeriodLabel(p)}</td>`;

                for (const c of this.engine.classes) {
                    const cell = this.engine.timetable?.[c]?.[d]?.[p];
                    const isLocked = this.engine.isSlotLocked(c, d, p);
                    const isSelected = this.selectedSource && this.selectedSource.type === 'grid' &&
                        this.selectedSource.classId === c && this.selectedSource.day === d && this.selectedSource.period === p;

                    let extraCls = '';
                    let tooltip = '';
                    if (isSelected) extraCls += ' vs-selected';
                    else if (this.selectedSource) {
                        // Đánh giá 3 màu tức thời (chỉ tô màu trong cùng cột lớp của tiết đang chọn!)
                        const srcClass = this.selectedSource.type === 'grid'
                            ? this.selectedSource.classId
                            : this.engine.unplacedCards[this.selectedSource.index]?.classId;
                        if (srcClass === c) {
                            const ev = this.engine.evaluateDropTarget(this.selectedSource, { classId: c, day: d, period: p });
                            extraCls += ` vs-drop-${ev.status}`;
                            tooltip = ev.reasons.join(' | ');
                        }
                    } else if (cell && this.highlightedTeacher && this.engine.teachersMatch(cell.teacher, this.highlightedTeacher)) {
                        extraCls += ' vs-teacher-highlight';
                    }

                    if (diffData.active && diffData.changes[`${c}_${d}_${p}`]) {
                        extraCls += ' vs-diff-changed';
                        const oldC = diffData.changes[`${c}_${d}_${p}`].old;
                        tooltip = `Thay đổi so với bản trước (Trước: ${oldC ? oldC.subject + ' - ' + oldC.teacher : 'Trống'})`;
                    }

                    const subColor = cell ? (cell.color || this.engine.getSubjectColor(cell.subject)) : '';
                    html += `<td class="vs-slot-cell ${extraCls}"
                        draggable="${cell && !isLocked ? 'true' : 'false'}"
                        title="${this.esc(tooltip || (cell ? `${cell.subject} • ${cell.teacher}${cell.coTeacher ? ' + ' + cell.coTeacher : ''}${cell.room ? ' • Phòng: ' + cell.room : ''}` : `Trống (${c} - ${this.engine.DAYS[d]} ${this.engine.getPeriodLabel(p)})`))}"
                        onclick="window.vsTKB.onCellClick('${this.esc(c)}', ${d}, ${p})"
                        ondblclick="window.vsTKB.onCellDblClick('${this.esc(c)}', ${d}, ${p})"
                        ondragstart="window.vsTKB.onDragStartCell(event, '${this.esc(c)}', ${d}, ${p})"
                        ondragover="event.preventDefault()"
                        ondrop="window.vsTKB.onDropOnCell(event, '${this.esc(c)}', ${d}, ${p})">
                        ${cell ? `
                            <div class="vs-cell-pill ${cell.isFixed ? 'is-fixed' : ''}" style="border-left-color:${subColor};">
                                <div class="vs-cell-sub">${this.esc(cell.subject)}</div>
                                <div class="vs-cell-teacher">${this.esc(this.shortTeacherName(cell.teacher))}${cell.coTeacher ? '+' : ''}</div>
                                ${isLocked ? `<span class="vs-cell-lock-pin" title="Đã khóa ghim">🔒</span>` : ''}
                                ${cell.room ? `<span class="vs-cell-room-dot" title="Phòng bộ môn">●</span>` : ''}
                            </div>
                        ` : `<span class="vs-cell-empty">—</span>`}
                    </td>`;
                }
                html += `</tr>`;
            }
        }
        html += `</tbody></table>`;
        return html;
    }

    renderSingleClassGrid(classId, totalP, diffData) {
        if (!classId) return '<div style="padding:24px;">Chưa chọn lớp.</div>';
        let html = `<table class="vs-matrix-table"><thead><tr>
            <th style="width:70px;">Tiết</th>
            ${this.engine.DAYS.map(d => `<th>${d}</th>`).join('')}
        </tr></thead><tbody>`;
        for (let p = 0; p < totalP; p++) {
            html += `<tr class="${this.engine.isAfternoonPeriod(p) ? 'vs-row-afternoon' : ''}">
                <td style="font-weight:800; background:#f1f6fd;">${this.engine.getPeriodFullLabel(p)}</td>`;
            for (let d = 0; d < this.engine.DAYS.length; d++) {
                const cell = this.engine.timetable?.[classId]?.[d]?.[p];
                const isLocked = this.engine.isSlotLocked(classId, d, p);
                const isSel = this.selectedSource?.type === 'grid' && this.selectedSource.classId === classId && this.selectedSource.day === d && this.selectedSource.period === p;
                let cls = isSel ? 'vs-selected' : '';
                if (!isSel && this.selectedSource) {
                    const ev = this.engine.evaluateDropTarget(this.selectedSource, { classId, day: d, period: p });
                    cls += ` vs-drop-${ev.status}`;
                }
                if (diffData.active && diffData.changes[`${classId}_${d}_${p}`]) cls += ' vs-diff-changed';
                const col = cell ? (cell.color || this.engine.getSubjectColor(cell.subject)) : '';
                html += `<td class="vs-slot-cell ${cls}" style="height:56px;"
                    draggable="${cell && !isLocked ? 'true' : 'false'}"
                    onclick="window.vsTKB.onCellClick('${this.esc(classId)}', ${d}, ${p})"
                    ondblclick="window.vsTKB.onCellDblClick('${this.esc(classId)}', ${d}, ${p})"
                    ondragstart="window.vsTKB.onDragStartCell(event, '${this.esc(classId)}', ${d}, ${p})"
                    ondragover="event.preventDefault()"
                    ondrop="window.vsTKB.onDropOnCell(event, '${this.esc(classId)}', ${d}, ${p})">
                    ${cell ? `
                        <div class="vs-cell-pill ${cell.isFixed ? 'is-fixed' : ''}" style="border-left-color:${col};">
                            <div class="vs-cell-sub" style="font-size:0.82rem;">${this.esc(cell.subject)}</div>
                            <div class="vs-cell-teacher">${this.esc(cell.teacher)}</div>
                            ${isLocked ? `<span class="vs-cell-lock-pin">🔒</span>` : ''}
                        </div>
                    ` : `<span class="vs-cell-empty">Trống</span>`}
                </td>`;
            }
            html += `</tr>`;
        }
        html += `</tbody></table>`;
        return html;
    }

    renderSingleTeacherGrid(teacherName, totalP) {
        if (!teacherName) return '<div style="padding:24px;">Chưa có giáo viên.</div>';
        let html = `<table class="vs-matrix-table"><thead><tr>
            <th style="width:85px;">Tiết</th>
            ${this.engine.DAYS.map(d => `<th>${d}</th>`).join('')}
        </tr></thead><tbody>`;
        for (let p = 0; p < totalP; p++) {
            html += `<tr class="${this.engine.isAfternoonPeriod(p) ? 'vs-row-afternoon' : ''}">
                <td style="font-weight:800; background:#f1f6fd;">${this.engine.getPeriodFullLabel(p)}</td>`;
            for (let d = 0; d < this.engine.DAYS.length; d++) {
                const found = this.engine.findTeacherConflictAt(teacherName, d, p, null, null);
                const st = this.engine.getTeacherSlotStatus(teacherName, d, p);
                html += `<td style="height:54px; background:${found ? '#eff6ff' : (st === 2 ? '#fee2e2' : (st === 1 ? '#fef9c3' : '#ffffff'))};">
                    ${found
                        ? `<div style="font-weight:800; color:#0a3d91; font-size:0.82rem;">Lớp ${this.esc(found.classId)}</div><div style="font-size:0.72rem; color:#334155;">${this.esc(found.subject)}</div>`
                        : (st === 2 ? `<span style="color:#dc2626; font-weight:700; font-size:0.72rem;">⛔ Đăng ký nghỉ</span>`
                            : (st === 1 ? `<span style="color:#a16207; font-size:0.7rem;">⚠️ Hạn chế</span>` : `<span class="vs-cell-empty">—</span>`))
                    }
                </td>`;
            }
            html += `</tr>`;
        }
        html += `</tbody></table>`;
        return html;
    }

    renderSingleRoomGrid(roomId, totalP) {
        const room = (this.engine.specialRooms || []).find(r => r.id === roomId) || (this.engine.specialRooms || [])[0];
        if (!room) return '<div style="padding:24px;">Chưa khai báo phòng bộ môn.</div>';
        let html = `<table class="vs-matrix-table"><thead><tr>
            <th style="width:85px;">Tiết</th>
            ${this.engine.DAYS.map(d => `<th>${d}</th>`).join('')}
        </tr></thead><tbody>`;
        for (let p = 0; p < totalP; p++) {
            html += `<tr><td style="font-weight:800; background:#f1f6fd;">${this.engine.getPeriodFullLabel(p)}</td>`;
            for (let d = 0; d < this.engine.DAYS.length; d++) {
                const users = [];
                for (const c of this.engine.classes) {
                    const cell = this.engine.timetable?.[c]?.[d]?.[p];
                    if (cell && cell.room === room.id) users.push(`${c} (${cell.subject})`);
                }
                const overload = users.length > (Number(room.capacity) || 1);
                html += `<td style="height:50px; background:${overload ? '#fee2e2' : (users.length ? '#f0fdf4' : '#ffffff')};">
                    ${users.length ? users.map(u => `<div style="font-weight:700; color:${overload ? '#dc2626' : '#15803d'};">${this.esc(u)}</div>`).join('') : '<span class="vs-cell-empty">Trống</span>'}
                </td>`;
            }
            html += `</tr>`;
        }
        html += `</tbody></table>`;
        return html;
    }

    renderBoardSidePanel(quality, totalP) {
        const teachers = this.engine.getAllTeachers();
        const activeTeacher = this.highlightedTeacher || this.selectedTeacherView || teachers[0] || '';
        const tStat = quality.teacherStats[activeTeacher] || { periods: 0, sessions: 0, gaps: 0, offSessions: 0 };

        // Xây bảng lịch mini của GV đang chọn
        let miniTable = `<table class="vs-mini-table"><thead><tr><th>T</th>${this.engine.DAYS.map(d => `<th>${d.replace('Thứ ', 'T')}</th>`).join('')}</tr></thead><tbody>`;
        for (let p = 0; p < totalP; p++) {
            miniTable += `<tr><td style="font-weight:800; background:#f8fafc;">${this.engine.getPeriodLabel(p)}</td>`;
            for (let d = 0; d < this.engine.DAYS.length; d++) {
                const f = activeTeacher ? this.engine.findTeacherConflictAt(activeTeacher, d, p, null, null) : null;
                const st = activeTeacher ? this.engine.getTeacherSlotStatus(activeTeacher, d, p) : 0;
                if (f) miniTable += `<td class="vs-mini-slot-busy" title="${this.esc(f.subject)}">${this.esc(f.classId)}</td>`;
                else if (st === 2) miniTable += `<td class="vs-mini-slot-forbidden" title="GV bận/nghỉ">✕</td>`;
                else if (st === 1) miniTable += `<td class="vs-mini-slot-warn" title="Hạn chế">!</td>`;
                else miniTable += `<td style="color:#cbd5e1;">·</td>`;
            }
            miniTable += `</tr>`;
        }
        miniTable += `</tbody></table>`;

        return `
            <div class="vs-side-stack">
                <!-- BOX 1: LỊCH TUẦN ĐỒNG BỘ CỦA GIÁO VIÊN ĐANG CHỌN -->
                <div class="vs-card">
                    <div class="vs-card-header">
                        <span>👨‍🏫 Lịch Giáo viên đồng bộ</span>
                        <select class="vs-select" style="height:24px; max-width:140px; font-size:0.72rem;" onchange="window.vsTKB.highlightedTeacher=this.value; window.vsTKB.renderCurrentView();">
                            ${teachers.map(t => `<option value="${this.esc(t)}" ${t === activeTeacher ? 'selected' : ''}>${this.esc(t)}</option>`).join('')}
                        </select>
                    </div>
                    <div class="vs-card-body" style="padding:8px;">
                        <div style="display:flex; justify-content:space-between; font-size:0.71rem; margin-bottom:6px; background:#f1f6fd; padding:5px 7px; border-radius:5px;">
                            <span>Dạy: <strong>${tStat.periods}t</strong></span>
                            <span>Buổi: <strong>${tStat.sessions}</strong></span>
                            <span>Trống: <strong style="color:${tStat.gaps > 1 ? '#dc2626' : '#15803d'};">${tStat.gaps}t</strong></span>
                            <span>Nghỉ: <strong style="color:#0b5ed7;">${tStat.offSessions}b</strong></span>
                        </div>
                        ${miniTable}
                    </div>
                </div>

                <!-- BOX 2: KHAY TIẾT CHƯA XẾP (KÉO THẢ VÀO LƯỚI) -->
                <div class="vs-card">
                    <div class="vs-card-header">
                        <span>📦 Khay tiết chưa xếp (${this.engine.unplacedCards.length})</span>
                    </div>
                    <div class="vs-card-body" style="padding:8px;">
                        ${this.engine.unplacedCards.length === 0
                            ? `<div style="font-size:0.74rem; color:#15803d; font-weight:700; text-align:center; padding:6px;">✅ Đã xếp 100% số tiết lên bàn cờ!</div>`
                            : `<div class="vs-unplaced-list">
                                ${this.engine.unplacedCards.map((card, idx) => {
                                    const active = this.selectedSource?.type === 'unplaced' && this.selectedSource.index === idx;
                                    return `<div class="vs-unplaced-chip ${active ? 'active' : ''}" draggable="true"
                                        onclick="window.vsTKB.onSelectUnplaced(${idx})"
                                        ondragstart="window.vsTKB.onDragStartUnplaced(event, ${idx})">
                                        <div>
                                            <strong>${this.esc(card.classId)}</strong> • ${this.esc(card.subject)}
                                            <div style="font-size:0.68rem; color:#64748b;">${this.esc(card.teacher)}</div>
                                        </div>
                                        <span style="font-size:0.7rem; color:#ea580c; font-weight:800;">Kéo thả</span>
                                    </div>`;
                                }).join('')}
                            </div>`
                        }
                    </div>
                </div>

                <!-- BOX 3: AI CHẨN ĐOÁN CHẤT LƯỢNG & XUNG ĐỘT -->
                <div class="vs-card">
                    <div class="vs-card-header">
                        <span>🤖 AI Chẩn đoán & Đánh giá</span>
                        <span style="font-size:0.74rem; color:${quality.score >= 85 ? '#15803d' : '#dc2626'};">${quality.score}/100đ</span>
                    </div>
                    <div class="vs-card-body" style="padding:8px; font-size:0.74rem;">
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:5px; margin-bottom:7px;">
                            <div class="vs-kpi-box" style="padding:5px 7px;">
                                <div class="vs-kpi-label">Xung đột cứng</div>
                                <div class="vs-kpi-val" style="font-size:0.95rem; color:${quality.hardConflicts.length ? '#dc2626' : '#15803d'};">${quality.hardConflicts.length}</div>
                            </div>
                            <div class="vs-kpi-box" style="padding:5px 7px;">
                                <div class="vs-kpi-label">Tiết trống GV / HS</div>
                                <div class="vs-kpi-val" style="font-size:0.95rem;">${quality.totalTeacherGaps} / ${quality.totalStudentGaps}</div>
                            </div>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:5px; line-height:1.4;">
                            ${quality.aiDiagnosis.map(msg => `<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:5px; padding:5px 7px;">${this.esc(msg)}</div>`).join('')}
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // TAB 1: THAM SỐ HỆ THỐNG (5 DANH MỤC CON CHUẨN VIETSCHOOL)
    // =========================================================================

    renderTabParams() {
        return `
            <div class="vs-sidebar-layout">
                <div class="vs-side-menu">
                    <button class="vs-side-menu-item ${this.paramsSubTab === 'school' ? 'active' : ''}" onclick="window.vsTKB.paramsSubTab='school'; window.vsTKB.renderCurrentView();">
                        <span>🏫 Trường & Khung Buổi</span> <span>›</span>
                    </button>
                    <button class="vs-side-menu-item ${this.paramsSubTab === 'classes' ? 'active' : ''}" onclick="window.vsTKB.paramsSubTab='classes'; window.vsTKB.renderCurrentView();">
                        <span>👥 Khối Lớp & GVCN</span> <span>${this.engine.classes.length}</span>
                    </button>
                    <button class="vs-side-menu-item ${this.paramsSubTab === 'subjects' ? 'active' : ''}" onclick="window.vsTKB.paramsSubTab='subjects'; window.vsTKB.renderCurrentView();">
                        <span>📚 Môn học GDPT 2018</span> <span>${this.engine.subjects.length}</span>
                    </button>
                    <button class="vs-side-menu-item ${this.paramsSubTab === 'rooms' ? 'active' : ''}" onclick="window.vsTKB.paramsSubTab='rooms'; window.vsTKB.renderCurrentView();">
                        <span>🔬 Phòng bộ môn</span> <span>${(this.engine.specialRooms || []).length}</span>
                    </button>
                    <button class="vs-side-menu-item ${this.paramsSubTab === 'teachers' ? 'active' : ''}" onclick="window.vsTKB.paramsSubTab='teachers'; window.vsTKB.renderCurrentView();">
                        <span>👨‍🏫 Giáo viên & Định mức</span> <span>${this.engine.getAllTeachers().length}</span>
                    </button>
                </div>

                <div class="vs-card">
                    ${this.renderParamsSubBody()}
                </div>
            </div>
        `;
    }

    renderParamsSubBody() {
        if (this.paramsSubTab === 'school') {
            const sc = this.engine.schoolConfig || {};
            return `
                <div class="vs-card-header"><span>🏫 THÔNG TIN TRƯỜNG HỌC & KHUNG THỜI GIAN (1 BUỔI / 2 BUỔI)</span></div>
                <div class="vs-card-body">
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:12px;">
                        <div>
                            <label style="font-size:0.75rem; font-weight:700; display:block; margin-bottom:4px;">Tên đơn vị / Trường học</label>
                            <input id="vsSchoolName" class="vs-input" style="width:100%;" value="${this.esc(sc.schoolName || '')}">
                        </div>
                        <div>
                            <label style="font-size:0.75rem; font-weight:700; display:block; margin-bottom:4px;">Năm học</label>
                            <input id="vsAcademicYear" class="vs-input" style="width:100%;" value="${this.esc(sc.academicYear || '2026 - 2027')}">
                        </div>
                        <div>
                            <label style="font-size:0.75rem; font-weight:700; display:block; margin-bottom:4px;">Học kỳ</label>
                            <select id="vsSemester" class="vs-select" style="width:100%;">
                                <option value="Học kỳ I" ${sc.semester === 'Học kỳ I' ? 'selected' : ''}>Học kỳ I</option>
                                <option value="Học kỳ II" ${sc.semester === 'Học kỳ II' ? 'selected' : ''}>Học kỳ II</option>
                            </select>
                        </div>
                        <div>
                            <label style="font-size:0.75rem; font-weight:700; display:block; margin-bottom:4px;">Ngày áp dụng TKB</label>
                            <input id="vsApplyDate" class="vs-input" style="width:100%;" value="${this.esc(sc.applyFromDate || '')}">
                        </div>
                        <div>
                            <label style="font-size:0.75rem; font-weight:700; display:block; margin-bottom:4px;">Mô hình buổi học</label>
                            <select id="vsSessionModeSel" class="vs-select" style="width:100%;">
                                <option value="1_session" ${this.engine.sessionMode === '1_session' ? 'selected' : ''}>☀️ Học 1 Buổi (Sáng 5 tiết)</option>
                                <option value="2_sessions" ${this.engine.sessionMode === '2_sessions' ? 'selected' : ''}>🌓 Học 2 Buổi/ngày (Bán trú / PTDTNT)</option>
                            </select>
                        </div>
                        <div>
                            <label style="font-size:0.75rem; font-weight:700; display:block; margin-bottom:4px;">Số tiết buổi chiều (khi bật 2 buổi)</label>
                            <select id="vsAfternoonCountSel" class="vs-select" style="width:100%;">
                                <option value="3" ${this.engine.afternoonPeriods === 3 ? 'selected' : ''}>3 tiết chiều (C1–C3)</option>
                                <option value="4" ${this.engine.afternoonPeriods === 4 ? 'selected' : ''}>4 tiết chiều (C1–C4)</option>
                            </select>
                        </div>
                    </div>
                    <div style="margin-top:14px; display:flex; gap:8px;">
                        <button type="button" class="vs-btn vs-btn-primary" onclick="window.vsTKB.saveSchoolParams()">💾 Lưu Tham số hệ thống</button>
                    </div>
                </div>
            `;
        }

        if (this.paramsSubTab === 'classes') {
            return `
                <div class="vs-card-header">
                    <span>👥 DANH SÁCH LỚP HỌC & GIÁO VIÊN CHỦ NHIỆM</span>
                    <div style="display:flex; gap:6px;">
                        <input id="vsNewClassName" class="vs-input" style="height:28px; width:120px;" placeholder="VD: 8A3">
                        <button type="button" class="vs-btn vs-btn-primary" style="height:28px;" onclick="window.vsTKB.onAddClass()">➕ Thêm lớp</button>
                    </div>
                </div>
                <div class="vs-card-body">
                    <table class="vs-data-table">
                        <thead><tr><th style="width:55px;">STT</th><th>Tên lớp</th><th>Giáo viên Chủ nhiệm</th><th>Số phân công</th><th>Tổng tiết/tuần</th><th style="width:90px;">Thao tác</th></tr></thead>
                        <tbody>
                            ${this.engine.classes.map((c, idx) => {
                                const assigns = (this.engine.assignments || []).filter(a => (a.classId || a.class) === c);
                                const totalP = assigns.reduce((s, a) => s + Number(a.periodsPerWeek || a.periods || 0), 0);
                                const gvcn = this.engine.getHomeroomTeacher(c) || 'Chưa gán';
                                return `<tr>
                                    <td>${idx + 1}</td>
                                    <td><strong>${this.esc(c)}</strong></td>
                                    <td>${this.esc(gvcn)}</td>
                                    <td>${assigns.length} môn</td>
                                    <td><strong style="color:${totalP >= 28 ? '#15803d' : '#b45309'};">${totalP} tiết</strong></td>
                                    <td><button type="button" class="vs-btn vs-btn-danger" style="height:24px; padding:0 8px;" onclick="window.vsTKB.onRemoveClass('${this.esc(c)}')">Xóa</button></td>
                                </tr>`;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }

        if (this.paramsSubTab === 'subjects') {
            return `
                <div class="vs-card-header">
                    <span>📚 DANH MỤC MÔN HỌC GDPT 2018 & CẤU HÌNH 9 CHẶNG SỬ – ĐỊA</span>
                    <div style="display:flex; gap:6px;">
                        <input id="vsNewSubName" class="vs-input" style="height:28px; width:160px;" placeholder="Tên môn mới...">
                        <button type="button" class="vs-btn vs-btn-primary" style="height:28px;" onclick="window.vsTKB.onAddSubject()">➕ Thêm môn</button>
                    </div>
                </div>
                <div class="vs-card-body">
                    <table class="vs-data-table">
                        <thead><tr><th>Màu</th><th>Tên Môn học</th><th>Số tiết chuẩn</th><th>Ưu tiên Tiết đôi</th><th>Phòng bộ môn</th></tr></thead>
                        <tbody>
                            ${(this.engine.subjects || []).map((s, idx) => `
                                <tr>
                                    <td style="width:45px; text-align:center;"><span style="display:inline-block; width:18px; height:18px; border-radius:4px; background:${s.color || '#0b5ed7'};"></span></td>
                                    <td><strong>${this.esc(s.name)}</strong></td>
                                    <td>${s.periodsPerWeek || 1} tiết/tuần</td>
                                    <td>
                                        <input type="checkbox" ${s.doublePeriod ? 'checked' : ''} onchange="window.vsTKB.onToggleSubjectDouble(${idx}, this.checked)">
                                        <span style="font-size:0.72rem;">${s.doublePeriod ? 'Có tiết đôi' : 'Tiết đơn'}</span>
                                    </td>
                                    <td>
                                        <select class="vs-select" style="height:26px;" onchange="window.vsTKB.onChangeSubjectRoom(${idx}, this.value)">
                                            <option value="">— Phòng lớp thường —</option>
                                            ${(this.engine.specialRooms || []).map(r => `<option value="${this.esc(r.id)}" ${s.roomReq === r.id ? 'selected' : ''}>${r.icon || ''} ${this.esc(r.name)}</option>`).join('')}
                                        </select>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }

        if (this.paramsSubTab === 'rooms') {
            return `
                <div class="vs-card-header">
                    <span>🔬 PHÒNG HỌC BỘ MÔN & SÂN TẬP CHỨC NĂNG</span>
                    <div style="display:flex; gap:6px;">
                        <input id="vsNewRoomName" class="vs-input" style="height:28px; width:170px;" placeholder="Tên phòng bộ môn...">
                        <input id="vsNewRoomCap" type="number" class="vs-input" style="height:28px; width:65px;" value="1" min="1" max="10" title="Số lớp học đồng thời tối đa">
                        <button type="button" class="vs-btn vs-btn-primary" style="height:28px;" onclick="window.vsTKB.onAddRoom()">➕ Thêm phòng</button>
                    </div>
                </div>
                <div class="vs-card-body">
                    <table class="vs-data-table">
                        <thead><tr><th>Mã</th><th>Tên Phòng chức năng</th><th>Sức chứa (Lớp học đồng thời)</th><th style="width:90px;">Thao tác</th></tr></thead>
                        <tbody>
                            ${(this.engine.specialRooms || []).map((r, idx) => `
                                <tr>
                                    <td><code>${this.esc(r.id)}</code></td>
                                    <td><strong>${r.icon || '🏢'} ${this.esc(r.name)}</strong></td>
                                    <td>
                                        <input type="number" class="vs-input" style="height:26px; width:70px;" value="${r.capacity || 1}" min="1" max="10"
                                            onchange="window.vsTKB.engine.specialRooms[${idx}].capacity = Number(this.value)||1; window.vsTKB.engine.saveAllState();">
                                        lớp/tiết
                                    </td>
                                    <td><button type="button" class="vs-btn vs-btn-danger" style="height:24px;" onclick="window.vsTKB.onDeleteRoom(${idx})">Xóa</button></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }

        // Subtab teachers: Bảng Giáo viên & Định mức kiêm nhiệm
        const report = typeof this.engine.getTeacherWorkloadReport === 'function' ? this.engine.getTeacherWorkloadReport() : [];
        return `
            <div class="vs-card-header"><span>👨‍🏫 DANH SÁCH GIÁO VIÊN & KIỂM SOÁT ĐỊNH MỨC GIỜ DẠY (TT 05/2025)</span></div>
            <div class="vs-card-body" style="max-height:62vh; overflow:auto;">
                <table class="vs-data-table">
                    <thead><tr><th>STT</th><th>Họ và tên Giáo viên</th><th>Chức vụ / Kiêm nhiệm</th><th>Định mức</th><th>Thực dạy</th><th>Chênh lệch</th></tr></thead>
                    <tbody>
                        ${report.length ? report.map((r, idx) => `
                            <tr>
                                <td>${idx + 1}</td>
                                <td><strong>${this.esc(r.teacher || r.name)}</strong></td>
                                <td style="font-size:0.73rem; color:#475569;">${this.esc(r.roleLabel || r.roles || 'Giáo viên bộ môn')}</td>
                                <td>${r.quota ?? r.norm ?? 19} tiết</td>
                                <td><strong>${r.actual ?? r.assigned ?? 0} tiết</strong></td>
                                <td style="font-weight:800; color:${(r.diff || 0) > 0 ? '#dc2626' : ((r.diff || 0) < 0 ? '#b45309' : '#15803d')};">
                                    ${(r.diff || 0) > 0 ? `+${r.diff} thừa` : ((r.diff || 0) < 0 ? `${r.diff} thiếu` : 'Đủ chuẩn')}
                                </td>
                            </tr>
                        `).join('') : this.engine.getAllTeachers().map((t, idx) => `
                            <tr><td>${idx + 1}</td><td><strong>${this.esc(t)}</strong></td><td>Giáo viên</td><td>19</td><td>—</td><td>—</td></tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    // =========================================================================
    // TAB 2: PHÂN CÔNG GIẢNG DẠY (PCCM MA TRẬN + KIỂM SOÁT ĐỊNH MỨC REALTIME)
    // =========================================================================

    renderTabPCCM() {
        const teachers = this.engine.getAllTeachers();
        const assigns = this.engine.assignments || [];

        // Tính tổng tiết theo giáo viên & lớp
        const teacherTotals = {};
        const classTotals = {};
        for (const a of assigns) {
            const c = a.classId || a.class;
            const p = Number(a.periodsPerWeek || a.periods || 0);
            classTotals[c] = (classTotals[c] || 0) + p;
            if (a.teacher) teacherTotals[a.teacher] = (teacherTotals[a.teacher] || 0) + p;
        }

        // Danh sách môn đang có trong PCCM + danh mục chuẩn
        const subNames = Array.from(new Set([
            ...(this.engine.subjects || []).map(s => s.name),
            ...assigns.map(a => a.subject)
        ])).filter(Boolean);

        return `
            <div class="vs-action-bar">
                <div class="vs-btn-group">
                    <button type="button" class="vs-btn ${this.pccmViewMode === 'matrix' ? 'active' : ''}" onclick="window.vsTKB.pccmViewMode='matrix'; window.vsTKB.renderCurrentView();">📊 Ma trận Lớp × Môn (VietSchool)</button>
                    <button type="button" class="vs-btn ${this.pccmViewMode === 'list' ? 'active' : ''}" onclick="window.vsTKB.pccmViewMode='list'; window.vsTKB.renderCurrentView();">📑 Danh sách chi tiết (${assigns.length})</button>
                    <button type="button" class="vs-btn vs-btn-primary" onclick="window.vsTKB.openQuickAddPCCM()">➕ Thêm phân công / Gộp lớp / Đồng giảng</button>
                </div>
                <div class="vs-btn-group">
                    <select class="vs-select" onchange="window.vsTKB.pccmFilterClass=this.value; window.vsTKB.renderCurrentView();">
                        <option value="ALL">Tất cả lớp</option>
                        ${this.engine.classes.map(c => `<option value="${this.esc(c)}" ${this.pccmFilterClass === c ? 'selected' : ''}>Lớp ${this.esc(c)}</option>`).join('')}
                    </select>
                    <select class="vs-select" onchange="window.vsTKB.pccmFilterTeacher=this.value; window.vsTKB.renderCurrentView();">
                        <option value="ALL">Tất cả Giáo viên</option>
                        ${teachers.map(t => `<option value="${this.esc(t)}" ${this.pccmFilterTeacher === t ? 'selected' : ''}>${this.esc(t)}</option>`).join('')}
                    </select>
                </div>
            </div>

            <!-- Form thêm nhanh PCCM (ẩn/hiện gọn) -->
            <div id="vsQuickPccmForm" class="vs-card" style="display:none;">
                <div class="vs-card-header"><span>➕ THÊM PHÂN CÔNG CHUYÊN MÔN (HỖ TRỢ ĐỒNG GIẢNG & GỘP LỚP)</span></div>
                <div class="vs-card-body" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:8px; align-items:end;">
                    <div>
                        <label style="font-size:0.72rem; font-weight:700;">Lớp</label>
                        <select id="vsPccmClass" class="vs-select" style="width:100%;">
                            ${this.engine.classes.map(c => `<option value="${this.esc(c)}">${this.esc(c)}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label style="font-size:0.72rem; font-weight:700;">Môn học</label>
                        <select id="vsPccmSubject" class="vs-select" style="width:100%;">
                            ${subNames.map(s => `<option value="${this.esc(s)}">${this.esc(s)}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label style="font-size:0.72rem; font-weight:700;">Giáo viên chính</label>
                        <input id="vsPccmTeacher" list="vsTeacherListDL" class="vs-input" style="width:100%;" placeholder="Chọn hoặc gõ tên GV">
                        <datalist id="vsTeacherListDL">${teachers.map(t => `<option value="${this.esc(t)}">`).join('')}</datalist>
                    </div>
                    <div>
                        <label style="font-size:0.72rem; font-weight:700;">Số tiết/tuần</label>
                        <input id="vsPccmPeriods" type="number" class="vs-input" style="width:100%;" value="2" min="1" max="15">
                    </div>
                    <div>
                        <label style="font-size:0.72rem; font-weight:700;">GV đồng giảng (tùy chọn)</label>
                        <input id="vsPccmCoTeacher" list="vsTeacherListDL" class="vs-input" style="width:100%;" placeholder="Để trống nếu 1 GV">
                    </div>
                    <div>
                        <label style="font-size:0.72rem; font-weight:700;">Mã Gộp lớp (tùy chọn)</label>
                        <input id="vsPccmMergeGroup" class="vs-input" style="width:100%;" placeholder="VD: GOP_GDTC_K6">
                    </div>
                    <div>
                        <button type="button" class="vs-btn vs-btn-success" style="width:100%; justify-content:center;" onclick="window.vsTKB.saveQuickAddPCCM()">💾 Lưu PCCM</button>
                    </div>
                </div>
            </div>

            <div class="vs-split-layout">
                <div class="vs-card">
                    <div class="vs-card-header">
                        <span>${this.pccmViewMode === 'matrix' ? '📋 MA TRẬN PHÂN CÔNG GIẢNG DẠY (LỚP × MÔN)' : '📑 BẢNG PHÂN CÔNG CHI TIẾT'}</span>
                        <span style="font-size:0.72rem; color:#64748b;">Tổng: <strong>${Object.values(classTotals).reduce((a, b) => a + b, 0)} tiết/tuần</strong></span>
                    </div>
                    <div style="overflow:auto; max-height:60vh;">
                        ${this.pccmViewMode === 'matrix'
                            ? this.renderPCCMMatrixTable(subNames, assigns, classTotals)
                            : this.renderPCCMListTable(assigns)
                        }
                    </div>
                </div>

                <!-- CỘT PHẢI: KIỂM SOÁT TỔNG TIẾT GIÁO VIÊN REALTIME -->
                <div class="vs-card">
                    <div class="vs-card-header"><span>⚖️ Tổng tiết Giáo viên (Realtime)</span></div>
                    <div style="max-height:60vh; overflow:auto;">
                        <table class="vs-data-table" style="font-size:0.73rem;">
                            <thead><tr><th>Giáo viên</th><th style="width:62px;">Tiết</th></tr></thead>
                            <tbody>
                                ${Object.entries(teacherTotals).sort((a, b) => b[1] - a[1]).map(([t, cnt]) => `
                                    <tr>
                                        <td>${this.esc(t)}</td>
                                        <td style="text-align:center; font-weight:800; color:${cnt > 22 ? '#dc2626' : (cnt >= 15 ? '#15803d' : '#0b5ed7')};">${cnt}t</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    renderPCCMMatrixTable(subNames, assigns, classTotals) {
        const filteredClasses = this.pccmFilterClass === 'ALL' ? this.engine.classes : [this.pccmFilterClass];
        // Chỉ hiển thị các môn có ít nhất 1 phân công hoặc thuộc top 12 môn chuẩn
        const activeSubs = subNames.filter(s => assigns.some(a => a.subject === s));
        const cols = activeSubs.length ? activeSubs : subNames.slice(0, 12);

        let html = `<table class="vs-data-table" style="font-size:0.72rem;"><thead><tr>
            <th style="position:sticky; left:0; z-index:4; background:#dbeafe;">Lớp</th>
            <th style="width:55px;">Tổng</th>
            ${cols.map(s => `<th style="min-width:86px;">${this.esc(s)}</th>`).join('')}
        </tr></thead><tbody>`;

        for (const c of filteredClasses) {
            html += `<tr>
                <td style="position:sticky; left:0; background:#f1f6fd; font-weight:800;">${this.esc(c)}</td>
                <td style="text-align:center; font-weight:800; color:#0a3d91;">${classTotals[c] || 0}</td>`;
            for (const s of cols) {
                const match = assigns.find(a => (a.classId || a.class) === c && a.subject === s);
                const matchFilter = this.pccmFilterTeacher === 'ALL' || (match && match.teacher === this.pccmFilterTeacher);
                html += `<td style="text-align:center; cursor:pointer; background:${match && matchFilter ? '#f8fbff' : '#ffffff'}; opacity:${matchFilter ? 1 : 0.35};"
                    onclick="window.vsTKB.editPCCMMatrixCell('${this.esc(c)}', '${this.esc(s)}')"
                    title="Bấm để sửa GV và số tiết môn ${this.esc(s)} lớp ${this.esc(c)}">
                    ${match ? `<div style="font-weight:700; color:#1e3a8a;">${this.esc(this.shortTeacherName(match.teacher))}</div><div style="font-size:0.66rem; color:#64748b;">${match.periodsPerWeek || match.periods}t${match.mergeGroup ? ' 🔗' : ''}${match.coTeacher ? ' 👥' : ''}</div>` : `<span style="color:#cbd5e1;">+</span>`}
                </td>`;
            }
            html += `</tr>`;
        }
        html += `</tbody></table>`;
        return html;
    }

    renderPCCMListTable(assigns) {
        const filtered = assigns.map((a, idx) => ({ a, idx })).filter(({ a }) => {
            const c = a.classId || a.class;
            if (this.pccmFilterClass !== 'ALL' && c !== this.pccmFilterClass) return false;
            if (this.pccmFilterTeacher !== 'ALL' && a.teacher !== this.pccmFilterTeacher) return false;
            return true;
        });

        return `<table class="vs-data-table">
            <thead><tr><th>Lớp</th><th>Môn học</th><th>Giáo viên chính</th><th>Số tiết</th><th>Đồng giảng / Gộp lớp</th><th style="width:70px;">Xóa</th></tr></thead>
            <tbody>
                ${filtered.map(({ a, idx }) => `
                    <tr>
                        <td><strong>${this.esc(a.classId || a.class)}</strong></td>
                        <td>${this.esc(a.subject)}</td>
                        <td><strong>${this.esc(a.teacher)}</strong></td>
                        <td>
                            <input type="number" class="vs-input" style="height:24px; width:55px;" value="${a.periodsPerWeek || a.periods || 1}" min="1" max="15"
                                onchange="window.vsTKB.onUpdatePCCMPeriods(${idx}, this.value)">
                        </td>
                        <td style="font-size:0.72rem; color:#64748b;">
                            ${a.coTeacher ? `👥 ${this.esc(a.coTeacher)} ` : ''}
                            ${a.mergeGroup ? `🔗 ${this.esc(a.mergeGroup)}` : (!a.coTeacher ? '—' : '')}
                        </td>
                        <td><button type="button" class="vs-btn vs-btn-danger" style="height:24px;" onclick="window.vsTKB.onDeletePCCM(${idx})">✕</button></td>
                    </tr>
                `).join('')}
            </tbody>
        </table>`;
    }

    // =========================================================================
    // TAB 3: RÀNG BUỘC & CƠ CHẾ "ÉP NÂNG CAO" (CÂY 5 NHÓM CHUẨN VIETSCHOOL)
    // =========================================================================

    renderTabConstraints() {
        return `
            <div class="vs-sidebar-layout">
                <div class="vs-side-menu">
                    <button class="vs-side-menu-item ${this.constraintsSubTab === 'teacher_matrix' ? 'active' : ''}" onclick="window.vsTKB.constraintsSubTab='teacher_matrix'; window.vsTKB.renderCurrentView();">
                        <span>👨‍🏫 Lịch bận từng Giáo viên</span> <span>›</span>
                    </button>
                    <button class="vs-side-menu-item ${this.constraintsSubTab === 'fixed' ? 'active' : ''}" onclick="window.vsTKB.constraintsSubTab='fixed'; window.vsTKB.renderCurrentView();">
                        <span>📌 Tiết cố định & Họp tổ</span> <span>›</span>
                    </button>
                    <button class="vs-side-menu-item ${this.constraintsSubTab === 'subject_rules' ? 'active' : ''}" onclick="window.vsTKB.constraintsSubTab='subject_rules'; window.vsTKB.renderCurrentView();">
                        <span>📚 Môn trước–sau & 2 Buổi</span> <span>›</span>
                    </button>
                    <button class="vs-side-menu-item ${this.constraintsSubTab === 'class_rules' ? 'active' : ''}" onclick="window.vsTKB.constraintsSubTab='class_rules'; window.vsTKB.renderCurrentView();">
                        <span>🏫 Tiết trống HS & Buổi GV</span> <span>›</span>
                    </button>
                    <button class="vs-side-menu-item ${this.constraintsSubTab === 'advanced' ? 'active' : ''}" onclick="window.vsTKB.constraintsSubTab='advanced'; window.vsTKB.renderCurrentView();">
                        <span>🎛️ Ép nâng cao (Trọng số)</span> <span>PRO</span>
                    </button>
                </div>

                <div class="vs-card">
                    ${this.renderConstraintsSubBody()}
                </div>
            </div>
        `;
    }

    renderConstraintsSubBody() {
        const totalP = this.engine.getTotalPeriodsPerDay();
        const teachers = this.engine.getAllTeachers();

        if (this.constraintsSubTab === 'teacher_matrix') {
            const curT = this.selectedConstraintTeacher || teachers[0] || '';
            return `
                <div class="vs-card-header">
                    <span>👨‍🏫 LƯỚI ĐĂNG KÝ LỊCH BẬN / NGHỈ CỦA GIÁO VIÊN (BẤM Ô ĐỂ ĐỔI TRẠNG THÁI)</span>
                    <div style="display:flex; gap:6px; align-items:center;">
                        <select class="vs-select" style="height:28px;" onchange="window.vsTKB.selectedConstraintTeacher=this.value; window.vsTKB.renderCurrentView();">
                            ${teachers.map(t => `<option value="${this.esc(t)}" ${t === curT ? 'selected' : ''}>${this.esc(t)}</option>`).join('')}
                        </select>
                        <button type="button" class="vs-btn vs-btn-danger" style="height:28px;" onclick="window.vsTKB.clearTeacherMatrix('${this.esc(curT)}')">🧹 Xóa trắng GV này</button>
                    </div>
                </div>
                <div class="vs-card-body">
                    <div style="font-size:0.74rem; margin-bottom:8px; color:#475569;">
                        Bấm vào từng ô để xoay vòng: <strong style="color:#64748b;">⬜ Bình thường</strong> ➔ <strong style="color:#a16207;">🟨 Hạn chế</strong> ➔ <strong style="color:#dc2626;">🟥 Bận / Nghỉ tuyệt đối</strong> • Hoặc bấm tiêu đề Thứ để khóa nghỉ nguyên ngày!
                    </div>
                    <table class="vs-data-table">
                        <thead>
                            <tr>
                                <th style="width:95px;">Tiết</th>
                                ${this.engine.DAYS.map((d, dIdx) => `
                                    <th style="text-align:center; cursor:pointer;" title="Bấm để khóa/mở nghỉ cả ngày ${d}" onclick="window.vsTKB.toggleTeacherWholeDay('${this.esc(curT)}', ${dIdx})">
                                        ${d} 🏖️
                                    </th>
                                `).join('')}
                            </tr>
                        </thead>
                        <tbody>
                            ${Array.from({ length: totalP }, (_, p) => `
                                <tr>
                                    <td style="font-weight:800; background:#f8fafc;">${this.engine.getPeriodFullLabel(p)}</td>
                                    ${this.engine.DAYS.map((_, d) => {
                                        const st = this.engine.getTeacherSlotStatus(curT, d, p);
                                        const label = st === 2 ? '⛔ Bận/Nghỉ' : (st === 1 ? '⚠️ Hạn chế' : '✓ Dạy được');
                                        return `<td class="vs-busy-cell st-${st}" onclick="window.vsTKB.cycleTeacherSlot('${this.esc(curT)}', ${d}, ${p})">${label}</td>`;
                                    }).join('')}
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }

        if (this.constraintsSubTab === 'fixed') {
            const fc = this.engine.fixedConstraints || {};
            const locks = this.engine.vsConstraints.deptMeetingLocks || [];
            return `
                <div class="vs-card-header"><span>📌 TIẾT CỐ ĐỊNH TOÀN TRƯỜNG & KHÓA BUỔI HỌP TỔ CHUYÊN MÔN</span></div>
                <div class="vs-card-body" style="display:flex; flex-direction:column; gap:12px;">
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                        <div style="border:1px solid #dbe4f0; border-radius:7px; padding:10px; background:#f8fafd;">
                            <label style="font-weight:800; font-size:0.8rem; display:flex; align-items:center; gap:6px; cursor:pointer;">
                                <input type="checkbox" ${fc.lockFlagSalute ? 'checked' : ''} onchange="window.vsTKB.engine.fixedConstraints.lockFlagSalute=this.checked; window.vsTKB.engine.saveAllState(); window.vsTKB.renderCurrentView();">
                                🚩 Khóa tiết Chào cờ toàn trường
                            </label>
                            <div style="display:flex; gap:6px; margin-top:8px;">
                                <select class="vs-select" onchange="window.vsTKB.engine.fixedConstraints.flagSaluteDay=Number(this.value); window.vsTKB.engine.saveAllState();">
                                    ${this.engine.DAYS.map((d, i) => `<option value="${i}" ${Number(fc.flagSaluteDay) === i ? 'selected' : ''}>${d}</option>`).join('')}
                                </select>
                                <select class="vs-select" onchange="window.vsTKB.engine.fixedConstraints.flagSalutePeriod=Number(this.value); window.vsTKB.engine.saveAllState();">
                                    ${Array.from({ length: totalP }, (_, i) => `<option value="${i}" ${Number(fc.flagSalutePeriod) === i ? 'selected' : ''}>${this.engine.getPeriodFullLabel(i)}</option>`).join('')}
                                </select>
                            </div>
                        </div>

                        <div style="border:1px solid #dbe4f0; border-radius:7px; padding:10px; background:#f8fafd;">
                            <label style="font-weight:800; font-size:0.8rem; display:flex; align-items:center; gap:6px; cursor:pointer;">
                                <input type="checkbox" ${fc.lockClassMeeting ? 'checked' : ''} onchange="window.vsTKB.engine.fixedConstraints.lockClassMeeting=this.checked; window.vsTKB.engine.saveAllState(); window.vsTKB.renderCurrentView();">
                                👥 Khóa tiết Sinh hoạt lớp cùng GVCN
                            </label>
                            <div style="display:flex; gap:6px; margin-top:8px;">
                                <select class="vs-select" onchange="window.vsTKB.engine.fixedConstraints.classMeetingDay=Number(this.value); window.vsTKB.engine.saveAllState();">
                                    ${this.engine.DAYS.map((d, i) => `<option value="${i}" ${Number(fc.classMeetingDay ?? 5) === i ? 'selected' : ''}>${d}</option>`).join('')}
                                </select>
                                <select class="vs-select" onchange="window.vsTKB.engine.fixedConstraints.classMeetingPeriod=Number(this.value); window.vsTKB.engine.saveAllState();">
                                    ${Array.from({ length: totalP }, (_, i) => `<option value="${i}" ${Number(fc.classMeetingPeriod ?? 4) === i ? 'selected' : ''}>${this.engine.getPeriodFullLabel(i)}</option>`).join('')}
                                </select>
                            </div>
                        </div>
                    </div>

                    <div style="border:1px solid #dbe4f0; border-radius:7px; padding:10px;">
                        <div style="font-weight:800; font-size:0.8rem; color:#0a3d91; margin-bottom:8px;">🏛️ Khóa lịch Sinh hoạt Tổ chuyên môn (Cả tổ cùng trống 1 buổi)</div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
                            <input id="vsDeptName" class="vs-input" placeholder="VD: Tổ Toán - Tin" style="width:150px;">
                            <select id="vsDeptDay" class="vs-select">
                                ${this.engine.DAYS.map((d, i) => `<option value="${i}">${d}</option>`).join('')}
                            </select>
                            <select id="vsDeptSession" class="vs-select">
                                <option value="afternoon">Buổi Chiều</option>
                                <option value="morning">Buổi Sáng</option>
                                <option value="all">Cả ngày</option>
                            </select>
                            <input id="vsDeptTeachers" class="vs-input" style="flex:1; min-width:200px;" placeholder="Tên các GV cách nhau dấu phẩy (VD: Nguyễn Tá Quan, Đặng Ngọc Nam)">
                            <button type="button" class="vs-btn vs-btn-primary" onclick="window.vsTKB.addDeptMeetingLock()">➕ Khóa họp tổ</button>
                        </div>
                        ${locks.length === 0 ? `<div style="font-size:0.74rem; color:#64748b;">Chưa có lịch khóa họp tổ chuyên môn nào.</div>` : `
                            <table class="vs-data-table">
                                <thead><tr><th>Tổ chuyên môn</th><th>Thời gian</th><th>Thành viên khóa trống</th><th style="width:65px;">Xóa</th></tr></thead>
                                <tbody>
                                    ${locks.map((l, idx) => `
                                        <tr>
                                            <td><strong>${this.esc(l.deptName)}</strong></td>
                                            <td>${this.engine.DAYS[l.day]} (${l.session === 'morning' ? 'Sáng' : (l.session === 'afternoon' ? 'Chiều' : 'Cả ngày')})</td>
                                            <td>${this.esc((l.teachers || []).join(', '))}</td>
                                            <td><button type="button" class="vs-btn vs-btn-danger" style="height:24px;" onclick="window.vsTKB.deleteDeptLock(${idx})">✕</button></td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        `}
                    </div>
                </div>
            `;
        }

        if (this.constraintsSubTab === 'subject_rules') {
            const subNames = (this.engine.subjects || []).map(s => s.name);
            const rules = this.engine.vsConstraints.subjectOrderRules || [];
            return `
                <div class="vs-card-header"><span>📚 RÀNG BUỘC MÔN DẠY TRƯỚC – MÔN DẠY SAU & PHÂN BỔ SÁNG/CHIỀU</span></div>
                <div class="vs-card-body" style="display:flex; flex-direction:column; gap:14px;">
                    <div style="border:1px solid #dbe4f0; border-radius:7px; padding:10px;">
                        <div style="font-weight:800; font-size:0.8rem; color:#0a3d91; margin-bottom:8px;">🔗 Quy tắc Môn dạy trước – Môn dạy sau (Phục vụ GDPT 2018: KHTN, Sử–Địa)</div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
                            <select id="vsRuleBefore" class="vs-select">${subNames.map(s => `<option value="${this.esc(s)}">Trước: ${this.esc(s)}</option>`).join('')}</select>
                            <span style="align-self:center; font-weight:800;">➔</span>
                            <select id="vsRuleAfter" class="vs-select">${subNames.map(s => `<option value="${this.esc(s)}">Sau: ${this.esc(s)}</option>`).join('')}</select>
                            <button type="button" class="vs-btn vs-btn-primary" onclick="window.vsTKB.addSubjectOrderRule()">➕ Thêm quy tắc</button>
                        </div>
                        <table class="vs-data-table">
                            <thead><tr><th>Môn học trước</th><th>Môn học sau</th><th>Ghi chú</th><th style="width:65px;">Xóa</th></tr></thead>
                            <tbody>
                                ${rules.map((r, idx) => `
                                    <tr>
                                        <td><strong>${this.esc(r.beforeSubject)}</strong></td>
                                        <td><strong>${this.esc(r.afterSubject)}</strong></td>
                                        <td>${this.esc(r.note || '')}</td>
                                        <td><button type="button" class="vs-btn vs-btn-danger" style="height:24px;" onclick="window.vsTKB.deleteSubjectOrderRule(${idx})">✕</button></td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>

                    <div style="border:1px solid #dbe4f0; border-radius:7px; padding:10px;">
                        <div style="font-weight:800; font-size:0.8rem; color:#0a3d91; margin-bottom:8px;">🌓 Phân bổ Buổi Sáng / Buổi Chiều cho từng môn (Áp dụng khi bật chế độ 2 Buổi)</div>
                        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:6px;">
                            ${subNames.map(s => {
                                const pref = this.engine.vsConstraints.subjectSessionPref[s] || 'any';
                                return `<div style="display:flex; justify-content:space-between; align-items:center; background:#f8fafc; padding:5px 8px; border-radius:5px; border:1px solid #e2e8f0; font-size:0.75rem;">
                                    <strong>${this.esc(s)}</strong>
                                    <select class="vs-select" style="height:24px; font-size:0.72rem;" onchange="window.vsTKB.engine.vsConstraints.subjectSessionPref['${this.esc(s)}']=this.value; window.vsTKB.engine.saveVSExtensions();">
                                        <option value="any" ${pref === 'any' ? 'selected' : ''}>Linh hoạt</option>
                                        <option value="morning" ${pref === 'morning' ? 'selected' : ''}>☀️ Sáng</option>
                                        <option value="afternoon" ${pref === 'afternoon' ? 'selected' : ''}>🌇 Chiều</option>
                                    </select>
                                </div>`;
                            }).join('')}
                        </div>
                    </div>
                </div>
            `;
        }

        if (this.constraintsSubTab === 'class_rules') {
            const vc = this.engine.vsConstraints;
            return `
                <div class="vs-card-header"><span>🏫 GIỚI HẠN TIẾT TRỐNG & SỐ BUỔI DẠY TỐI ĐA</span></div>
                <div class="vs-card-body" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:12px;">
                    <div class="vs-kpi-box">
                        <div style="font-weight:800; font-size:0.8rem; margin-bottom:6px;">Tiết trống giữa giờ tối đa / buổi (Học sinh)</div>
                        <select class="vs-select" style="width:100%;" onchange="window.vsTKB.engine.vsConstraints.maxStudentGapsPerSession=Number(this.value); window.vsTKB.engine.saveVSExtensions();">
                            <option value="0" ${vc.maxStudentGapsPerSession === 0 ? 'selected' : ''}>0 tiết trống (Tuyệt đối không trống giữa buổi)</option>
                            <option value="1" ${vc.maxStudentGapsPerSession === 1 ? 'selected' : ''}>Tối đa 1 tiết trống</option>
                        </select>
                    </div>
                    <div class="vs-kpi-box">
                        <div style="font-weight:800; font-size:0.8rem; margin-bottom:6px;">Tiết trống giữa giờ tối đa / buổi (Giáo viên)</div>
                        <select class="vs-select" style="width:100%;" onchange="window.vsTKB.engine.vsConstraints.maxTeacherGapsPerSession=Number(this.value); window.vsTKB.engine.saveVSExtensions();">
                            <option value="0" ${vc.maxTeacherGapsPerSession === 0 ? 'selected' : ''}>0 tiết trống (Ép dạy liền mạch)</option>
                            <option value="1" ${vc.maxTeacherGapsPerSession === 1 ? 'selected' : ''}>Tối đa 1 tiết trống (Khuyến nghị)</option>
                            <option value="2" ${vc.maxTeacherGapsPerSession === 2 ? 'selected' : ''}>Tối đa 2 tiết trống</option>
                        </select>
                    </div>
                    <div class="vs-kpi-box">
                        <div style="font-weight:800; font-size:0.8rem; margin-bottom:6px;">Số buổi dạy tối đa / tuần của Giáo viên</div>
                        <select class="vs-select" style="width:100%;" onchange="window.vsTKB.engine.vsConstraints.maxTeacherSessionsPerWeek=Number(this.value); window.vsTKB.engine.saveVSExtensions();">
                            ${[3, 4, 5, 6].map(n => `<option value="${n}" ${vc.maxTeacherSessionsPerWeek === n ? 'selected' : ''}>Tối đa ${n} buổi / tuần</option>`).join('')}
                        </select>
                    </div>
                </div>
            `;
        }

        // Subtab advanced: Thanh trượt ÉP NÂNG CAO (Trọng số 0-100)
        const w = this.engine.vsConstraints.weights;
        const sliders = [
            { key: 'wStudentGap', label: '🎓 Ép 0 tiết trống giữa giờ cho Học sinh' },
            { key: 'wPE', label: '🏃 Ép Thể dục (GDTC) tránh tiết 5 nắng gắt' },
            { key: 'wGap', label: '👨‍🏫 Ép giảm tiết trống giữa buổi của Giáo viên' },
            { key: 'wDouble', label: '⚖️ Ép ghép Tiết đôi liền nhau (Toán, Văn, Anh, KHTN, Tin)' },
            { key: 'wGolden', label: '⭐ Ép Môn chính (Toán, Văn, Anh) vào tiết vàng 1–3' },
            { key: 'wOrder', label: '🔗 Ép đúng thứ tự Môn dạy trước – Môn dạy sau' },
            { key: 'wSessions', label: '🏖️ Ép gom buổi để tăng ngày nghỉ cho Giáo viên' },
            { key: 'wAfternoon', label: '🌓 Ép phân bổ đúng Buổi Sáng / Buổi Chiều (2 Buổi)' }
        ];

        return `
            <div class="vs-card-header">
                <span>🎛️ CẤU HÌNH "ÉP NÂNG CAO" (TRỌNG SỐ TỐI ƯU HÓA 2 PHA)</span>
                <div style="display:flex; gap:5px;">
                    <button type="button" class="vs-btn" style="height:26px;" onclick="window.vsTKB.applyWeightPreset('balanced')">⚖️ Cân bằng</button>
                    <button type="button" class="vs-btn" style="height:26px;" onclick="window.vsTKB.applyWeightPreset('teacher')">👨‍🏫 Ưu tiên GV</button>
                    <button type="button" class="vs-btn" style="height:26px;" onclick="window.vsTKB.applyWeightPreset('pedagogy')">🎓 Ưu tiên HS</button>
                </div>
            </div>
            <div class="vs-card-body">
                ${sliders.map(s => `
                    <div class="vs-slider-row">
                        <div style="font-size:0.78rem; font-weight:700;">${s.label}</div>
                        <input type="range" min="0" max="100" step="5" value="${w[s.key] ?? 70}"
                            oninput="document.getElementById('val_${s.key}').textContent = this.value + '%'; window.vsTKB.engine.vsConstraints.weights['${s.key}'] = Number(this.value); window.vsTKB.engine.saveVSExtensions();">
                        <div id="val_${s.key}" style="font-weight:800; color:#0b5ed7; text-align:right; font-size:0.8rem;">${w[s.key] ?? 70}%</div>
                    </div>
                `).join('')}
                <div style="margin-top:12px; display:flex; justify-content:flex-end; gap:8px;">
                    <button type="button" class="vs-btn vs-btn-purple" onclick="window.vsTKB.switchTab('board'); window.vsTKB.runAutoSolve(true);">
                        🎯 Áp dụng & Chạy Xếp Tối Ưu Sâu Ngay
                    </button>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // TAB 5: DẠY THAY & BIẾN ĐỘNG TUẦN (TÌM GV DẠY THAY 1 CHẠM + ZALO)
    // =========================================================================

    renderTabSubstitute() {
        const teachers = this.engine.getAllTeachers();
        const curAbsent = this.subAbsentTeacher || teachers[0] || '';
        const totalP = this.engine.getTotalPeriodsPerDay();

        // Liệt kê tất cả các tiết trong tuần của GV báo nghỉ
        const absentSlots = [];
        for (let d = 0; d < this.engine.DAYS.length; d++) {
            for (let p = 0; p < totalP; p++) {
                const found = curAbsent ? this.engine.findTeacherConflictAt(curAbsent, d, p, null, null) : null;
                if (found) absentSlots.push({ day: d, period: p, classId: found.classId, subject: found.subject });
            }
        }

        const candidates = this.subSelectedSlot
            ? this.engine.findSubstitutes(this.subSelectedSlot.day, this.subSelectedSlot.period, this.subSelectedSlot.classId, this.subSelectedSlot.subject, curAbsent)
            : [];

        return `
            <div class="vs-split-layout" style="grid-template-columns: 1fr 1fr;">
                <!-- CỘT TRÁI: CHỌN GV BÁO NGHỈ & TIẾT CẦN DẠY THAY -->
                <div class="vs-card">
                    <div class="vs-card-header">
                        <span>1️⃣ CHỌN GIÁO VIÊN BÁO NGHỈ & TIẾT CẦN BỐ TRÍ DẠY THAY</span>
                    </div>
                    <div class="vs-card-body">
                        <div style="display:flex; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
                            <select class="vs-select" style="flex:1;" onchange="window.vsTKB.subAbsentTeacher=this.value; window.vsTKB.subSelectedSlot=null; window.vsTKB.renderCurrentView();">
                                ${teachers.map(t => `<option value="${this.esc(t)}" ${t === curAbsent ? 'selected' : ''}>GV nghỉ: ${this.esc(t)}</option>`).join('')}
                            </select>
                            <input id="vsSubReason" class="vs-input" style="flex:1;" placeholder="Lý do (VD: Nghỉ ốm / Tập huấn)" value="Nghỉ phép / Công tác">
                        </div>

                        <div style="max-height:360px; overflow:auto;">
                            <table class="vs-data-table">
                                <thead><tr><th>Thứ</th><th>Tiết</th><th>Lớp</th><th>Môn</th><th>Chọn</th></tr></thead>
                                <tbody>
                                    ${absentSlots.length === 0
                                        ? `<tr><td colspan="5" style="text-align:center; color:#64748b;">Giáo viên này chưa có tiết trên TKB.</td></tr>`
                                        : absentSlots.map(s => {
                                            const active = this.subSelectedSlot && this.subSelectedSlot.day === s.day && this.subSelectedSlot.period === s.period && this.subSelectedSlot.classId === s.classId;
                                            return `<tr style="background:${active ? '#dbeafe' : ''};">
                                                <td><strong>${this.engine.DAYS[s.day]}</strong></td>
                                                <td>${this.engine.getPeriodFullLabel(s.period)}</td>
                                                <td><strong>${this.esc(s.classId)}</strong></td>
                                                <td>${this.esc(s.subject)}</td>
                                                <td>
                                                    <button type="button" class="vs-btn ${active ? 'vs-btn-primary' : ''}" style="height:24px;"
                                                        onclick="window.vsTKB.selectSlotForSub(${s.day}, ${s.period}, '${this.esc(s.classId)}', '${this.esc(s.subject)}')">
                                                        🔍 Tìm GV thay
                                                    </button>
                                                </td>
                                            </tr>`;
                                        }).join('')
                                    }
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <!-- CỘT PHẢI: TOP GỢI Ý GIÁO VIÊN DẠY THAY TỐI ƯU NHẤT -->
                <div class="vs-card">
                    <div class="vs-card-header">
                        <span>2️⃣ DANH SÁCH GIÁO VIÊN ĐANG TRỐNG TIẾT (XẾP HẠNG TỐI ƯU)</span>
                    </div>
                    <div class="vs-card-body">
                        ${!this.subSelectedSlot
                            ? `<div style="padding:26px; text-align:center; color:#64748b;">👈 Hãy bấm <strong>🔍 Tìm GV thay</strong> ở một tiết bên trái, hệ thống sẽ tự động lọc ngay các Thầy/Cô cùng bộ môn đang rảnh!</div>`
                            : `
                                <div style="background:#eff6ff; padding:7px 10px; border-radius:6px; font-size:0.76rem; margin-bottom:8px; border:1px solid #bfdbfe;">
                                    Đang tìm người dạy thay: <strong>${this.engine.DAYS[this.subSelectedSlot.day]} (${this.engine.getPeriodFullLabel(this.subSelectedSlot.period)})</strong> • Lớp <strong>${this.esc(this.subSelectedSlot.classId)}</strong> • Môn <strong>${this.esc(this.subSelectedSlot.subject)}</strong>
                                </div>
                                <div style="max-height:320px; overflow:auto;">
                                    <table class="vs-data-table">
                                        <thead><tr><th>Giáo viên rảnh</th><th>Ưu thế</th><th>Tải ngày</th><th>Gán</th></tr></thead>
                                        <tbody>
                                            ${candidates.slice(0, 12).map(c => `
                                                <tr>
                                                    <td><strong>${this.esc(c.teacher)}</strong><div style="font-size:0.68rem; color:#64748b;">${this.esc(c.subjects)}</div></td>
                                                    <td>${c.tags.map(tg => `<span style="display:inline-block; font-size:0.67rem; font-weight:700; background:#dcfce7; color:#15803d; padding:1px 5px; border-radius:4px; margin:1px;">${this.esc(tg)}</span>`).join('')}</td>
                                                    <td style="text-align:center;">${c.periodsInDay} tiết</td>
                                                    <td>
                                                        <button type="button" class="vs-btn vs-btn-success" style="height:25px;"
                                                            onclick="window.vsTKB.assignSubstitute('${this.esc(c.teacher)}')">✅ Gán</button>
                                                    </td>
                                                </tr>
                                            `).join('')}
                                        </tbody>
                                    </table>
                                </div>
                            `
                        }
                    </div>
                </div>
            </div>

            <!-- NHẬT KÝ DẠY THAY & MẪU THÔNG BÁO ZALO -->
            <div class="vs-card">
                <div class="vs-card-header">
                    <span>📢 NHẬT KÝ PHÂN CÔNG DẠY THAY TRONG TUẦN & GỬI ZALO NHÓM TRƯỜNG</span>
                    <button type="button" class="vs-btn vs-btn-primary" style="height:26px;" onclick="window.vsTKB.copyZaloSubstitution()">📋 Copy Tin nhắn Zalo</button>
                </div>
                <div class="vs-card-body" style="display:grid; grid-template-columns:1.3fr 1fr; gap:12px;">
                    <div style="max-height:200px; overflow:auto;">
                        <table class="vs-data-table">
                            <thead><tr><th>Thời gian</th><th>Lớp / Môn</th><th>GV nghỉ</th><th>GV dạy thay</th><th>Xóa</th></tr></thead>
                            <tbody>
                                ${(this.engine.substitutions || []).length === 0
                                    ? `<tr><td colspan="5" style="text-align:center; color:#64748b;">Chưa có lịch dạy thay nào được gán.</td></tr>`
                                    : this.engine.substitutions.map(s => `
                                        <tr>
                                            <td>${this.engine.DAYS[s.day]} • ${this.engine.getPeriodLabel(s.period)}</td>
                                            <td><strong>${this.esc(s.classId)}</strong> (${this.esc(s.subject)})</td>
                                            <td>${this.esc(s.absentTeacher)}</td>
                                            <td><strong style="color:#15803d;">👉 ${this.esc(s.substituteTeacher)}</strong></td>
                                            <td><button type="button" class="vs-btn vs-btn-danger" style="height:22px;" onclick="window.vsTKB.engine.deleteSubstitution('${this.esc(s.id)}'); window.vsTKB.renderCurrentView();">✕</button></td>
                                        </tr>
                                    `).join('')
                                }
                            </tbody>
                        </table>
                    </div>
                    <textarea readonly class="vs-input" style="height:180px; padding:8px; font-family:inherit; resize:none; line-height:1.45; background:#f8fafc;">${this.esc(this.engine.buildZaloSubstitutionText())}</textarea>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // TAB 6: IN ẤN (MC 6) & CÔNG BỐ (5 MẪU IN CHUẨN A4/A3 + XUẤT WEB TRƯỜNG)
    // =========================================================================

    renderTabPrint() {
        return `
            <div class="vs-action-bar">
                <div class="vs-btn-group">
                    <button type="button" class="vs-btn ${this.printTemplate === 'school_master' ? 'active' : ''}" onclick="window.vsTKB.printTemplate='school_master'; window.vsTKB.renderCurrentView();">1. Tổng Toàn trường</button>
                    <button type="button" class="vs-btn ${this.printTemplate === 'by_class' ? 'active' : ''}" onclick="window.vsTKB.printTemplate='by_class'; window.vsTKB.renderCurrentView();">2. Từng Lớp (Dán bảng)</button>
                    <button type="button" class="vs-btn ${this.printTemplate === 'by_teacher' ? 'active' : ''}" onclick="window.vsTKB.printTemplate='by_teacher'; window.vsTKB.renderCurrentView();">3. Từng Giáo viên</button>
                    <button type="button" class="vs-btn ${this.printTemplate === 'by_room' ? 'active' : ''}" onclick="window.vsTKB.printTemplate='by_room'; window.vsTKB.renderCurrentView();">4. Phòng Bộ môn</button>
                    <label style="font-size:0.75rem; font-weight:700; display:inline-flex; align-items:center; gap:4px; margin-left:6px; cursor:pointer;">
                        <input type="checkbox" ${this.printMonochrome ? 'checked' : ''} onchange="window.vsTKB.printMonochrome=this.checked; window.vsTKB.renderCurrentView();">
                        In Đen trắng tiết kiệm mực
                    </label>
                </div>
                <div class="vs-btn-group">
                    <button type="button" class="vs-btn vs-btn-primary" onclick="window.print()">🖨️ In Chuẩn A4 / Lưu PDF</button>
                    <button type="button" class="vs-btn vs-btn-success" onclick="window.vsTKB.exportMasterTKBPackage()">📥 Xuất Excel (Đăng WEB Trường)</button>
                    <button type="button" class="vs-btn" onclick="window.vsTKB.exportJSONBackup()">💾 Sao lưu JSON</button>
                </div>
            </div>

            <div id="vsPrintPreviewArea" class="vs-print-sheet" style="${this.printMonochrome ? 'filter:grayscale(100%);' : ''}">
                ${this.renderPrintSheetContent()}
            </div>
        `;
    }

    renderPrintSheetContent() {
        const sc = this.engine.schoolConfig || {};
        const totalP = this.engine.getTotalPeriodsPerDay();
        const headerBlock = (title) => `
            <div class="vs-print-header">
                <div style="text-align:center;">
                    <div style="font-weight:700;">ỦY BAN NHÂN DÂN XÃ VÂN CANH</div>
                    <div style="font-weight:800; text-transform:uppercase;">${this.esc(sc.schoolName || 'TRƯỜNG THCS BÁN TRÚ CANH THUẬN')}</div>
                </div>
                <div style="text-align:center;">
                    <div style="font-weight:800; font-size:1rem; color:#0a3d91;">${title}</div>
                    <div style="font-size:0.76rem; font-style:italic;">${this.esc(sc.semester || 'Học kỳ I')} • Năm học ${this.esc(sc.academicYear || '2026 - 2027')} • Áp dụng từ ngày ${this.esc(sc.applyFromDate || '02/11/2026')}</div>
                </div>
            </div>
        `;

        if (this.printTemplate === 'school_master') {
            let html = headerBlock('THỜI KHÓA BIỂU TỔNG HỢP TOÀN TRƯỜNG');
            html += `<table class="vs-data-table" style="font-size:0.7rem; text-align:center;"><thead><tr>
                <th style="width:45px;">Thứ</th><th style="width:38px;">Tiết</th>
                ${this.engine.classes.map(c => `<th style="text-align:center;">${this.esc(c)}</th>`).join('')}
            </tr></thead><tbody>`;
            for (let d = 0; d < this.engine.DAYS.length; d++) {
                for (let p = 0; p < totalP; p++) {
                    html += `<tr>`;
                    if (p === 0) html += `<td rowspan="${totalP}" style="font-weight:800; text-align:center;">${this.engine.DAYS[d]}</td>`;
                    html += `<td style="font-weight:700; text-align:center;">${this.engine.getPeriodLabel(p)}</td>`;
                    for (const c of this.engine.classes) {
                        const cell = this.engine.timetable?.[c]?.[d]?.[p];
                        html += `<td style="text-align:center; padding:3px;">${cell ? `<strong>${this.esc(cell.subject)}</strong><br><span style="font-size:0.64rem; color:#475569;">${this.esc(this.shortTeacherName(cell.teacher))}</span>` : ''}</td>`;
                    }
                    html += `</tr>`;
                }
            }
            html += `</tbody></table>`;
            return html;
        }

        if (this.printTemplate === 'by_class') {
            return this.engine.classes.map(c => `
                <div class="vs-page-break" style="margin-bottom:24px;">
                    ${headerBlock(`THỜI KHÓA BIỂU LỚP ${this.esc(c)} (GVCN: ${this.esc(this.engine.getHomeroomTeacher(c) || '...')})`)}
                    <table class="vs-data-table" style="font-size:0.78rem;">
                        <thead><tr><th>Tiết</th>${this.engine.DAYS.map(d => `<th style="text-align:center;">${d}</th>`).join('')}</tr></thead>
                        <tbody>
                            ${Array.from({ length: totalP }, (_, p) => `
                                <tr>
                                    <td style="font-weight:800;">${this.engine.getPeriodFullLabel(p)}</td>
                                    ${this.engine.DAYS.map((_, d) => {
                                        const cell = this.engine.timetable?.[c]?.[d]?.[p];
                                        return `<td style="text-align:center;">${cell ? `<strong>${this.esc(cell.subject)}</strong><div style="font-size:0.7rem;">${this.esc(this.shortTeacherName(cell.teacher))}</div>` : ''}</td>`;
                                    }).join('')}
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `).join('');
        }

        if (this.printTemplate === 'by_teacher') {
            const teachers = this.engine.getAllTeachers();
            return teachers.map(t => `
                <div class="vs-page-break" style="margin-bottom:22px;">
                    ${headerBlock(`LỊCH GIẢNG DẠY CÁ NHÂN — THẦY/CÔ: ${this.esc(t.toUpperCase())}`)}
                    <table class="vs-data-table" style="font-size:0.78rem;">
                        <thead><tr><th>Tiết</th>${this.engine.DAYS.map(d => `<th style="text-align:center;">${d}</th>`).join('')}</tr></thead>
                        <tbody>
                            ${Array.from({ length: totalP }, (_, p) => `
                                <tr>
                                    <td style="font-weight:800;">${this.engine.getPeriodFullLabel(p)}</td>
                                    ${this.engine.DAYS.map((_, d) => {
                                        const f = this.engine.findTeacherConflictAt(t, d, p, null, null);
                                        return `<td style="text-align:center;">${f ? `<strong>${this.esc(f.classId)}</strong><div style="font-size:0.7rem;">${this.esc(f.subject)}</div>` : ''}</td>`;
                                    }).join('')}
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `).join('');
        }

        // by_room
        return (this.engine.specialRooms || []).map(r => `
            <div style="margin-bottom:20px;">
                ${headerBlock(`LỊCH SỬ DỤNG ${this.esc(r.name.toUpperCase())}`)}
                ${this.renderSingleRoomGrid(r.id, totalP)}
            </div>
        `).join('');
    }

    // =========================================================================
    // CÁC HÀM XỬ LÝ SỰ KIỆN (HANDLERS)
    // =========================================================================

    onSelectSnapshot(snapId) {
        const res = this.engine.applySnapshot(snapId);
        if (res.success) {
            this.engine.syncPeriodsWithSessionMode();
            this.showToast(`📌 Đã chuyển sang: ${res.snapshot.name}`, 'success');
            this.renderCurrentView();
        }
    }

    onToggleSessionMode(mode) {
        this.engine.setSessionMode(mode, this.engine.afternoonPeriods);
        this.showToast(mode === '2_sessions'
            ? `🌓 Đã bật chế độ 2 Buổi (Sáng ${this.engine.morningPeriods} tiết + Chiều ${this.engine.afternoonPeriods} tiết)!`
            : `☀️ Đã chuyển về chế độ 1 Buổi Sáng (${this.engine.morningPeriods} tiết)!`, 'success');
        this.renderCurrentView();
    }

    onLoadSampleData() {
        if (!confirm('Nạp lại dữ liệu TKB mẫu Trường THCS Bán trú Canh Thuận?')) return;
        this.engine.loadDefaultSampleData();
        this.engine.unplacedCards = [];
        this.engine.syncPeriodsWithSessionMode();
        this.engine.saveAllState();
        this.showToast('📁 Đã nạp lại trọn bộ dữ liệu mẫu Canh Thuận!', 'success');
        this.renderCurrentView();
    }

    onCreateBlankTKB() {
        if (!confirm('Xóa trắng bàn cờ để khởi tạo TKB mới cho trường khác?')) return;
        this.engine.pushUndo('Trước khi Tạo TKB Mới');
        this.engine.initCleanTimetableForUser('Trường Học Mới');
        this.engine.unplacedCards = [];
        this.engine.vsConstraints.slotLocks = {};
        this.engine.syncPeriodsWithSessionMode();
        this.engine.saveAllState();
        this.switchTab('params');
        this.showToast('➕ Đã tạo không gian TKB mới! Hãy khai báo Trường & Lớp ở Tab 1.', 'info');
    }

    runAutoSolve(deepOptimize) {
        const res = this.engine.solveVietSchoolPro({ deepOptimize, preserveLocked: true });
        this.selectedSource = null;
        this.renderCurrentView();
        const msg = deepOptimize
            ? `🎯 Tối ưu sâu hoàn tất trong ${res.elapsedMs}ms (${res.improvements} bước cải thiện) • Điểm: ${res.quality.score}/100 • Chưa xếp: ${res.unplacedCount}`
            : `⚡ Xếp tự động hoàn tất trong ${res.elapsedMs}ms • Điểm: ${res.quality.score}/100 • Chưa xếp: ${res.unplacedCount}`;
        this.showToast(msg, res.unplacedCount === 0 && res.quality.hardConflicts.length === 0 ? 'success' : 'warn');
    }

    onUndo() {
        const res = this.engine.undo();
        if (res.success) {
            this.selectedSource = null;
            this.showToast(`↩️ Đã hoàn tác: ${res.label}`);
            this.renderCurrentView();
        }
    }

    onRedo() {
        const res = this.engine.redo();
        if (res.success) {
            this.selectedSource = null;
            this.showToast(`↪️ Đã làm lại: ${res.label}`);
            this.renderCurrentView();
        }
    }

    onSaveSnapshotPrompt() {
        const name = prompt('Nhập tên Mã Thời khóa biểu cần lưu (VD: TKB Tuần 15 - Từ 14/12/2026):', `TKB Ngày ${new Date().toLocaleDateString('vi-VN')}`);
        if (!name) return;
        this.engine.saveCurrentAsSnapshot(name);
        this.showToast(`📸 Đã lưu phiên bản: ${name}`, 'success');
        this.renderCurrentView();
    }

    setBoardViewMode(mode) {
        this.boardViewMode = mode;
        this.selectedSource = null;
        this.renderCurrentView();
    }

    onSelectDiffSnapshot(snapId) {
        this.engine.diffSnapshotId = snapId;
        this.renderCurrentView();
    }

    toggleSidePanel() {
        this.sidePanelCollapsed = !this.sidePanelCollapsed;
        this.renderCurrentView();
    }

    clearSelection() {
        this.selectedSource = null;
        this.renderCurrentView();
    }

    onSelectUnplaced(index) {
        this.selectedSource = { type: 'unplaced', index };
        const card = this.engine.unplacedCards[index];
        if (card) this.highlightedTeacher = card.teacher;
        this.renderCurrentView();
    }

    onCellClick(classId, d, p) {
        const cell = this.engine.timetable?.[classId]?.[d]?.[p];
        if (cell && cell.teacher && cell.teacher !== 'GVCN') {
            this.highlightedTeacher = cell.teacher;
        }

        // Nếu chưa chọn nguồn -> chọn ô này làm nguồn (nếu có tiết và không khóa)
        if (!this.selectedSource) {
            if (cell) {
                this.selectedSource = { type: 'grid', classId, day: d, period: p };
            }
            this.renderCurrentView();
            return;
        }

        // Nếu click lại đúng ô đang chọn -> bỏ chọn
        if (this.selectedSource.type === 'grid' &&
            this.selectedSource.classId === classId && this.selectedSource.day === d && this.selectedSource.period === p) {
            this.selectedSource = null;
            this.renderCurrentView();
            return;
        }

        // Nếu click sang lớp khác -> đổi sang chọn ô của lớp mới
        const srcClass = this.selectedSource.type === 'grid'
            ? this.selectedSource.classId
            : this.engine.unplacedCards[this.selectedSource.index]?.classId;
        if (srcClass !== classId) {
            this.selectedSource = cell ? { type: 'grid', classId, day: d, period: p } : null;
            this.renderCurrentView();
            return;
        }

        // Thực thi hoán đổi / đặt tiết
        const res = this.engine.executeSmartDrop(this.selectedSource, { classId, day: d, period: p }, true);
        if (res.success) {
            this.selectedSource = null;
            this.showToast(res.status === 'warn' ? `⚠️ Đã đổi tiết (Lưu ý: ${res.reasons[0]})` : `✅ ${res.reasons[0]}`, res.status === 'warn' ? 'warn' : 'success');
        } else {
            this.showToast(`⛔ Không thể đặt: ${res.reason}`, 'error');
        }
        this.renderCurrentView();
    }

    onCellDblClick(classId, d, p) {
        const cell = this.engine.timetable?.[classId]?.[d]?.[p];
        if (!cell) return;
        const locked = this.engine.toggleSlotLock(classId, d, p);
        this.selectedSource = null;
        this.showToast(locked ? `🔒 Đã khóa ghim tiết ${cell.subject} (${classId})` : `🔓 Đã mở khóa tiết ${cell.subject} (${classId})`);
        this.renderCurrentView();
    }

    onToggleLockSelected() {
        if (!this.selectedSource || this.selectedSource.type !== 'grid') return;
        this.onCellDblClick(this.selectedSource.classId, this.selectedSource.day, this.selectedSource.period);
    }

    onMoveSelectedToUnplaced() {
        if (!this.selectedSource || this.selectedSource.type !== 'grid') return;
        const res = this.engine.moveCellToUnplaced(this.selectedSource.classId, this.selectedSource.day, this.selectedSource.period);
        if (res.success) {
            this.selectedSource = null;
            this.showToast('📤 Đã gỡ tiết ra Khay chờ bên phải.');
            this.renderCurrentView();
        } else {
            this.showToast('⛔ ' + res.reason, 'error');
        }
    }

    // HTML5 Drag & Drop mượt mà
    onDragStartCell(event, classId, d, p) {
        this.dragPayload = { type: 'grid', classId, day: d, period: p };
        this.selectedSource = this.dragPayload;
        const cell = this.engine.timetable?.[classId]?.[d]?.[p];
        if (cell) this.highlightedTeacher = cell.teacher;
        try { event.dataTransfer.setData('text/plain', JSON.stringify(this.dragPayload)); } catch (_) {}
    }

    onDragStartUnplaced(event, index) {
        this.dragPayload = { type: 'unplaced', index };
        this.selectedSource = this.dragPayload;
        try { event.dataTransfer.setData('text/plain', JSON.stringify(this.dragPayload)); } catch (_) {}
    }

    onDropOnCell(event, classId, d, p) {
        event.preventDefault();
        const src = this.dragPayload || this.selectedSource;
        if (!src) return;
        const res = this.engine.executeSmartDrop(src, { classId, day: d, period: p }, true);
        this.dragPayload = null;
        this.selectedSource = null;
        if (res.success) {
            this.showToast(res.status === 'warn' ? `⚠️ Đã thả tiết (${res.reasons[0]})` : `✅ ${res.reasons[0]}`, res.status === 'warn' ? 'warn' : 'success');
        } else {
            this.showToast(`⛔ ${res.reason}`, 'error');
        }
        this.renderCurrentView();
    }

    // Handlers Tab 1 (Tham số)
    saveSchoolParams() {
        if (!this.engine.schoolConfig) this.engine.schoolConfig = {};
        this.engine.schoolConfig.schoolName = document.getElementById('vsSchoolName')?.value?.trim() || this.engine.schoolConfig.schoolName;
        this.engine.schoolConfig.academicYear = document.getElementById('vsAcademicYear')?.value?.trim() || '2026 - 2027';
        this.engine.schoolConfig.semester = document.getElementById('vsSemester')?.value || 'Học kỳ I';
        this.engine.schoolConfig.applyFromDate = document.getElementById('vsApplyDate')?.value?.trim() || '';
        const mode = document.getElementById('vsSessionModeSel')?.value || '1_session';
        const aft = Number(document.getElementById('vsAfternoonCountSel')?.value) || 3;
        this.engine.setSessionMode(mode, aft);
        this.showToast('💾 Đã lưu Tham số hệ thống thành công!', 'success');
        this.renderCurrentView();
    }

    onAddClass() {
        const name = document.getElementById('vsNewClassName')?.value?.trim();
        if (!name) return;
        if (this.engine.classes.includes(name)) return this.showToast('Lớp này đã tồn tại!', 'warn');
        this.engine.addClass(name);
        this.engine.syncPeriodsWithSessionMode();
        this.engine.saveAllState();
        this.showToast(`✅ Đã thêm lớp ${name}`, 'success');
        this.renderCurrentView();
    }

    onRemoveClass(name) {
        if (!confirm(`Xóa lớp ${name} và toàn bộ phân công của lớp này?`)) return;
        this.engine.removeClass(name);
        this.engine.saveAllState();
        this.renderCurrentView();
    }

    onAddSubject() {
        const name = document.getElementById('vsNewSubName')?.value?.trim();
        if (!name) return;
        this.engine.subjects.push({ id: 'sub_' + Date.now(), name, periodsPerWeek: 2, doublePeriod: false, roomReq: null, color: '#0b5ed7' });
        this.engine.saveAllState();
        this.renderCurrentView();
    }

    onToggleSubjectDouble(idx, checked) {
        if (this.engine.subjects[idx]) {
            this.engine.subjects[idx].doublePeriod = checked;
            this.engine.saveAllState();
        }
    }

    onChangeSubjectRoom(idx, roomId) {
        if (this.engine.subjects[idx]) {
            this.engine.subjects[idx].roomReq = roomId || null;
            this.engine.saveAllState();
        }
    }

    onAddRoom() {
        const name = document.getElementById('vsNewRoomName')?.value?.trim();
        const cap = Number(document.getElementById('vsNewRoomCap')?.value) || 1;
        if (!name) return;
        this.engine.specialRooms.push({ id: 'room_' + Date.now(), name, capacity: cap, icon: '🏢' });
        this.engine.saveAllState();
        this.renderCurrentView();
    }

    onDeleteRoom(idx) {
        this.engine.specialRooms.splice(idx, 1);
        this.engine.saveAllState();
        this.renderCurrentView();
    }

    // Handlers Tab 2 (PCCM)
    openQuickAddPCCM() {
        const el = document.getElementById('vsQuickPccmForm');
        if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
    }

    saveQuickAddPCCM() {
        const classId = document.getElementById('vsPccmClass')?.value;
        const subject = document.getElementById('vsPccmSubject')?.value;
        const teacher = document.getElementById('vsPccmTeacher')?.value?.trim();
        const periods = Number(document.getElementById('vsPccmPeriods')?.value) || 1;
        const coTeacher = document.getElementById('vsPccmCoTeacher')?.value?.trim() || null;
        const mergeGroup = document.getElementById('vsPccmMergeGroup')?.value?.trim() || null;
        if (!classId || !subject || !teacher) return this.showToast('Vui lòng nhập đủ Lớp, Môn và Giáo viên!', 'warn');
        const subObj = (this.engine.subjects || []).find(s => s.name === subject);
        this.engine.addAssignment({
            class: classId, classId, subject, teacher, coTeacher, mergeGroup,
            periods, periodsPerWeek: periods,
            doublePeriod: !!subObj?.doublePeriod,
            roomReq: subObj?.roomReq || null
        });
        this.engine.saveAllState();
        this.showToast(`✅ Đã thêm phân công: ${teacher} - ${subject} (${classId}, ${periods}t)`, 'success');
        this.renderCurrentView();
    }

    editPCCMMatrixCell(classId, subject) {
        const existingIdx = (this.engine.assignments || []).findIndex(a => (a.classId || a.class) === classId && a.subject === subject);
        const cur = existingIdx >= 0 ? this.engine.assignments[existingIdx] : null;
        const teacher = prompt(`Phân công môn [${subject}] cho lớp [${classId}]\nNhập tên Giáo viên (để trống để xóa):`, cur ? cur.teacher : '');
        if (teacher === null) return;
        if (!teacher.trim()) {
            if (existingIdx >= 0) this.engine.deleteAssignment(existingIdx);
        } else {
            const pStr = prompt(`Số tiết/tuần môn [${subject}] lớp [${classId}]:`, cur ? String(cur.periodsPerWeek || cur.periods) : '2');
            if (pStr === null) return;
            const periods = Math.max(1, Number(pStr) || 1);
            const subObj = (this.engine.subjects || []).find(s => s.name === subject);
            const obj = {
                ...(cur || {}),
                class: classId, classId, subject, teacher: teacher.trim(),
                periods, periodsPerWeek: periods,
                doublePeriod: cur ? cur.doublePeriod : !!subObj?.doublePeriod,
                roomReq: cur ? cur.roomReq : (subObj?.roomReq || null)
            };
            if (existingIdx >= 0) this.engine.updateAssignment(existingIdx, obj);
            else this.engine.addAssignment(obj);
        }
        this.engine.saveAllState();
        this.renderCurrentView();
    }

    onUpdatePCCMPeriods(idx, val) {
        const p = Math.max(1, Number(val) || 1);
        if (this.engine.assignments[idx]) {
            this.engine.assignments[idx].periods = p;
            this.engine.assignments[idx].periodsPerWeek = p;
            this.engine.saveAllState();
            this.renderCurrentView();
        }
    }

    onDeletePCCM(idx) {
        this.engine.deleteAssignment(idx);
        this.engine.saveAllState();
        this.renderCurrentView();
    }

    // Handlers Tab 3 (Ràng buộc)
    cycleTeacherSlot(teacherName, d, p) {
        const cur = this.engine.getTeacherSlotStatus(teacherName, d, p);
        const next = (cur + 1) % 3;
        // Nếu đang ở lịch nghỉ cả ngày cũ thì xóa offDay để dùng chi tiết từng ô
        if (this.engine.isTeacherOff(teacherName, d)) {
            this.engine.setTeacherOffDay(teacherName, d, false);
        }
        this.engine.setTeacherSlotStatus(teacherName, d, p, next);
        this.renderCurrentView();
    }

    toggleTeacherWholeDay(teacherName, d) {
        const totalP = this.engine.getTotalPeriodsPerDay();
        const alreadyAllBlocked = Array.from({ length: totalP }, (_, p) => this.engine.getTeacherSlotStatus(teacherName, d, p) === 2).every(Boolean);
        if (this.engine.isTeacherOff(teacherName, d)) this.engine.setTeacherOffDay(teacherName, d, false);
        for (let p = 0; p < totalP; p++) {
            this.engine.setTeacherSlotStatus(teacherName, d, p, alreadyAllBlocked ? 0 : 2);
        }
        this.renderCurrentView();
    }

    clearTeacherMatrix(teacherName) {
        delete this.engine.vsConstraints.teacherSlotMatrix[teacherName];
        for (let d = 0; d < 6; d++) {
            if (this.engine.isTeacherOff(teacherName, d)) this.engine.setTeacherOffDay(teacherName, d, false);
        }
        this.engine.saveAllState();
        this.showToast(`🧹 Đã xóa sạch ràng buộc bận của ${teacherName}`);
        this.renderCurrentView();
    }

    addDeptMeetingLock() {
        const deptName = document.getElementById('vsDeptName')?.value?.trim();
        const day = Number(document.getElementById('vsDeptDay')?.value) || 0;
        const session = document.getElementById('vsDeptSession')?.value || 'afternoon';
        const rawT = document.getElementById('vsDeptTeachers')?.value?.trim() || '';
        const teachers = rawT.split(',').map(s => s.trim()).filter(Boolean);
        if (!deptName || !teachers.length) return this.showToast('Nhập tên tổ và danh sách giáo viên!', 'warn');
        this.engine.vsConstraints.deptMeetingLocks.push({ id: 'dl_' + Date.now(), deptName, day, session, teachers });
        this.engine.saveVSExtensions();
        this.renderCurrentView();
    }

    deleteDeptLock(idx) {
        this.engine.vsConstraints.deptMeetingLocks.splice(idx, 1);
        this.engine.saveVSExtensions();
        this.renderCurrentView();
    }

    addSubjectOrderRule() {
        const beforeSubject = document.getElementById('vsRuleBefore')?.value;
        const afterSubject = document.getElementById('vsRuleAfter')?.value;
        if (!beforeSubject || !afterSubject || beforeSubject === afterSubject) {
            return this.showToast('Hãy chọn 2 môn học khác nhau!', 'warn');
        }
        this.engine.vsConstraints.subjectOrderRules.push({
            id: 'ord_' + Date.now(),
            beforeSubject, afterSubject,
            note: `${beforeSubject} xếp trước ${afterSubject} trong tuần`
        });
        this.engine.saveVSExtensions();
        this.renderCurrentView();
    }

    deleteSubjectOrderRule(idx) {
        this.engine.vsConstraints.subjectOrderRules.splice(idx, 1);
        this.engine.saveVSExtensions();
        this.renderCurrentView();
    }

    applyWeightPreset(preset) {
        const w = this.engine.vsConstraints.weights;
        if (preset === 'balanced') {
            Object.assign(w, { wGap: 80, wSessions: 65, wDouble: 75, wGolden: 70, wPE: 90, wOrder: 70, wStudentGap: 95, wAfternoon: 65 });
        } else if (preset === 'teacher') {
            Object.assign(w, { wGap: 100, wSessions: 95, wDouble: 70, wGolden: 55, wPE: 75, wOrder: 50, wStudentGap: 85, wAfternoon: 60 });
        } else if (preset === 'pedagogy') {
            Object.assign(w, { wGap: 60, wSessions: 45, wDouble: 90, wGolden: 100, wPE: 100, wOrder: 90, wStudentGap: 100, wAfternoon: 85 });
        }
        this.engine.saveVSExtensions();
        this.showToast(`🎛️ Đã nạp bộ trọng số Ép nâng cao: ${preset.toUpperCase()}`, 'success');
        this.renderCurrentView();
    }

    // Handlers Tab 5 (Dạy thay)
    selectSlotForSub(day, period, classId, subject) {
        this.subSelectedSlot = { day, period, classId, subject };
        this.renderCurrentView();
    }

    assignSubstitute(subTeacher) {
        if (!this.subSelectedSlot) return;
        const reason = document.getElementById('vsSubReason')?.value?.trim() || 'Nghỉ phép / Công tác';
        this.engine.addSubstitution({
            day: this.subSelectedSlot.day,
            period: this.subSelectedSlot.period,
            classId: this.subSelectedSlot.classId,
            subject: this.subSelectedSlot.subject,
            absentTeacher: this.subAbsentTeacher,
            substituteTeacher: subTeacher,
            reason
        });
        this.showToast(`✅ Đã gán ${subTeacher} dạy thay lớp ${this.subSelectedSlot.classId}!`, 'success');
        this.renderCurrentView();
    }

    copyZaloSubstitution() {
        const txt = this.engine.buildZaloSubstitutionText();
        navigator.clipboard?.writeText(txt).then(() => {
            this.showToast('📋 Đã copy thông báo dạy thay — Thầy dán ngay vào nhóm Zalo trường nhé!', 'success');
        }).catch(() => {
            this.showToast('Hãy bôi đen khung văn bản bên phải và nhấn Ctrl+C để copy.');
        });
    }
}
