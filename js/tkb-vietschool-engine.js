/**
 * ==============================================================================
 * EDUSTUDIO x VIETSCHOOL PRO TKB ENGINE v4.0
 * Lõi thuật toán xếp Thời khóa biểu lai 2 Pha (CSP + Local Search),
 * hỗ trợ 1/2 Buổi, 5 Nhóm Ràng buộc + Ép nâng cao, Gộp lớp/Đồng giảng,
 * Kéo-Thả 3 trạng thái, Undo/Redo, Diff phiên bản và Tìm GV Dạy thay 1 chạm.
 * ==============================================================================
 * Chủ quản: Thầy Nguyễn Tá Quan
 */

import { SmartTKBEngine } from './tkb-engine.js?v=3.10.59';

export class VietSchoolTKBEngine extends SmartTKBEngine {
    constructor() {
        super();

        // 1. Cấu hình 1 Buổi / 2 Buổi Sáng - Chiều
        this.sessionMode = '1_session'; // '1_session' | '2_sessions'
        this.morningPeriods = 5;
        this.afternoonPeriods = 3; // 3 hoặc 4 tiết chiều khi bật 2 buổi
        this.campusList = [
            { id: 'cs_chinh', name: 'Cơ sở Chính', note: 'Trụ sở chính nhà trường' }
        ];

        // 2. Hệ thống Ràng buộc nâng cao & Trọng số "Ép nâng cao" chuẩn VietSchool
        this.vsConstraints = {
            // Trọng số Ép nâng cao (0 = Tắt, 25 = Nhẹ, 50 = Trung bình, 80 = Ép chặt, 100 = Bắt buộc tối đa)
            weights: {
                wGap: 80,          // Ép giảm tiết trống giữa giờ của GV
                wSessions: 65,     // Ép gom buổi dạy / tăng buổi nghỉ cho GV
                wDouble: 75,       // Ép ghép tiết đôi liền nhau
                wGolden: 70,       // Ép môn chính (Toán, Văn, Anh) vào tiết vàng 1-3
                wPE: 90,           // Ép GDTC tránh tiết 5 nắng gắt
                wOrder: 70,        // Ép thứ tự Môn dạy trước - Môn dạy sau
                wStudentGap: 95,   // Ép học sinh không trống tiết giữa buổi (= 0)
                wAfternoon: 65     // Ép phân bổ môn chính sáng / tăng cường chiều (2 buổi)
            },
            maxTeacherGapsPerSession: 1,
            maxTeacherSessionsPerWeek: 5,
            maxStudentGapsPerSession: 0,
            // Ma trận cấm/hạn chế từng ô của từng GV: { [teacherName]: { "d_p": 1(vàng hạn chế) | 2(đỏ bận/cấm) } }
            teacherSlotMatrix: {},
            // Khóa họp tổ chuyên môn: [{ id, deptName, day, session: 'morning'|'afternoon'|'all', teachers: [] }]
            deptMeetingLocks: [],
            // Quy tắc Môn dạy trước - Môn dạy sau trong tuần: [{ id, beforeSubject, afterSubject, note }]
            subjectOrderRules: [
                { id: 'ord_1', beforeSubject: 'Lịch Sử', afterSubject: 'Địa Lí', note: 'Học Lịch Sử trước Địa Lí trong tuần (khi không so le)' }
            ],
            // Quy tắc buổi cho từng môn (khi bật 2 buổi): { [subjectName]: 'morning'|'afternoon'|'any' }
            subjectSessionPref: {
                'Toán': 'morning',
                'Ngữ Văn': 'morning',
                'Tiếng Anh': 'morning',
                'KHTN (Lý-Hóa-Sinh)': 'morning',
                'HĐTN, HN': 'afternoon',
                'Giáo Dục Thể Chất': 'afternoon',
                'Âm Nhạc': 'afternoon',
                'Mĩ Thuật': 'afternoon',
                'Giáo Dục Địa Phương': 'afternoon'
            },
            // Khóa ghim từng ô cụ thể: { "6A1_0_0": true }
            slotLocks: {}
        };

        // 3. Khay tiết chưa xếp (Unplaced cards) để kéo thả trực tiếp
        this.unplacedCards = [];

        // 4. Undo / Redo Stack (tối đa 30 bước)
        this.undoStack = [];
        this.redoStack = [];
        this.maxUndoSteps = 30;

        // 5. Nhật ký phân công dạy thay trong tuần
        this.substitutions = [];

        // 6. Trạng thái so sánh phiên bản (Diff)
        this.diffSnapshotId = '';

        // Nạp cấu hình mở rộng đã lưu (nếu có)
        this.loadVSExtensions();
        this.syncPeriodsWithSessionMode();
    }

    // =========================================================================
    // LƯU / NẠP CẤU HÌNH MỞ RỘNG (AN TOÀN, KHÔNG GHI ĐÈ SCHEMA CŨ)
    // =========================================================================

    getVSExtStorageKey() {
        const base = typeof this.getUserStorageKey === 'function' ? this.getUserStorageKey() : 'edusto_tkb_default';
        return `${base}_vs_pro_v4`;
    }

    saveVSExtensions() {
        try {
            const payload = {
                sessionMode: this.sessionMode,
                morningPeriods: this.morningPeriods,
                afternoonPeriods: this.afternoonPeriods,
                campusList: this.campusList,
                vsConstraints: this.vsConstraints,
                unplacedCards: this.unplacedCards,
                substitutions: this.substitutions
            };
            localStorage.setItem(this.getVSExtStorageKey(), JSON.stringify(payload));
        } catch (e) {
            console.warn('[VietSchoolTKBEngine] Lỗi lưu cấu hình mở rộng:', e);
        }
    }

    loadVSExtensions() {
        try {
            const raw = localStorage.getItem(this.getVSExtStorageKey());
            if (!raw) return;
            const data = JSON.parse(raw);
            if (data.sessionMode) this.sessionMode = data.sessionMode;
            if (data.morningPeriods) this.morningPeriods = Number(data.morningPeriods) || 5;
            if (data.afternoonPeriods) this.afternoonPeriods = Number(data.afternoonPeriods) || 3;
            if (Array.isArray(data.campusList) && data.campusList.length) this.campusList = data.campusList;
            if (data.vsConstraints) {
                this.vsConstraints = {
                    ...this.vsConstraints,
                    ...data.vsConstraints,
                    weights: { ...this.vsConstraints.weights, ...(data.vsConstraints.weights || {}) }
                };
            }
            if (Array.isArray(data.unplacedCards)) this.unplacedCards = data.unplacedCards;
            if (Array.isArray(data.substitutions)) this.substitutions = data.substitutions;
        } catch (e) {
            console.warn('[VietSchoolTKBEngine] Lỗi nạp cấu hình mở rộng:', e);
        }
    }

    saveAllState() {
        this.saveState();
        this.saveVSExtensions();
    }

    // =========================================================================
    // CHẾ ĐỘ 1 BUỔI / 2 BUỔI SÁNG - CHIỀU
    // =========================================================================

    getTotalPeriodsPerDay() {
        return this.sessionMode === '2_sessions'
            ? (this.morningPeriods + this.afternoonPeriods)
            : this.morningPeriods;
    }

    isAfternoonPeriod(pIdx) {
        return this.sessionMode === '2_sessions' && pIdx >= this.morningPeriods;
    }

    getPeriodLabel(pIdx) {
        if (this.sessionMode === '2_sessions') {
            if (pIdx < this.morningPeriods) return `S${pIdx + 1}`;
            return `C${pIdx - this.morningPeriods + 1}`;
        }
        return `T${pIdx + 1}`;
    }

