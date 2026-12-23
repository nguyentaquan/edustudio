/**
 * EduSketch AI Refiner (BYOK — Gemini API Key cá nhân)
 * Nguyên tắc tuyệt đối:
 * 1. KHÔNG hardcode API Key Admin; người dùng gắn Gemini API Key cá nhân (lưu cục bộ trên máy).
 * 2. Người dùng viết/vẽ gì -> AI CHỈ tinh chỉnh đúng y như vậy cho sắc nét, chuẩn Toán học;
 *    TUYỆT ĐỐI KHÔNG tự ý thêm chữ cái, đỉnh, lời giải hay chi tiết người dùng không viết!
 */
window.AIRefiner = (function () {
  const KEY_STORAGE = 'edusketch_gemini_api_key';
  const MODEL_STORAGE = 'edusketch_gemini_model';
  const DEFAULT_MODEL = 'gemini-2.5-flash';

  function getEdustoPersonalKey() {
    // Đọc khóa Gemini API cá nhân của chính tài khoản đang đăng nhập trên EDUSTO (tuyệt đối KHÔNG lấy key Admin!)
    try {
      const rawSess = localStorage.getItem('edustudio_user_session');
      if (!rawSess) return '';
      const sess = JSON.parse(rawSess);
      const email = (sess && sess.email ? String(sess.email) : '').trim().toLowerCase();
      if (!email || sess.isGuest) return '';
      const keysMap = JSON.parse(localStorage.getItem('edustudio_gemini_keys_by_email') || '{}');
      return (keysMap[email] || '').trim();
    } catch (_) {
      return '';
    }
  }

  function getApiKey() {
    const localKey = (localStorage.getItem(KEY_STORAGE) || '').trim();
    if (localKey) return localKey;
    return getEdustoPersonalKey();
  }

  function setApiKey(key) {
    localStorage.setItem(KEY_STORAGE, (key || '').trim());
  }

  function getModel() {
    return localStorage.getItem(MODEL_STORAGE) || DEFAULT_MODEL;
  }

  function setModel(m) {
    localStorage.setItem(MODEL_STORAGE, m || DEFAULT_MODEL);
  }

  async function callGeminiVision(base64Png, promptText) {
    const apiKey = getApiKey();
    if (!apiKey) {
      throw new Error('NO_API_KEY');
    }

    const modelsToTry = [getModel(), 'gemini-2.5-flash', 'gemini-3-flash-preview']
      .filter((v, i, arr) => v && arr.indexOf(v) === i);

    let lastErr = null;
    for (const model of modelsToTry) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        contents: [
          {
            role: 'user',
            parts: [
              { text: promptText },
              {
                inlineData: {
                  mimeType: 'image/png',
                  data: base64Png
                }
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.1
        }
      };

      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.candidates && data.candidates[0]?.content?.parts) {
        const text = data.candidates[0].content.parts.map(p => p.text || '').join('\n').trim();
        if (text) return { text, model };
      }

      const errMsg = data?.error?.message || `HTTP ${resp.status}`;
      lastErr = new Error(errMsg);
      // If API key is invalid or quota exceeded, don't retry other models needlessly
      if (resp.status === 400 && /API key/i.test(errMsg)) throw lastErr;
      if (resp.status === 401 || resp.status === 403) throw lastErr;
    }

    throw lastErr || new Error('Không nhận được phản hồi từ Gemini API.');
  }

  /**
   * Mode 1: Faithful Geometry + Handwritten Labels/Symbols -> Clean SVG Vector
   */
  async function refineToSVG(base64Png, width, height) {
    const prompt = [
      `Bạn là chuyên gia đồ họa vector Toán học chuẩn sách giáo khoa Việt Nam.`,
      `Nhiệm vụ DUY NHẤT: Nhìn thật kỹ bản vẽ tay trong ảnh (kích thước ${width} x ${height} px) và vẽ lại thành mã SVG thật sắc nét, chuẩn Toán học.`,
      ``,
      `QUY TẮC BẮT BUỘC (VI PHẠM LÀ HỎNG):`,
      `1. TRUNG THÀNH 100%: Người vẽ vẽ gì, viết gì -> chỉ tinh chỉnh ĐÚNG Y NHƯ VẬY tại đúng vị trí tương đối đó.`,
      `2. TUYỆT ĐỐI KHÔNG tự ý thêm chữ cái tên đỉnh (A, B, C...), không tự thêm ký hiệu góc vuông, không tự thêm số đo, không tự thêm hệ trục hay tiêu đề nếu trong ảnh người vẽ KHÔNG viết/vẽ chúng.`,
      `3. Nếu người vẽ CÓ viết chữ cái đỉnh (A, B, C, O, H, x, y...), số đo (60°, 5 cm...), ký hiệu góc vuông, mũi tên trục tọa độ Ox/Oy hoặc vectơ, vạch chia đơn vị, cung tròn đánh dấu góc, gạch bằng nhau, đường nét đứt -> hãy giữ ĐỦ 100% các chi tiết đó và trình bày cực chuẩn (font "Times New Roman", chữ cái tên điểm/biến chuẩn Toán học, đầu mũi tên nhọn gọn vẽ bằng <polygon>, góc vuông vẽ ô vuông nhỏ chính xác, nét đứt dùng stroke-dasharray="6,4").`,
      `4. Các đoạn thẳng phải thẳng tuyệt đối, các đỉnh giao nhau khít 100% không hở, đường tròn tròn đều, màu nét giữ giống màu mực người vẽ đã dùng.`,
      `5. Nền SVG trong suốt (KHÔNG vẽ hình chữ nhật màu trắng che nền).`,
      `6. CHỈ TRẢ VỀ DUY NHẤT đoạn mã bắt đầu bằng <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"> và kết thúc bằng </svg>. Không giải thích, không viết markdown ngoài thẻ SVG.`
    ].join('\n');

    const { text, model } = await callGeminiVision(base64Png, prompt);
    const match = text.match(/<svg[\s\S]*?<\/svg>/i);
    if (!match) {
      throw new Error('AI không trả về định dạng SVG hợp lệ. Hãy thử vẽ rõ nét hơn và bấm lại.');
    }
    // Basic security sanitization: strip any <script> or on* event handlers
    const cleanSvg = match[0]
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+\s*=\s*(['"])[\s\S]*?\1/gi, '');

    return { svg: cleanSvg, model };
  }

  /**
   * Mode 2: Faithful Handwritten Math Formulas & Vietnamese Text -> LaTeX / Structured lines
   */
  async function refineToMathText(base64Png) {
    const prompt = [
      `Bạn là chuyên gia nhận diện chữ viết tay Tiếng Việt và công thức Toán học (OCR Toán học chuẩn xuất bản).`,
      `Nhiệm vụ DUY NHẤT: Chuyển chính xác 100% những gì người dùng viết tay trong ảnh thành văn bản và công thức LaTeX chuẩn đẹp.`,
      ``,
      `QUY TẮC BẮT BUỘC:`,
      `1. TRUNG THÀNH TUYỆT ĐỐI: Viết tay sao thì chuyển y như vậy theo đúng thứ tự dòng từ trên xuống dưới.`,
      `2. TUYỆT ĐỐI KHÔNG tự giải bài toán, KHÔNG tự thêm lời giải thích, KHÔNG tự sửa đề hay viết thêm ý mà người dùng không viết.`,
      `3. Với công thức Toán học (phân số, căn thức, lũy thừa, hệ phương trình, hình học như \\triangle ABC, \\widehat{ABC}, \\perp, \\parallel, \\angle, \\equiv, \\le, \\ge...): dùng cú pháp LaTeX chuẩn tương thích KaTeX.`,
      `4. Trả về DUY NHẤT một đối tượng JSON hợp lệ theo mẫu (không bọc thêm chữ ngoài JSON):`,
      `{`,
      `  "items": [`,
      `    { "kind": "math", "content": "\\\\frac{x+1}{2} = \\\\sqrt{5}" },`,
      `    { "kind": "text", "content": "Cho tam giác $ABC$ vuông tại $A$ có $AB = 3\\\\text{ cm}$." }`,
      `  ]`,
      `}`,
      `Lưu ý: Nếu một dòng vừa có chữ Tiếng Việt vừa có ký hiệu Toán học, đặt kind là "text" và bọc phần công thức trong dấu $...$. Nếu dòng chỉ có công thức thuần túy (phương trình, hệ phương trình, biểu thức), đặt kind là "math" và không cần bọc dấu $.`
    ].join('\n');

    const { text, model } = await callGeminiVision(base64Png, prompt);
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('Không đọc được kết quả nhận diện từ AI. Thầy hãy viết to và rõ nét hơn rồi thử lại nhé.');
    }
    const parsed = JSON.parse(jsonMatch[0]);
    if (!parsed || !Array.isArray(parsed.items)) {
      throw new Error('Dữ liệu nhận diện không đúng cấu trúc.');
    }
    return { items: parsed.items, model };
  }

  async function testApiKey(overrideKey, overrideModel) {
    const apiKey = (overrideKey !== undefined ? overrideKey : getApiKey()).trim();
    if (!apiKey) {
      return { ok: false, message: 'Chưa nhập Gemini API Key.' };
    }
    const model = overrideModel || getModel();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
          generationConfig: { maxOutputTokens: 8, temperature: 0 }
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.candidates && data.candidates.length > 0) {
        return { ok: true, model, message: `Kết nối thành công với ${model}!` };
      }
      const errMsg = data?.error?.message || `HTTP ${resp.status}`;
      return { ok: false, model, message: `Lỗi kết nối (${resp.status}): ${errMsg}` };
    } catch (e) {
      return { ok: false, model, message: `Không thể kết nối mạng: ${e.message}` };
    }
  }

  return {
    getApiKey,
    setApiKey,
    getModel,
    setModel,
    testApiKey,
    refineToSVG,
    refineToMathText
  };
})();