    getPeriodFullLabel(pIdx) {
        if (this.sessionMode === '2_sessions') {
            if (pIdx < this.morningPeriods) return `Sáng - Tiết ${pIdx + 1}`;
            return `Chiều - Tiết ${pIdx - this.morningPeriods + 1}`;
        }
        return `Tiết ${pIdx + 1}`;
    }

    syncPeriodsWithSessionMode() {
        const total = this.getTotalPeriodsPerDay();
        this.PERIODS = Array.from({ length: total }, (_, i) => i + 1);
        if (!this.schoolConfig) this.schoolConfig = {};
        this.schoolConfig.session = this.sessionMode === '2_sessions'
            ? `2 Buổi (Sáng ${this.morningPeriods} tiết + Chiều ${this.afternoonPeriods} tiết)`
            : `1 Buổi Sáng (${this.morningPeriods} tiết/buổi)`;

        // Bảo đảm cấu trúc mảng timetable khớp chiều dài mới mà không mất tiết đã xếp
        if (!this.timetable) this.timetable = {};
        for (const c of this.classes) {
            if (!Array.isArray(this.timetable[c])) this.timetable[c] = [];
            for (let d = 0; d < this.DAYS.length; d++) {
                if (!Array.isArray(this.timetable[c][d])) this.timetable[c][d] = [];
                while (this.timetable[c][d].length < total) {
                    this.timetable[c][d].push(null);
                }
                if (this.timetable[c][d].length > total) {
                    this.timetable[c][d] = this.timetable[c][d].slice(0, total);
                }
            }
        }
    }

    setSessionMode(mode, afternoonCount = 3) {
        this.pushUndo(`Đổi chế độ sang ${mode === '2_sessions' ? '2 Buổi' : '1 Buổi'}`);
        this.sessionMode = mode === '2_sessions' ? '2_sessions' : '1_session';
        this.afternoonPeriods = Math.max(2, Math.min(5, Number(afternoonCount) || 3));
        this.syncPeriodsWithSessionMode();
        this.saveAllState();
    }

    // =========================================================================
    // UNDO / REDO STACK (30 BƯỚC)
    // =========================================================================

    pushUndo(label = 'Thao tác TKB') {
        const snapshot = {
            label,
            time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            timetable: JSON.parse(JSON.stringify(this.timetable || {})),
            unplacedCards: JSON.parse(JSON.stringify(this.unplacedCards || [])),
            slotLocks: JSON.parse(JSON.stringify(this.vsConstraints.slotLocks || {})),
            sessionMode: this.sessionMode,
            afternoonPeriods: this.afternoonPeriods
        };
        this.undoStack.push(snapshot);
        if (this.undoStack.length > this.maxUndoSteps) this.undoStack.shift();
        this.redoStack = [];
    }

    undo() {
        if (this.undoStack.length === 0) return { success: false, reason: 'Không còn bước nào để hoàn tác.' };
        const current = {
            label: 'Trạng thái trước khi hoàn tác',
            time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            timetable: JSON.parse(JSON.stringify(this.timetable || {})),
            unplacedCards: JSON.parse(JSON.stringify(this.unplacedCards || [])),
            slotLocks: JSON.parse(JSON.stringify(this.vsConstraints.slotLocks || {})),
            sessionMode: this.sessionMode,
            afternoonPeriods: this.afternoonPeriods
        };
        this.redoStack.push(current);
        const prev = this.undoStack.pop();
        this.sessionMode = prev.sessionMode || this.sessionMode;
        this.afternoonPeriods = prev.afternoonPeriods || this.afternoonPeriods;
        this.timetable = prev.timetable;
        this.unplacedCards = prev.unplacedCards || [];
        this.vsConstraints.slotLocks = prev.slotLocks || {};
        this.syncPeriodsWithSessionMode();
        this.saveAllState();
        return { success: true, label: prev.label };
    }

    redo() {
        if (this.redoStack.length === 0) return { success: false, reason: 'Không còn bước nào để làm lại.' };
        const current = {
            label: 'Trạng thái trước khi làm lại',
            time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            timetable: JSON.parse(JSON.stringify(this.timetable || {})),
            unplacedCards: JSON.parse(JSON.stringify(this.unplacedCards || [])),
            slotLocks: JSON.parse(JSON.stringify(this.vsConstraints.slotLocks || {})),
            sessionMode: this.sessionMode,
            afternoonPeriods: this.afternoonPeriods
        };
        this.undoStack.push(current);
        const next = this.redoStack.pop();
        this.sessionMode = next.sessionMode || this.sessionMode;
        this.afternoonPeriods = next.afternoonPeriods || this.afternoonPeriods;
        this.timetable = next.timetable;
        this.unplacedCards = next.unplacedCards || [];
        this.vsConstraints.slotLocks = next.slotLocks || {};
        this.syncPeriodsWithSessionMode();
        this.saveAllState();
        return { success: true, label: next.label };
    }

    // =========================================================================
    // KHÓA GHIM Ô & MA TRẬN LỊCH BẬN GIÁO VIÊN
    // =========================================================================

    getSlotLockKey(classId, d, p) {
        return `${classId}_${d}_${p}`;
    }

    isSlotLocked(classId, d, p) {
        const cell = this.timetable?.[classId]?.[d]?.[p];
        if (cell && cell.isFixed) return true;
        return !!this.vsConstraints.slotLocks[this.getSlotLockKey(classId, d, p)];
    }

    toggleSlotLock(classId, d, p) {
        const key = this.getSlotLockKey(classId, d, p);
        const nowLocked = !this.vsConstraints.slotLocks[key];
        if (nowLocked) this.vsConstraints.slotLocks[key] = true;
        else delete this.vsConstraints.slotLocks[key];
        const cell = this.timetable?.[classId]?.[d]?.[p];
        if (cell) cell.isLocked = nowLocked;
        this.saveAllState();
        return nowLocked;
    }

    getTeacherSlotStatus(teacherName, d, p) {
        if (!teacherName) return 0;
        const clean = this.normalizeTeacherName(teacherName);
        // 1. Kiểm tra lịch nghỉ cả ngày từ teacherConstraints cũ
        if (this.isTeacherOff(teacherName, d)) return 2;
        if (p === 0 && this.isTeacherAvoidFirstPeriod(teacherName)) return 1;
        // 2. Kiểm tra khóa họp tổ chuyên môn
        const isAft = this.isAfternoonPeriod(p);
        for (const lock of (this.vsConstraints.deptMeetingLocks || [])) {
            if (Number(lock.day) !== Number(d)) continue;
            const matchSession = lock.session === 'all' || (lock.session === 'morning' && !isAft) || (lock.session === 'afternoon' && isAft);
            if (!matchSession) continue;
            if ((lock.teachers || []).some(t => this.normalizeTeacherName(t) === clean)) {
                return 2;
            }
        }
        // 3. Kiểm tra ma trận ô chi tiết VietSchool
        const matrix = this.vsConstraints.teacherSlotMatrix[teacherName] || this.vsConstraints.teacherSlotMatrix[clean];
        if (matrix && matrix[`${d}_${p}`]) return Number(matrix[`${d}_${p}`]);
        return 0;
    }

    setTeacherSlotStatus(teacherName, d, p, status) {
        if (!teacherName) return;
        if (!this.vsConstraints.teacherSlotMatrix[teacherName]) {
            this.vsConstraints.teacherSlotMatrix[teacherName] = {};
        }
        const key = `${d}_${p}`;
        if (!status) delete this.vsConstraints.teacherSlotMatrix[teacherName][key];
        else this.vsConstraints.teacherSlotMatrix[teacherName][key] = status;
        this.saveVSExtensions();
    }

    normalizeTeacherName(name) {
        return String(name || '').replace(/^(Thầy|Cô)\s+/i, '').trim().toLowerCase();
    }

    teachersMatch(t1, t2) {
        if (!t1 || !t2) return false;
        if (t1 === 'GVCN' || t2 === 'GVCN') return false;
        return this.normalizeTeacherName(t1) === this.normalizeTeacherName(t2);
    }

    // Kiểm tra GV (hoặc đồng giảng) có đang bận dạy lớp khác tại (d, p) không (cho phép trùng nếu cùng mergeGroup)
    findTeacherConflictAt(teacherName, d, p, ignoreClassId = null, mergeGroup = null) {
        if (!teacherName || teacherName === 'GVCN') return null;
        for (const c of this.classes) {
            if (c === ignoreClassId) continue;
            const cell = this.timetable?.[c]?.[d]?.[p];
            if (!cell) continue;
            if (mergeGroup && cell.mergeGroup && cell.mergeGroup === mergeGroup) continue;
            if (this.teachersMatch(cell.teacher, teacherName) || this.teachersMatch(cell.coTeacher, teacherName)) {
                return { classId: c, subject: cell.subject, teacher: cell.teacher };
            }
        }
        return null;
    }

    findRoomConflictAt(roomId, d, p, ignoreClassId = null, mergeGroup = null) {
        if (!roomId) return null;
        const roomObj = (this.specialRooms || []).find(r => r.id === roomId || r.name === roomId);
        const capacity = roomObj ? (Number(roomObj.capacity) || 1) : 1;
        const usedBy = [];
        for (const c of this.classes) {
            if (c === ignoreClassId) continue;
            const cell = this.timetable?.[c]?.[d]?.[p];
            if (!cell || !cell.room) continue;
            if (mergeGroup && cell.mergeGroup && cell.mergeGroup === mergeGroup) continue;
            if (cell.room === roomId) usedBy.push(c);
        }
        if (usedBy.length >= capacity) {
            return { roomName: roomObj ? roomObj.name : roomId, usedBy, capacity };
        }
        return null;
    }

    // =========================================================================
    // ĐÁNH GIÁ CHẤT LƯỢNG & TÍNH ĐIỂM PHẠT (HÀM MỤC TIÊU CHO ÉP NÂNG CAO)
    // =========================================================================

    isCoreSubject(subName) {
        const s = String(subName || '').toLowerCase();
        return s.includes('toán') || s.includes('ngữ văn') || s.includes('văn') || s.includes('tiếng anh') || s.includes('anh');
    }

    isPESubject(subName) {
        const s = String(subName || '').toLowerCase();
        return s.includes('thể chất') || s === 'gdtc' || s.includes('thể dục');
    }

    isDoubleCandidate(subName) {
        const list = (this.fixedConstraints?.doublePeriodSubjects || ['Toán', 'Ngữ Văn', 'Tiếng Anh', 'KHTN', 'Tin học']);
        const s = String(subName || '').toLowerCase();
        return list.some(item => s.includes(String(item).toLowerCase()));
    }

    // Đếm tiết trống giữa giờ trong 1 buổi cho 1 mảng tiết [cell0, cell1, ...]
    countGapsInSession(cells) {
        let first = -1, last = -1;
        for (let i = 0; i < cells.length; i++) {
            if (cells[i]) {
                if (first === -1) first = i;
                last = i;
            }
        }
        if (first === -1 || first === last) return 0;
        let gaps = 0;
        for (let i = first + 1; i < last; i++) {
            if (!cells[i]) gaps++;
        }
        return gaps;
    }

    evaluateQuality() {
        const w = this.vsConstraints.weights;
        const hardConflicts = [];
        const softWarnings = [];
        const totalPeriods = this.getTotalPeriodsPerDay();
        const teachers = this.getAllTeachers();

        let totalPenalty = 0;
        let placedCount = 0;
        let totalRequiredCount = 0;

        for (const a of (this.assignments || [])) {
            totalRequiredCount += Number(a.periodsPerWeek || a.periods || 0);
        }

        // 1. Kiểm tra xung đột cứng trên từng ô (Trùng GV, Trùng Phòng, Lịch cấm đỏ)
        for (let d = 0; d < this.DAYS.length; d++) {
            for (let p = 0; p < totalPeriods; p++) {
                const teacherMap = new Map();
                const roomMap = new Map();
                for (const c of this.classes) {
                    const cell = this.timetable?.[c]?.[d]?.[p];
                    if (!cell) continue;
                    if (!cell.isFixed) placedCount++;

                    // Check GV & Co-Teacher
                    const cellTeachers = [cell.teacher, cell.coTeacher].filter(t => t && t !== 'GVCN');
                    for (const t of cellTeachers) {
                        const key = this.normalizeTeacherName(t);
                        const existing = teacherMap.get(key);
                        if (existing && (!cell.mergeGroup || existing.mergeGroup !== cell.mergeGroup)) {
                            hardConflicts.push({
                                type: 'teacher_clash',
                                day: d, period: p, classId: c,
                                message: `Trùng GV ${t} tại ${this.DAYS[d]} ${this.getPeriodLabel(p)} (${existing.classId} & ${c})`
                            });
                            totalPenalty += 500;
                        } else {
                            teacherMap.set(key, { classId: c, mergeGroup: cell.mergeGroup });
                        }

                        const st = this.getTeacherSlotStatus(t, d, p);
                        if (st === 2) {
                            hardConflicts.push({
                                type: 'teacher_forbidden',
                                day: d, period: p, classId: c,
                                message: `GV ${t} đang đăng ký BẬN/NGHỈ vào ${this.DAYS[d]} ${this.getPeriodLabel(p)} (Lớp ${c})`
                            });
                            totalPenalty += 300;
                        } else if (st === 1) {
                            softWarnings.push(`GV ${t} bị xếp vào tiết hạn chế (${this.DAYS[d]} ${this.getPeriodLabel(p)}, lớp ${c})`);
                            totalPenalty += 25;
                        }
                    }

                    // Check Phòng bộ môn
                    if (cell.room) {
                        const rList = roomMap.get(cell.room) || [];
                        rList.push({ classId: c, mergeGroup: cell.mergeGroup });
                        roomMap.set(cell.room, rList);
                    }

                    // Check Môn chính vào tiết 5 sáng
                    if (this.isCoreSubject(cell.subject) && p === this.morningPeriods - 1 && w.wGolden > 0) {
                        totalPenalty += Math.round(w.wGolden * 0.25);
                    }
                    // Check GDTC tiết 5 sáng
                    if (this.isPESubject(cell.subject) && p === this.morningPeriods - 1 && w.wPE > 0) {
                        softWarnings.push(`GDTC lớp ${c} rơi vào tiết 5 sáng ${this.DAYS[d]}`);
                        totalPenalty += Math.round(w.wPE * 0.5);
                    }
                    // Check buổi sáng / chiều nếu 2 buổi
                    if (this.sessionMode === '2_sessions' && w.wAfternoon > 0) {
                        const pref = this.vsConstraints.subjectSessionPref[cell.subject];
                        const isAft = this.isAfternoonPeriod(p);
                        if ((pref === 'morning' && isAft) || (pref === 'afternoon' && !isAft)) {
                            totalPenalty += Math.round(w.wAfternoon * 0.2);
                        }
                    }
                }

                // Kiểm tra quá tải phòng
                for (const [roomId, list] of roomMap.entries()) {
                    const uniqueGroups = new Set(list.map(x => x.mergeGroup || x.classId));
                    const roomObj = (this.specialRooms || []).find(r => r.id === roomId);
                    const cap = roomObj ? (Number(roomObj.capacity) || 1) : 1;
                    if (uniqueGroups.size > cap) {
                        hardConflicts.push({
                            type: 'room_clash',
                            day: d, period: p,
                            message: `Quá tải ${roomObj ? roomObj.name : roomId} tại ${this.DAYS[d]} ${this.getPeriodLabel(p)} (${list.map(x => x.classId).join(', ')})`
                        });
                        totalPenalty += 400;
                    }
                }
            }
        }

        // 2. Kiểm tra tiết trống học sinh & thứ tự Môn dạy trước - sau
        let totalStudentGaps = 0;
        for (const c of this.classes) {
            for (let d = 0; d < this.DAYS.length; d++) {
                const dayArr = this.timetable?.[c]?.[d] || [];
                const mGaps = this.countGapsInSession(dayArr.slice(0, this.morningPeriods));
                const aGaps = this.sessionMode === '2_sessions'
                    ? this.countGapsInSession(dayArr.slice(this.morningPeriods, totalPeriods))
                    : 0;
                const g = mGaps + aGaps;
                totalStudentGaps += g;
                if (g > this.vsConstraints.maxStudentGapsPerSession) {
                    softWarnings.push(`Lớp ${c} có ${g} tiết trống giữa buổi vào ${this.DAYS[d]}`);
                    totalPenalty += g * Math.round(w.wStudentGap * 0.8);
                }
            }

            // Kiểm tra Môn dạy trước - Môn dạy sau
            if (w.wOrder > 0) {
                for (const rule of (this.vsConstraints.subjectOrderRules || [])) {
                    let firstBefore = 999, firstAfter = 999;
                    for (let d = 0; d < this.DAYS.length; d++) {
                        for (let p = 0; p < totalPeriods; p++) {
                            const cell = this.timetable?.[c]?.[d]?.[p];
                            if (!cell) continue;
                            const idx = d * 20 + p;
                            if (cell.subject === rule.beforeSubject && idx < firstBefore) firstBefore = idx;
                            if (cell.subject === rule.afterSubject && idx < firstAfter) firstAfter = idx;
                        }
                    }
                    if (firstBefore < 999 && firstAfter < 999 && firstAfter < firstBefore) {
                        totalPenalty += Math.round(w.wOrder * 0.35);
                    }
                }
            }
        }

        // 3. Kiểm tra tiết trống & số buổi dạy của từng Giáo viên
        let totalTeacherGaps = 0;
        let totalOffDays = 0;
        const teacherStats = {};
        for (const t of teachers) {
            let tGaps = 0;
            let tSessions = 0;
            let tPeriods = 0;
            for (let d = 0; d < this.DAYS.length; d++) {
                const mSlots = [];
                const aSlots = [];
                for (let p = 0; p < this.morningPeriods; p++) {
                    mSlots.push(this.findTeacherConflictAt(t, d, p, null, null));
                }
                if (this.sessionMode === '2_sessions') {
                    for (let p = this.morningPeriods; p < totalPeriods; p++) {
                        aSlots.push(this.findTeacherConflictAt(t, d, p, null, null));
                    }
                }
                const mCount = mSlots.filter(Boolean).length;
                const aCount = aSlots.filter(Boolean).length;
                tPeriods += mCount + aCount;
                if (mCount > 0) {
                    tSessions++;
                    const g = this.countGapsInSession(mSlots);
                    tGaps += g;
                    if (g > this.vsConstraints.maxTeacherGapsPerSession) {
                        totalPenalty += (g - this.vsConstraints.maxTeacherGapsPerSession) * Math.round(w.wGap * 0.6);
                    }
                }
                if (aCount > 0) {
                    tSessions++;
                    const g = this.countGapsInSession(aSlots);
                    tGaps += g;
                    if (g > this.vsConstraints.maxTeacherGapsPerSession) {
                        totalPenalty += (g - this.vsConstraints.maxTeacherGapsPerSession) * Math.round(w.wGap * 0.6);
                    }
                }
            }
            const maxSessionsPossible = this.DAYS.length * (this.sessionMode === '2_sessions' ? 2 : 1);
            const offSessions = Math.max(0, maxSessionsPossible - tSessions);
            totalOffDays += offSessions;
            totalTeacherGaps += tGaps;
            if (tSessions > this.vsConstraints.maxTeacherSessionsPerWeek && w.wSessions > 0) {
                totalPenalty += (tSessions - this.vsConstraints.maxTeacherSessionsPerWeek) * Math.round(w.wSessions * 0.45);
            }
            teacherStats[t] = { periods: tPeriods, sessions: tSessions, gaps: tGaps, offSessions };
        }

        // Phạt tiết chưa xếp
        const unplacedPenalty = (this.unplacedCards?.length || 0) * 120;
        totalPenalty += unplacedPenalty;

        // Quy đổi thành thang điểm 0 - 100 trực quan
        const qualityScore = Math.max(0, Math.min(100, Math.round(100 - (hardConflicts.length * 18) - (this.unplacedCards.length * 8) - (totalPenalty * 0.03))));

        // AI Chẩn đoán thông minh (Conflict Explainer)
        const aiDiagnosis = [];
        if (hardConflicts.length > 0) {
            aiDiagnosis.push(`🔴 Có ${hardConflicts.length} xung đột cứng cần xử lý ngay (ưu tiên: ${hardConflicts[0].message}).`);
        }
        if (this.unplacedCards.length > 0) {
            const topTeacher = this.unplacedCards[0].teacher;
            aiDiagnosis.push(`🟠 Còn ${this.unplacedCards.length} tiết chưa xếp được (GV ${topTeacher} / Lớp ${this.unplacedCards[0].classId}). Gợi ý: Bấm "Xếp Tối Ưu Sâu" hoặc nới bớt 1 buổi bận của GV này.`);
        }
        if (totalStudentGaps > 0) {
            aiDiagnosis.push(`🟡 Có ${totalStudentGaps} tiết trống giữa buổi của học sinh — nên dồn tiết đầu buổi hoặc chạy Tối ưu sâu.`);
        }
        if (totalTeacherGaps > teachers.length) {
            aiDiagnosis.push(`💡 Tổng tiết trống GV là ${totalTeacherGaps} tiết. Tăng thanh trượt "Ép giảm tiết trống GV" lên 90–100 và chạy Tối ưu sâu để nén lịch đẹp hơn.`);
        }
        if (aiDiagnosis.length === 0) {
            aiDiagnosis.push(`✅ Thời khóa biểu đạt chuẩn tối ưu: 0 xung đột cứng, 0 tiết chưa xếp, 0 tiết trống học sinh!`);
        }

        return {
            score: qualityScore,
            totalPenalty,
            hardConflicts,
            softWarnings: softWarnings.slice(0, 30),
            totalSoftWarnings: softWarnings.length,
            totalTeacherGaps,
            totalStudentGaps,
            avgOffSessions: teachers.length ? Number((totalOffDays / teachers.length).toFixed(1)) : 0,
            placedCount,
            totalRequiredCount,
            unplacedCount: this.unplacedCards.length,
            teacherStats,
            aiDiagnosis
        };
    }

    // =========================================================================
    // ĐÁNH GIÁ KÉO - THẢ 3 MÀU TỨC THỜI (XANH / VÀNG / ĐỎ)
    // =========================================================================

    evaluateDropTarget(src, dst) {
        // src: { type: 'grid', classId, day, period } | { type: 'unplaced', index }
        // dst: { classId, day, period }
        const reasons = [];
        let status = 'valid';

        if (!dst || !this.timetable?.[dst.classId]) {
            return { status: 'blocked', reasons: ['Ô đích không hợp lệ'] };
        }
        if (this.isSlotLocked(dst.classId, dst.day, dst.period)) {
            return { status: 'blocked', reasons: ['Ô đích đang bị khóa ghim / tiết cố định'] };
        }

        let srcCell = null;
        if (src.type === 'grid') {
            if (src.classId === dst.classId && src.day === dst.day && src.period === dst.period) {
                return { status: 'valid', reasons: ['Vị trí hiện tại'] };
            }
            if (src.classId !== dst.classId) {
                return { status: 'blocked', reasons: ['Chỉ được kéo thả tiết trong cùng một lớp học'] };
            }
            if (this.isSlotLocked(src.classId, src.day, src.period)) {
                return { status: 'blocked', reasons: ['Tiết nguồn đang bị khóa ghim'] };
            }
            srcCell = this.timetable[src.classId][src.day][src.period];
        } else if (src.type === 'unplaced') {
            const card = this.unplacedCards[src.index];
            if (!card) return { status: 'blocked', reasons: ['Không tìm thấy thẻ tiết'] };
            if (card.classId !== dst.classId) {
                return { status: 'blocked', reasons: [`Thẻ tiết này thuộc lớp ${card.classId}, không thể thả sang lớp ${dst.classId}`] };
            }
            srcCell = card;
        }

        if (!srcCell) return { status: 'blocked', reasons: ['Ô nguồn đang trống'] };

        const dstCell = this.timetable[dst.classId][dst.day][dst.period];
        if (src.type === 'unplaced' && dstCell) {
            return { status: 'blocked', reasons: ['Ô đích đã có tiết, hãy thả vào ô trống hoặc hoán đổi'] };
        }

        // Kiểm tra đặt srcCell vào dst
        const checkPlace = (cell, d, p, ignoreClassId) => {
            if (!cell) return;
            const teachers = [cell.teacher, cell.coTeacher].filter(t => t && t !== 'GVCN');
            for (const t of teachers) {
                const clash = this.findTeacherConflictAt(t, d, p, ignoreClassId, cell.mergeGroup);
                if (clash) {
                    status = 'blocked';
                    reasons.push(`Trùng GV ${t} (đang dạy lớp ${clash.classId} - ${clash.subject})`);
                }
                const st = this.getTeacherSlotStatus(t, d, p);
                if (st === 2) {
                    status = 'blocked';
                    reasons.push(`GV ${t} đăng ký BẬN/NGHỈ vào ${this.DAYS[d]} ${this.getPeriodLabel(p)}`);
                } else if (st === 1 && status !== 'blocked') {
                    status = 'warn';
                    reasons.push(`GV ${t} hạn chế dạy tiết này`);
                }
            }
            if (cell.room) {
                const rClash = this.findRoomConflictAt(cell.room, d, p, ignoreClassId, cell.mergeGroup);
                if (rClash) {
                    status = 'blocked';
                    reasons.push(`Trùng ${rClash.roomName} (lớp ${rClash.usedBy.join(', ')} đang dùng)`);
                }
            }
            if (this.isPESubject(cell.subject) && p === this.morningPeriods - 1 && status !== 'blocked') {
                status = 'warn';
                reasons.push('Cảnh báo mềm: GDTC rơi vào tiết 5 cuối buổi sáng');
            }
            if (this.isCoreSubject(cell.subject) && p === this.morningPeriods - 1 && status !== 'blocked') {
                status = 'warn';
                reasons.push('Cảnh báo mềm: Môn chính rơi vào tiết 5 cuối buổi sáng');
            }
        };

        checkPlace(srcCell, dst.day, dst.period, dst.classId);
        // Nếu hoán đổi với dstCell (cùng lớp), kiểm tra chiều ngược lại đưa dstCell về src
        if (src.type === 'grid' && dstCell) {
            checkPlace(dstCell, src.day, src.period, src.classId);
        }

        if (reasons.length === 0) {
            reasons.push(dstCell ? `Hợp lệ 100% — Hoán đổi với ${dstCell.subject}` : 'Hợp lệ 100% — Di chuyển vào ô trống');
        }
        return { status, reasons };
    }

    executeSmartDrop(src, dst, forceAllowWarn = true) {
        const evalRes = this.evaluateDropTarget(src, dst);
        if (evalRes.status === 'blocked') {
            return { success: false, reason: evalRes.reasons.join(' • ') };
        }
        if (evalRes.status === 'warn' && !forceAllowWarn) {
            return { success: false, reason: evalRes.reasons.join(' • ') };
        }

        this.pushUndo(src.type === 'unplaced' ? `Đặt tiết ${this.unplacedCards[src.index]?.subject}` : `Hoán đổi tiết lớp ${dst.classId}`);

        if (src.type === 'grid') {
            const temp = this.timetable[src.classId][src.day][src.period];
            this.timetable[src.classId][src.day][src.period] = this.timetable[dst.classId][dst.day][dst.period];
            this.timetable[dst.classId][dst.day][dst.period] = temp;
        } else if (src.type === 'unplaced') {
            const card = this.unplacedCards.splice(src.index, 1)[0];
            this.timetable[dst.classId][dst.day][dst.period] = {
                subject: card.subject,
                teacher: card.teacher,
                coTeacher: card.coTeacher || null,
                mergeGroup: card.mergeGroup || null,
                room: card.room || null,
                isDouble: !!card.isDouble,
                isFixed: false,
                isLocked: false,
                color: this.getSubjectColor(card.subject)
            };
        }

        this.saveAllState();
        return { success: true, status: evalRes.status, reasons: evalRes.reasons };
    }

    moveCellToUnplaced(classId, d, p) {
        const cell = this.timetable?.[classId]?.[d]?.[p];
        if (!cell) return { success: false, reason: 'Ô đang trống' };
        if (this.isSlotLocked(classId, d, p)) return { success: false, reason: 'Tiết đang khóa ghim, hãy mở khóa trước' };
        this.pushUndo(`Gỡ tiết ${cell.subject} lớp ${classId} ra khay chờ`);
        this.unplacedCards.push({
            id: 'card_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            classId,
            subject: cell.subject,
            teacher: cell.teacher,
            coTeacher: cell.coTeacher || null,
            mergeGroup: cell.mergeGroup || null,
            room: cell.room || null,
            isDouble: false
        });
        this.timetable[classId][d][p] = null;
        this.saveAllState();
        return { success: true };
    }

    // =========================================================================
    // THUẬT TOÁN LAI 2 PHA SIÊU TỐC (CSP + SWAP-REPAIR + LOCAL SEARCH)
    // =========================================================================

    solveVietSchoolPro(options = {}) {
        const t0 = performance.now();
        const deepOptimize = options.deepOptimize !== false;
        const preserveLocked = options.preserveLocked !== false;

        this.pushUndo(deepOptimize ? 'Trước khi Xếp Tối Ưu Sâu (Ép nâng cao)' : 'Trước khi Xếp Tự Động 100%');
        this.syncPeriodsWithSessionMode();

        const totalPeriods = this.getTotalPeriodsPerDay();
        const w = this.vsConstraints.weights;

        // 1. Giữ lại các ô đã khóa ghim (nếu bật preserveLocked)
        const preservedSlots = [];
        if (preserveLocked) {
            for (const c of this.classes) {
                for (let d = 0; d < this.DAYS.length; d++) {
                    for (let p = 0; p < totalPeriods; p++) {
                        const cell = this.timetable?.[c]?.[d]?.[p];
                        if (cell && !cell.isFixed && this.vsConstraints.slotLocks[this.getSlotLockKey(c, d, p)]) {
                            preservedSlots.push({ classId: c, d, p, cell: JSON.parse(JSON.stringify(cell)) });
                        }
                    }
                }
            }
        }

        // 2. Xóa trắng lưới và đặt lại các tiết Cố định (Chào cờ / Sinh hoạt lớp theo cấu hình)
        this.timetable = {};
        for (const c of this.classes) {
            this.timetable[c] = Array.from({ length: this.DAYS.length }, () => Array(totalPeriods).fill(null));
        }

        if (this.fixedConstraints?.lockFlagSalute) {
            const fd = Number(this.fixedConstraints.flagSaluteDay) || 0;
            const fp = Number(this.fixedConstraints.flagSalutePeriod) || 0;
            for (const c of this.classes) {
                if (this.timetable[c][fd] && fp < totalPeriods) {
                    this.timetable[c][fd][fp] = {
                        subject: 'Chào Cờ', teacher: 'GVCN', room: null, isFixed: true, color: '#dc2626'
                    };
                }
            }
        }
        if (this.fixedConstraints?.lockClassMeeting) {
            const md = Number(this.fixedConstraints.classMeetingDay ?? 5);
            const mp = Number(this.fixedConstraints.classMeetingPeriod ?? (this.morningPeriods - 1));
            for (const c of this.classes) {
                if (this.timetable[c][md] && mp < totalPeriods) {
                    const gvcn = this.getHomeroomTeacher(c) || 'GVCN';
                    this.timetable[c][md][mp] = {
                        subject: 'Sinh Hoạt Lớp', teacher: gvcn, room: null, isFixed: true, color: '#059669'
                    };
                }
            }
        }

        // Đặt lại các ô đã khóa ghim và trừ số tiết đã đặt
        const lockedCountMap = {};
        for (const item of preservedSlots) {
            if (!this.timetable[item.classId][item.d][item.p]) {
                item.cell.isLocked = true;
                this.timetable[item.classId][item.d][item.p] = item.cell;
                const k = `${item.classId}__${item.cell.subject}__${this.normalizeTeacherName(item.cell.teacher)}`;
                lockedCountMap[k] = (lockedCountMap[k] || 0) + 1;
            }
        }

        // 3. Xây danh sách thẻ tiết cần xếp (hỗ trợ tiết đôi + phòng bộ môn + đồng giảng + gộp lớp)
        const cards = [];
        const doubleEnabled = this.fixedConstraints?.enableDoublePeriods !== false && w.wDouble > 0;
        const teacherBusyScore = {};
        for (const t of this.getAllTeachers()) {
            let blockedSlots = 0;
            for (let d = 0; d < this.DAYS.length; d++) {
                for (let p = 0; p < totalPeriods; p++) {
                    if (this.getTeacherSlotStatus(t, d, p) === 2) blockedSlots++;
                }
            }
            teacherBusyScore[this.normalizeTeacherName(t)] = blockedSlots;
        }

        for (const a of (this.assignments || [])) {
            const classId = a.classId || a.class;
            if (!classId || !this.timetable[classId]) continue;
            const totalNeed = Number(a.periodsPerWeek || a.periods || 0);
            if (totalNeed <= 0) continue;

            // Bỏ qua nếu môn là Sinh Hoạt Lớp và đã khóa cố định
            if (a.subject === 'Sinh Hoạt Lớp' && this.fixedConstraints?.lockClassMeeting) continue;

            const k = `${classId}__${a.subject}__${this.normalizeTeacherName(a.teacher)}`;
            let remaining = Math.max(0, totalNeed - (lockedCountMap[k] || 0));
            if (remaining <= 0) continue;

            const wantDouble = doubleEnabled && (a.doublePeriod || this.isDoubleCandidate(a.subject)) && remaining >= 2;
            if (wantDouble) {
                const pairs = remaining >= 4 ? Math.min(2, Math.floor(remaining / 2)) : 1;
                for (let i = 0; i < pairs; i++) {
                    cards.push({
                        classId, subject: a.subject, teacher: a.teacher,
                        coTeacher: a.coTeacher || null, mergeGroup: a.mergeGroup || null,
                        room: a.roomReq || null, length: 2,
                        difficulty: (a.mergeGroup ? 200 : 0) + (a.roomReq ? 120 : 0) + 80 + (teacherBusyScore[this.normalizeTeacherName(a.teacher)] || 0) * 5
                    });
                    remaining -= 2;
                }
            }
            while (remaining > 0) {
                cards.push({
                    classId, subject: a.subject, teacher: a.teacher,
                    coTeacher: a.coTeacher || null, mergeGroup: a.mergeGroup || null,
                    room: a.roomReq || null, length: 1,
                    difficulty: (a.mergeGroup ? 200 : 0) + (a.roomReq ? 100 : 0) + (teacherBusyScore[this.normalizeTeacherName(a.teacher)] || 0) * 5 + (this.isCoreSubject(a.subject) ? 20 : 0)
                });
                remaining--;
            }
        }

        // Sắp xếp theo Heuristic MRV (khó nhất xếp trước)
        cards.sort((a, b) => b.difficulty - a.difficulty);

        // Hàm chấm điểm vị trí đặt (d, p) cho 1 card
        const scoreCandidate = (card, d, p, len) => {
            // Không cắt ngang ranh giới Sáng / Chiều
            if (len === 2 && this.sessionMode === '2_sessions' && p < this.morningPeriods && p + 1 >= this.morningPeriods) {
                return null;
            }
            if (p + len > totalPeriods) return null;

            let sc = 100;
            const cGrid = this.timetable[card.classId][d];
            for (let k = 0; k < len; k++) {
                const pk = p + k;
                if (cGrid[pk]) return null; // Ô đã có tiết
                // Trùng GV hoặc GV bận đỏ
                const tList = [card.teacher, card.coTeacher].filter(t => t && t !== 'GVCN');
                for (const t of tList) {
                    if (this.findTeacherConflictAt(t, d, pk, card.classId, card.mergeGroup)) return null;
                    const st = this.getTeacherSlotStatus(t, d, pk);
                    if (st === 2) return null;
                    if (st === 1) sc -= 45;
                }
                if (card.room && this.findRoomConflictAt(card.room, d, pk, card.classId, card.mergeGroup)) {
                    return null;
                }
            }

            // Tránh 1 môn xuất hiện > 2 tiết/ngày (hoặc > 1 lần nếu tiết đơn)
            let sameSubInDay = 0;
            for (let x = 0; x < totalPeriods; x++) {
                if (cGrid[x] && cGrid[x].subject === card.subject) sameSubInDay++;
            }
            if (sameSubInDay + len > 2) sc -= 220;
            else if (sameSubInDay > 0 && len === 1) sc -= 95;

            // Đánh giá Môn vàng (Toán, Văn, Anh)
            if (this.isCoreSubject(card.subject)) {
                if (p <= 2) sc += Math.round(w.wGolden * 0.85);
                else if (p === this.morningPeriods - 1) sc -= Math.round(w.wGolden * 0.9);
            }

            // Đánh giá GDTC tránh tiết 5 sáng
            if (this.isPESubject(card.subject)) {
                if (p === this.morningPeriods - 1 || (len === 2 && p + 1 === this.morningPeriods - 1)) {
                    sc -= Math.round(w.wPE * 2.5);
                } else if (p <= 3) {
                    sc += Math.round(w.wPE * 0.5);
                }
            }

            // Ưu tiên lấp kín đầu buổi cho học sinh (tránh trống tiết giữa giờ)
            const sessStart = p < this.morningPeriods ? 0 : this.morningPeriods;
            const sessEnd = p < this.morningPeriods ? this.morningPeriods : totalPeriods;
            let hasBefore = false;
            for (let x = sessStart; x < p; x++) {
                if (cGrid[x]) hasBefore = true;
            }
            if (p === sessStart || (p > sessStart && cGrid[p - 1])) {
                sc += Math.round(w.wStudentGap * 0.65);
            } else if (!hasBefore && p > sessStart) {
                sc -= Math.round(w.wStudentGap * 0.45);
            }

            // Ưu tiên liền tiết cho Giáo viên (giảm tiết trống GV & gom buổi)
            let tHasInSession = false;
            let tAdjacent = false;
            for (let x = sessStart; x < sessEnd; x++) {
                if (this.findTeacherConflictAt(card.teacher, d, x, card.classId, card.mergeGroup)) {
                    tHasInSession = true;
                    if (x === p - 1 || x === p + len) tAdjacent = true;
                }
            }
            if (tAdjacent) sc += Math.round(w.wGap * 0.95);
            else if (tHasInSession) sc -= Math.round(w.wGap * 0.35); // Tạo tiết trống cho GV
            else sc -= Math.round(w.wSessions * 0.25); // Mở thêm buổi mới

            // Ưu tiên 2 buổi Sáng / Chiều
            if (this.sessionMode === '2_sessions' && w.wAfternoon > 0) {
                const pref = this.vsConstraints.subjectSessionPref[card.subject];
                const isAft = this.isAfternoonPeriod(p);
                if (pref === 'morning' && !isAft) sc += Math.round(w.wAfternoon * 0.6);
                if (pref === 'morning' && isAft) sc -= Math.round(w.wAfternoon * 0.8);
                if (pref === 'afternoon' && isAft) sc += Math.round(w.wAfternoon * 0.6);
                if (pref === 'afternoon' && !isAft) sc -= Math.round(w.wAfternoon * 0.6);
            }

            // Cân bằng số tiết giữa các ngày của lớp
            const dayCount = cGrid.filter(Boolean).length;
            sc -= dayCount * 6;

            // Nhiễu nhỏ tránh kẹt đối xứng
            sc += Math.random() * 4;
            return sc;
        };

        const placeCard = (card, d, p, len) => {
            const col = this.getSubjectColor(card.subject);
            for (let k = 0; k < len; k++) {
                this.timetable[card.classId][d][p + k] = {
                    subject: card.subject,
                    teacher: card.teacher,
                    coTeacher: card.coTeacher || null,
                    mergeGroup: card.mergeGroup || null,
                    room: card.room || null,
                    isFixed: false,
                    isLocked: false,
                    isDouble: len === 2,
                    color: col
                };
            }
        };

        // PHA 1: Đặt thẻ + 1-Step Swap Repair + Split-Double Fallback
        const unplaced = [];
        const tryPlaceDirect = (card, len) => {
            let best = null;
            for (let d = 0; d < this.DAYS.length; d++) {
                for (let p = 0; p < totalPeriods; p++) {
                    const sc = scoreCandidate(card, d, p, len);
                    if (sc !== null && (!best || sc > best.sc)) {
                        best = { d, p, sc };
                    }
                }
            }
            if (best) {
                placeCard(card, best.d, best.p, len);
                return true;
            }
            return false;
        };

        const trySwapRepairSingle = (card) => {
            // Tìm 1 ô đang chứa tiết B (cùng lớp, không fixed/locked) có thể dời sang ô trống khác để đặt card vào chỗ B
            const c = card.classId;
            for (let d = 0; d < this.DAYS.length; d++) {
                for (let p = 0; p < totalPeriods; p++) {
                    const occupant = this.timetable[c][d][p];
                    if (!occupant || occupant.isFixed || this.isSlotLocked(c, d, p)) continue;
                    // Tạm nhấc occupant ra
                    this.timetable[c][d][p] = null;
                    const canPlaceCardHere = scoreCandidate(card, d, p, 1) !== null;
                    if (canPlaceCardHere) {
                        placeCard(card, d, p, 1);
                        const occCard = {
                            classId: c, subject: occupant.subject, teacher: occupant.teacher,
                            coTeacher: occupant.coTeacher, mergeGroup: occupant.mergeGroup, room: occupant.room, length: 1
                        };
                        if (tryPlaceDirect(occCard, 1)) {
                            return true; // Sửa kẹt thành công!
                        }
                        // Hoàn tác nếu không tìm được chỗ cho occupant
                        this.timetable[c][d][p] = occupant;
                    } else {
                        this.timetable[c][d][p] = occupant;
                    }
                }
            }
            return false;
        };

        for (const card of cards) {
            if (tryPlaceDirect(card, card.length)) continue;
            // Nếu là tiết đôi không đặt nổi liền 2 tiết -> tách làm 2 tiết đơn
            if (card.length === 2) {
                for (let s = 0; s < 2; s++) {
                    const single = { ...card, length: 1 };
                    if (!tryPlaceDirect(single, 1) && !trySwapRepairSingle(single)) {
                        unplaced.push({ ...single, id: 'up_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) });
                    }
                }
            } else {
                if (!trySwapRepairSingle(card)) {
                    unplaced.push({ ...card, id: 'up_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) });
                }
            }
        }

        this.unplacedCards = unplaced;

        // PHA 2: Local Search Tối ưu hóa sâu (khi bật deepOptimize)
        let improvements = 0;
        if (deepOptimize && this.classes.length > 0) {
            const evalFastScore = () => {
                // Hàm chi phí nhanh cho Local Search (giảm tiết trống GV, tiết trống HS, GDTC tiết 5, Môn chính tiết 5, thứ tự môn)
                let pen = 0;
                for (const c of this.classes) {
                    for (let d = 0; d < this.DAYS.length; d++) {
                        const arr = this.timetable[c][d];
                        pen += this.countGapsInSession(arr.slice(0, this.morningPeriods)) * w.wStudentGap * 1.2;
                        if (this.sessionMode === '2_sessions') {
                            pen += this.countGapsInSession(arr.slice(this.morningPeriods, totalPeriods)) * w.wStudentGap * 1.2;
                        }
                        const subCount = {};
                        for (let p = 0; p < totalPeriods; p++) {
                            const cell = arr[p];
                            if (!cell) continue;
                            subCount[cell.subject] = (subCount[cell.subject] || 0) + 1;
                            if (this.isCoreSubject(cell.subject) && p === this.morningPeriods - 1) pen += w.wGolden * 0.6;
                            if (this.isPESubject(cell.subject) && p === this.morningPeriods - 1) pen += w.wPE * 1.8;
                            if (this.sessionMode === '2_sessions') {
                                const pref = this.vsConstraints.subjectSessionPref[cell.subject];
                                const isAft = this.isAfternoonPeriod(p);
                                if ((pref === 'morning' && isAft) || (pref === 'afternoon' && !isAft)) pen += w.wAfternoon * 0.5;
                            }
                        }
                        for (const cnt of Object.values(subCount)) {
                            if (cnt > 2) pen += 120;
                        }
                    }
                }
                // Tiết trống & buổi dạy GV
                const teachers = this.getAllTeachers();
                for (const t of teachers) {
                    let sessions = 0;
                    for (let d = 0; d < this.DAYS.length; d++) {
                        const mHas = [];
                        for (let p = 0; p < this.morningPeriods; p++) {
                            mHas.push(!!this.findTeacherConflictAt(t, d, p, null, null));
                        }
                        if (mHas.some(Boolean)) {
                            sessions++;
                            pen += this.countGapsInSession(mHas) * w.wGap * 0.9;
                        }
                        if (this.sessionMode === '2_sessions') {
                            const aHas = [];
                            for (let p = this.morningPeriods; p < totalPeriods; p++) {
                                aHas.push(!!this.findTeacherConflictAt(t, d, p, null, null));
                            }
                            if (aHas.some(Boolean)) {
                                sessions++;
                                pen += this.countGapsInSession(aHas) * w.wGap * 0.9;
                            }
                        }
                    }
                    if (sessions > this.vsConstraints.maxTeacherSessionsPerWeek) {
                        pen += (sessions - this.vsConstraints.maxTeacherSessionsPerWeek) * w.wSessions * 0.7;
                    }
                }
                return pen;
            };

            let curPen = evalFastScore();
            const iterations = 600;
            for (let it = 0; it < iterations; it++) {
                const c = this.classes[Math.floor(Math.random() * this.classes.length)];
                const d1 = Math.floor(Math.random() * this.DAYS.length);
                const p1 = Math.floor(Math.random() * totalPeriods);
                const d2 = Math.floor(Math.random() * this.DAYS.length);
                const p2 = Math.floor(Math.random() * totalPeriods);
                if (d1 === d2 && p1 === p2) continue;
                if (this.isSlotLocked(c, d1, p1) || this.isSlotLocked(c, d2, p2)) continue;

                const cell1 = this.timetable[c][d1][p1];
                const cell2 = this.timetable[c][d2][p2];
                if (!cell1 && !cell2) continue;

                // Kiểm tra nhanh tính hợp lệ cứng của phép hoán đổi
                const okSwap = (cell, d, p) => {
                    if (!cell) return true;
                    const tList = [cell.teacher, cell.coTeacher].filter(t => t && t !== 'GVCN');
                    for (const t of tList) {
                        if (this.findTeacherConflictAt(t, d, p, c, cell.mergeGroup)) return false;
                        if (this.getTeacherSlotStatus(t, d, p) === 2) return false;
                    }
                    if (cell.room && this.findRoomConflictAt(cell.room, d, p, c, cell.mergeGroup)) return false;
                    return true;
                };

                if (!okSwap(cell1, d2, p2) || !okSwap(cell2, d1, p1)) continue;

                // Thử hoán đổi
                this.timetable[c][d1][p1] = cell2;
                this.timetable[c][d2][p2] = cell1;
                const newPen = evalFastScore();
                if (newPen < curPen) {
                    curPen = newPen;
                    improvements++;
                } else {
                    // Hoàn tác
                    this.timetable[c][d1][p1] = cell1;
                    this.timetable[c][d2][p2] = cell2;
                }
            }
        }

        const elapsedMs = Math.round(performance.now() - t0);
        this.saveAllState();
        const quality = this.evaluateQuality();

        return {
            success: true,
            elapsedMs,
            improvements,
            unplacedCount: unplaced.length,
            quality
        };
    }

    // =========================================================================
    // SO SÁNH 2 PHIÊN BẢN TKB (DIFF ENGINE)
    // =========================================================================

    computeDiffWithSnapshot(snapshotId) {
        if (!snapshotId || !this.yearlySnapshots || !this.yearlySnapshots[snapshotId]) {
            return { active: false, changes: {}, totalChanged: 0 };
        }
        const snap = this.yearlySnapshots[snapshotId];
        const oldTT = snap.timetable || {};
        const changes = {};
        let totalChanged = 0;
        const totalPeriods = this.getTotalPeriodsPerDay();

        for (const c of this.classes) {
            for (let d = 0; d < this.DAYS.length; d++) {
                for (let p = 0; p < totalPeriods; p++) {
                    const cur = this.timetable?.[c]?.[d]?.[p];
                    const old = oldTT?.[c]?.[d]?.[p];
                    const curSig = cur ? `${cur.subject}|${cur.teacher}` : '';
                    const oldSig = old ? `${old.subject}|${old.teacher}` : '';
                    if (curSig !== oldSig) {
                        changes[`${c}_${d}_${p}`] = { old, cur };
                        totalChanged++;
                    }
                }
            }
        }
        return { active: true, snapshotName: snap.name, changes, totalChanged };
    }

    // =========================================================================
    // ĐỘNG CƠ TÌM GIÁO VIÊN DẠY THAY 1 CHẠM + THÔNG BÁO ZALO
    // =========================================================================

    findSubstitutes(day, period, classId, subject, absentTeacher) {
        const allTeachers = this.getAllTeachers();
        const gvcn = this.getHomeroomTeacher(classId);
        const candidates = [];

        // Xác định các môn mà từng GV đang giảng dạy
        const teacherSubjects = {};
        for (const a of (this.assignments || [])) {
            const tn = a.teacher;
            if (!tn) continue;
            if (!teacherSubjects[tn]) teacherSubjects[tn] = new Set();
            teacherSubjects[tn].add(a.subject);
        }

        const totalPeriods = this.getTotalPeriodsPerDay();
        for (const t of allTeachers) {
            if (this.teachersMatch(t, absentTeacher)) continue;
            // Phải trống đúng tiết (day, period) và không đăng ký bận đỏ
            if (this.findTeacherConflictAt(t, day, period, null, null)) continue;
            if (this.getTeacherSlotStatus(t, day, period) === 2) continue;

            const subs = Array.from(teacherSubjects[t] || []);
            const sameSubject = subs.some(s => String(s).toLowerCase() === String(subject || '').toLowerCase());
            const isHomeroom = gvcn && this.teachersMatch(t, gvcn);

            // Đếm số tiết GV này đã dạy trong ngày
            let periodsInDay = 0;
            let hasAdjacent = false;
            for (let p = 0; p < totalPeriods; p++) {
                if (this.findTeacherConflictAt(t, day, p, null, null)) {
                    periodsInDay++;
                    if (Math.abs(p - period) === 1) hasAdjacent = true;
                }
            }

            let rankScore = 0;
            const tags = [];
            if (sameSubject) { rankScore += 100; tags.push('Cùng bộ môn'); }
            if (isHomeroom) { rankScore += 40; tags.push('GVCN lớp'); }
            if (hasAdjacent) { rankScore += 25; tags.push('Đang có tiết liền kề'); }
            if (periodsInDay === 0) { rankScore += 10; tags.push('Đang nghỉ buổi này'); }
            else { rankScore += Math.max(0, 20 - periodsInDay * 5); }

            candidates.push({
                teacher: t,
                subjects: subs.join(', ') || 'Đa môn',
                sameSubject,
                isHomeroom,
                periodsInDay,
                hasAdjacent,
                rankScore,
                tags
            });
        }

        candidates.sort((a, b) => b.rankScore - a.rankScore);
        return candidates;
    }

    addSubstitution(record) {
        const item = {
            id: 'sub_' + Date.now(),
            date: record.date || new Date().toLocaleDateString('vi-VN'),
            day: Number(record.day),
            period: Number(record.period),
            classId: record.classId,
            subject: record.subject,
            absentTeacher: record.absentTeacher,
            substituteTeacher: record.substituteTeacher,
            reason: record.reason || 'Nghỉ phép / Công tác',
            createdAt: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        };
        this.substitutions.unshift(item);
        this.saveVSExtensions();
        return item;
    }

    deleteSubstitution(id) {
        this.substitutions = (this.substitutions || []).filter(s => s.id !== id);
        this.saveVSExtensions();
    }

    buildZaloSubstitutionText() {
        const school = this.schoolConfig?.schoolName || 'NHÀ TRƯỜNG';
        if (!this.substitutions || this.substitutions.length === 0) {
            return `📢 [${school.toUpperCase()}] Hiện chưa có lịch phân công dạy thay trong tuần.`;
        }
        const lines = [
            `📢 THÔNG BÁO PHÂN CÔNG DẠY THAY - ${school.toUpperCase()}`,
            `📅 Cập nhật: ${new Date().toLocaleDateString('vi-VN')}`,
            `-----------------------------------------`
        ];
        this.substitutions.forEach((s, idx) => {
            lines.push(`${idx + 1}. ${this.DAYS[s.day]} (${this.getPeriodFullLabel(s.period)}) | Lớp ${s.classId} | Môn ${s.subject}`);
            lines.push(`   • GV nghỉ: ${s.absentTeacher} (${s.reason})`);
            lines.push(`   • GV dạy thay: 👉 ${s.substituteTeacher}`);
        });
        lines.push(`-----------------------------------------`);
        lines.push(`Kính đề nghị quý Thầy/Cô nhận tiết phối hợp đảm bảo chương trình giảng dạy. Trân trọng!`);
        return lines.join('\n');
    }
}
