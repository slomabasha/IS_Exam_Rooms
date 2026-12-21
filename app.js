(() => {
  const DATA = window.EXAM_DATA;
  if (!DATA) {
    console.error('EXAM_DATA not loaded.');
    return;
  }

  // DOM references
  const searchForm = document.getElementById('searchForm');
  const studentInput = document.getElementById('studentInput');
  const clearBtn = document.getElementById('clearBtn');
  const suggestionsBox = document.getElementById('suggestions');
  const errorBanner = document.getElementById('errorBanner');
  const infoBanner = document.getElementById('infoBanner');
  const actionBar = document.getElementById('actionBar');
  const showSeatToggle = document.getElementById('showSeatToggle');
  const downloadPdfBtn = document.getElementById('downloadPdfBtn');
  const downloadPngBtn = document.getElementById('downloadPngBtn');
  const printBtn = document.getElementById('printBtn');
  const sheetDept = document.getElementById('sheetDept');
  const studentBar = document.getElementById('studentBar');
  const studentIdVal = document.getElementById('studentIdVal');
  const studentNameVal = document.getElementById('studentNameVal');
  const studentExamCount = document.getElementById('studentExamCount');
  const scheduleBody = document.getElementById('scheduleBody');
  const screenshotTip = document.getElementById('screenshotTip');
  const toastEl = document.getElementById('toast');

  // Pre-index students for fast name/code autocomplete
  const studentList = Object.entries(DATA.students).map(([code, info]) => ({
    code,
    name: info.name,
    dept: info.dept,
    normName: normalizeArabic(info.name),
    exams: info.exams
  }));

  let currentStudent = null;
  let currentRows = [];
  let activeSuggestionIdx = -1;
  let toastTimer = null;

  // Convert Arabic-Indic digits (٠-٩) & Persian digits (۰-۹) to ASCII 0-9
  function toEnglishDigits(str) {
    return String(str)
      .replace(/[\u0660-\u0669]/g, ch => String(ch.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, ch => String(ch.charCodeAt(0) - 0x06F0));
  }

  function normalizeArabic(str) {
    return toEnglishDigits(str)
      .trim()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  function clearNotices() {
    errorBanner.classList.add('hidden');
    errorBanner.textContent = '';
    infoBanner.classList.add('hidden');
    infoBanner.textContent = '';
  }

  function showError(msg) {
    errorBanner.textContent = msg;
    errorBanner.classList.remove('hidden');
  }

  function showInfo(msg) {
    infoBanner.textContent = msg;
    infoBanner.classList.remove('hidden');
  }

  // Render default base IS schedule (matching the Excel file)
  function renderDefaultSchedule() {
    currentStudent = null;
    currentRows = DATA.courses.filter(c => c.inCoreExcel).map(c => ({ course: c, exam: null }));
    sheetDept.textContent = 'Department: IS';
    studentBar.classList.add('hidden');
    actionBar.classList.add('hidden');
    screenshotTip.classList.add('hidden');

    scheduleBody.innerHTML = currentRows
      .map(({ course }) => `
        <tr>
          <td class="cell-date">${course.date}</td>
          <td class="cell-day">${course.day}</td>
          <td class="cell-time">${course.time}</td>
          <td class="cell-subject">${course.subject}</td>
          <td class="cell-room placeholder-room" dir="rtl">أدخل الكود لإظهار اللجنة</td>
        </tr>
      `)
      .join('');
  }

  // Render personalized schedule for a student
  function renderStudentSchedule(student) {
    clearNotices();
    currentStudent = student;

    // Collect all exams this student is registered in, in chronological order
    const registeredRows = DATA.courses
      .filter(c => Boolean(student.exams[c.key]))
      .map(c => ({ course: c, exam: student.exams[c.key] }));

    currentRows = registeredRows;

    sheetDept.textContent = `Department: ${student.dept}`;
    studentIdVal.textContent = student.code;
    studentNameVal.textContent = student.name;
    studentExamCount.textContent = String(registeredRows.length);

    studentBar.classList.remove('hidden');
    actionBar.classList.remove('hidden');
    screenshotTip.classList.remove('hidden');

    if (student.dept !== 'IS') {
      showInfo(`تم العثور على الطالب (${student.name}) — قسم ${student.dept}. تظهر أدناه المواد المشتركة الموجودة في كشوف قسم IS فقط.`);
    } else if (student.exams.IS314) {
      showInfo(`ملاحظة: تم إدراج مادة Information Security (IS314) تلقائياً في جدولك لأنها مسجلة لك في كشوف اللجان.`);
    }

    const showSeat = showSeatToggle.checked;

    scheduleBody.innerHTML = registeredRows
      .map(({ course, exam }) => {
        const seatHtml = showSeat && exam.seat
          ? `<span class="room-seat">رقم الكشف: ${exam.seat}</span>`
          : '';
        return `
          <tr>
            <td class="cell-date">${course.date}</td>
            <td class="cell-day">${course.day}</td>
            <td class="cell-time">${course.time}</td>
            <td class="cell-subject">
              <span>${course.subject}</span>
            </td>
            <td class="cell-room" dir="rtl">
              <span class="room-main">${exam.room}</span>
              ${seatHtml}
            </td>
          </tr>
        `;
      })
      .join('');

    // Update URL query without reloading (works on http/https and safely ignored if restricted)
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('id', student.code);
      window.history.replaceState(null, '', url.toString());
    } catch {
      // ignore on file:// if restricted
    }
  }

  function hideSuggestions() {
    suggestionsBox.classList.add('hidden');
    suggestionsBox.innerHTML = '';
    activeSuggestionIdx = -1;
  }

  function renderSuggestions(query) {
    const cleaned = toEnglishDigits(query).trim();
    if (!cleaned || cleaned.length < 2) {
      hideSuggestions();
      return;
    }

    const isNumeric = /^\d+$/.test(cleaned);
    let matches = [];

    if (isNumeric) {
      matches = studentList.filter(s => s.code.startsWith(cleaned)).slice(0, 8);
    } else {
      const normQ = normalizeArabic(cleaned);
      const terms = normQ.split(' ').filter(Boolean);
      matches = studentList
        .filter(s => terms.every(t => s.normName.includes(t)))
        .slice(0, 8);
    }

    if (matches.length === 0) {
      hideSuggestions();
      return;
    }

    // If exact 6-digit match and only 1 result, no need to keep dropdown blocking view
    if (isNumeric && cleaned.length === 6 && matches.length === 1 && matches[0].code === cleaned) {
      hideSuggestions();
      return;
    }

    activeSuggestionIdx = -1;
    suggestionsBox.innerHTML = matches
      .map((s, idx) => `
        <button type="button" class="suggestion-item" data-code="${s.code}" data-idx="${idx}" role="option">
          <span class="sug-name">${s.name}</span>
          <span class="sug-meta">
            <span class="sug-dept">${s.dept}</span>
            <span class="sug-code">${s.code}</span>
          </span>
        </button>
      `)
      .join('');
    suggestionsBox.classList.remove('hidden');
  }

  function selectStudentByCode(code) {
    const info = DATA.students[code];
    if (!info) return false;
    studentInput.value = code;
    clearBtn.classList.remove('hidden');
    hideSuggestions();
    renderStudentSchedule({ code, ...info });
    return true;
  }

  function handleSearch(rawQuery) {
    clearNotices();
    hideSuggestions();
    const cleaned = toEnglishDigits(rawQuery).trim();

    if (!cleaned) {
      renderDefaultSchedule();
      return;
    }

    // Direct 6-digit lookup
    if (/^\d{6}$/.test(cleaned)) {
      if (!selectStudentByCode(cleaned)) {
        renderDefaultSchedule();
        showError(`لم يتم العثور على الكود الجامعي "${cleaned}" في كشوف الامتحانات. تأكد من إدخال الكود المكون من 6 أرقام بشكل صحيح.`);
      }
      return;
    }

    // Numeric but not 6 digits
    if (/^\d+$/.test(cleaned)) {
      const matches = studentList.filter(s => s.code.startsWith(cleaned));
      if (matches.length === 1) {
        selectStudentByCode(matches[0].code);
      } else if (matches.length > 1) {
        renderSuggestions(cleaned);
        showInfo(`أكمل كتابة الكود الجامعي (6 أرقام) أو اختر من القائمة (${matches.length} نتيجة).`);
      } else {
        renderDefaultSchedule();
        showError(`لا يوجد كود جامعي يبدأ بـ "${cleaned}".`);
      }
      return;
    }

    // Name search fallback
    const normQ = normalizeArabic(cleaned);
    const terms = normQ.split(' ').filter(Boolean);
    const matches = studentList.filter(s => terms.every(t => s.normName.includes(t)));
    if (matches.length === 1) {
      selectStudentByCode(matches[0].code);
    } else if (matches.length > 1) {
      renderSuggestions(cleaned);
      showInfo(`تم العثور على ${matches.length} طلاب بهذا الاسم — اختر اسمك من القائمة.`);
    } else {
      renderDefaultSchedule();
      showError(`لم يتم العثور على طالب مطابق لـ "${cleaned}". جرّب البحث بالكود الجامعي (6 أرقام).`);
    }
  }

  // =========================================================
  // HIGH-RESOLUTION SPREADSHEET CANVAS RENDERER (PNG & PDF)
  // Zero external dependencies — works 100% offline!
  // =========================================================
  async function renderScheduleCanvas() {
    if (!currentStudent || currentRows.length === 0) return null;

    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch {}
    }

    const scale = 2.5; // Ultra-crisp high-DPI output
    const pad = 28;
    const cardW = 1040;
    const bannerH = 92;
    const studentBarH = 54;
    const theadH = 48;
    const showSeat = showSeatToggle.checked;
    const rowH = showSeat ? 66 : 54;
    const footerH = 46;
    const cardH = bannerH + studentBarH + theadH + currentRows.length * rowH + footerH;

    const totalW = cardW + pad * 2;
    const totalH = cardH + pad * 2;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(totalW * scale);
    canvas.height = Math.round(totalH * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    // Outer white canvas background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, totalW, totalH);

    const x0 = pad;
    const y0 = pad;
    const radius = 10;

    // Helper: rounded rect path
    function roundRectPath(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    ctx.save();
    roundRectPath(x0, y0, cardW, cardH, radius);
    ctx.clip();

    // 1. Emerald Banner (#0C7B59)
    ctx.fillStyle = '#0C7B59';
    ctx.fillRect(x0, y0, cardW, bannerH);

    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 28px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.fillText(DATA.meta.title, x0 + cardW / 2, y0 + 35);

    ctx.fillStyle = '#DDF3EA';
    ctx.font = '600 16px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.fillText(`Department: ${currentStudent.dept}`, x0 + cardW / 2, y0 + 66);

    // 2. Student Info Bar
    let curY = y0 + bannerH;
    ctx.fillStyle = '#F4FBF8';
    ctx.fillRect(x0, curY, cardW, studentBarH);

    // Left: ID badge
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#E1F2EA';
    roundRectPath(x0 + 20, curY + 14, 90, 26, 5);
    ctx.fill();
    ctx.fillStyle = '#096146';
    ctx.font = '800 11px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STUDENT ID', x0 + 65, curY + 27);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#096146';
    ctx.font = '800 17px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.fillText(currentStudent.code, x0 + 120, curY + 27);

    // Center: Arabic Student Name (with maxWidth to prevent overlap for very long names)
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#18221F';
    ctx.font = '800 19px "Cairo", "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.fillText(currentStudent.name, x0 + cardW / 2 + 20, curY + 27, 540);

    // Right: Exams count
    ctx.direction = 'ltr';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#52635D';
    ctx.font = '700 13px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.fillText(`EXAMS: ${currentRows.length}`, x0 + cardW - 22, curY + 27);

    // Border below student bar
    ctx.strokeStyle = '#C4DFD3';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x0, curY + studentBarH);
    ctx.lineTo(x0 + cardW, curY + studentBarH);
    ctx.stroke();

    // 3. Table Column Layout (total = 1040)
    const cols = [
      { key: 'date', label: 'DATE', w: 145, align: 'center' },
      { key: 'day', label: 'DAY', w: 85, align: 'center' },
      { key: 'time', label: 'TIME', w: 155, align: 'center' },
      { key: 'subject', label: 'SUBJECT', w: 325, align: 'left' },
      { key: 'room', label: 'EXAM ROOM', w: 330, align: 'center' }
    ];

    // Table Header (#222222)
    curY += studentBarH;
    ctx.fillStyle = '#222222';
    ctx.fillRect(x0, curY, cardW, theadH);

    let colX = x0;
    ctx.direction = 'ltr';
    ctx.font = '800 13.5px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    cols.forEach((col, i) => {
      ctx.fillStyle = '#FFFFFF';
      if (col.align === 'left') {
        ctx.textAlign = 'left';
        ctx.fillText(col.label, colX + 20, curY + theadH / 2);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(col.label, colX + col.w / 2, curY + theadH / 2);
      }
      if (i < cols.length - 1) {
        ctx.strokeStyle = '#3B3B3B';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(colX + col.w, curY);
        ctx.lineTo(colX + col.w, curY + theadH);
        ctx.stroke();
      }
      colX += col.w;
    });

    // 4. Table Rows (alternating #E6F4EE and #FFFFFF)
    curY += theadH;
    currentRows.forEach(({ course, exam }, idx) => {
      const bg = idx % 2 === 0 ? '#E6F4EE' : '#FFFFFF';
      ctx.fillStyle = bg;
      ctx.fillRect(x0, curY, cardW, rowH);

      let cx = x0;
      const midY = curY + rowH / 2;

      // DATE
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#1A2421';
      ctx.font = '700 15px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
      ctx.fillText(course.date, cx + cols[0].w / 2, midY);
      cx += cols[0].w;

      // DAY
      ctx.fillStyle = '#096146';
      ctx.font = '700 15px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
      ctx.fillText(course.day, cx + cols[1].w / 2, midY);
      cx += cols[1].w;

      // TIME
      ctx.fillStyle = '#1A2421';
      ctx.font = '600 15px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
      ctx.fillText(course.time, cx + cols[2].w / 2, midY);
      cx += cols[2].w;

      // SUBJECT
      ctx.textAlign = 'left';
      ctx.fillStyle = '#121A17';
      ctx.font = '700 15.5px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
      ctx.fillText(course.subject, cx + 20, midY);
      cx += cols[3].w;

      // EXAM ROOM (Arabic RTL)
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#08563E';
      ctx.font = '800 16.5px "Cairo", "Segoe UI", Tahoma, Arial, sans-serif';
      if (showSeat && exam.seat) {
        ctx.fillText(exam.room, cx + cols[4].w / 2, midY - 10);
        ctx.fillStyle = '#52635D';
        ctx.font = '700 12.5px "Cairo", "Segoe UI", Tahoma, Arial, sans-serif';
        ctx.fillText(`رقم الكشف: ${exam.seat}`, cx + cols[4].w / 2, midY + 14);
      } else {
        ctx.fillText(exam.room, cx + cols[4].w / 2, midY);
      }

      // Grid lines
      ctx.strokeStyle = '#C4DFD3';
      ctx.lineWidth = 1;
      // Horizontal bottom border
      ctx.beginPath();
      ctx.moveTo(x0, curY + rowH);
      ctx.lineTo(x0 + cardW, curY + rowH);
      ctx.stroke();

      // Vertical column separators
      let vx = x0;
      for (let i = 0; i < cols.length - 1; i++) {
        vx += cols[i].w;
        ctx.beginPath();
        ctx.moveTo(vx, curY);
        ctx.lineTo(vx, curY + rowH);
        ctx.stroke();
      }

      curY += rowH;
    });

    // 5. Footer
    ctx.fillStyle = '#F8FCFA';
    ctx.fillRect(x0, curY, cardW, footerH);
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#096146';
    ctx.font = '700 15px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.fillText(DATA.meta.footer, x0 + cardW / 2, curY + footerH / 2);

    ctx.restore();

    // Outer card border
    ctx.strokeStyle = '#B9D4C8';
    ctx.lineWidth = 1.5;
    roundRectPath(x0, y0, cardW, cardH, radius);
    ctx.stroke();

    return canvas;
  }

  // Pure Vanilla JS PDF 1.4 Generator (embeds crisp JPEG of the schedule on A4 Landscape)
  function buildPdfFromJpeg(jpegBytes, imgWidthPx, imgHeightPx) {
    // A4 Landscape in PDF points (1 pt = 1/72 in): 841.89 x 595.28
    const pageW = 841.89;
    const pageH = 595.28;
    const margin = 28;
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    const ratio = Math.min(maxW / imgWidthPx, maxH / imgHeightPx);
    const drawW = imgWidthPx * ratio;
    const drawH = imgHeightPx * ratio;
    const drawX = (pageW - drawW) / 2;
    const drawY = (pageH - drawH) / 2;

    const enc = new TextEncoder();
    const parts = [];
    const offsets = [0]; // object 0 unused
    let length = 0;

    function pushStr(str) {
      const b = enc.encode(str);
      parts.push(b);
      length += b.length;
    }

    function pushBytes(u8) {
      parts.push(u8);
      length += u8.length;
    }

    function startObj(id) {
      offsets[id] = length;
      pushStr(`${id} 0 obj\n`);
    }

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

    // 1: Catalog
    startObj(1);
    pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // 2: Pages
    startObj(2);
    pushStr('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

    // 3: Page
    startObj(3);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] ` +
      `/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
    );

    // 4: Image XObject (DCTDecode = JPEG)
    startObj(4);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${imgWidthPx} /Height ${imgHeightPx} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    pushBytes(jpegBytes);
    pushStr('\nendstream\nendobj\n');

    // 5: Page Content Stream
    const contentStream = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm\n/Im0 Do\nQ\n`;
    const contentBytes = enc.encode(contentStream);
    startObj(5);
    pushStr(`<< /Length ${contentBytes.length} >>\nstream\n`);
    pushBytes(contentBytes);
    pushStr('endstream\nendobj\n');

    // XRef table
    const xrefPos = length;
    pushStr(`xref\n0 6\n0000000000 65535 f \n`);
    for (let i = 1; i <= 5; i++) {
      pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

    const pdf = new Uint8Array(length);
    let pos = 0;
    for (const p of parts) {
      pdf.set(p, pos);
      pos += p.length;
    }
    return pdf;
  }

  function dataUrlToUint8Array(dataUrl) {
    const base64 = dataUrl.split(',')[1];
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function handleDownloadPng() {
    const canvas = await renderScheduleCanvas();
    if (!canvas) return;
    canvas.toBlob(blob => {
      if (!blob) return;
      triggerDownload(blob, `Exam_Schedule_${currentStudent.code}.png`);
      showToast('تم تحميل صورة الجدول بنجاح (PNG)');
    }, 'image/png');
  }

  async function handleDownloadPdf() {
    const canvas = await renderScheduleCanvas();
    if (!canvas) return;
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.96);
    const jpegBytes = dataUrlToUint8Array(jpegUrl);
    const pdfBytes = buildPdfFromJpeg(jpegBytes, canvas.width, canvas.height);
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    triggerDownload(blob, `Exam_Schedule_${currentStudent.code}.pdf`);
    showToast('تم تحميل ملف الجدول بنجاح (PDF)');
  }

  // Expose helper for verification/testing if needed
  window.__examApp = {
    renderScheduleCanvas,
    buildPdfFromJpeg,
    selectStudentByCode
  };

  // =========================================================
  // EVENT LISTENERS
  // =========================================================
  searchForm.addEventListener('submit', e => {
    e.preventDefault();
    handleSearch(studentInput.value);
  });

  studentInput.addEventListener('input', () => {
    const val = studentInput.value;
    clearBtn.classList.toggle('hidden', val.length === 0);
    clearNotices();

    const cleaned = toEnglishDigits(val).trim();
    if (/^\d{6}$/.test(cleaned)) {
      if (DATA.students[cleaned]) {
        selectStudentByCode(cleaned);
      } else {
        hideSuggestions();
        renderDefaultSchedule();
        showError(`لم يتم العثور على الكود الجامعي "${cleaned}" في كشوف الامتحانات. تأكد من كتابة الـ 6 أرقام بشكل صحيح.`);
      }
      return;
    }

    if (!cleaned) {
      hideSuggestions();
      renderDefaultSchedule();
      return;
    }

    renderSuggestions(cleaned);
  });

  studentInput.addEventListener('keydown', e => {
    const items = suggestionsBox.querySelectorAll('.suggestion-item');
    if (suggestionsBox.classList.contains('hidden') || items.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeSuggestionIdx = (activeSuggestionIdx + 1) % items.length;
      items.forEach((el, i) => el.classList.toggle('active', i === activeSuggestionIdx));
      items[activeSuggestionIdx].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeSuggestionIdx = (activeSuggestionIdx - 1 + items.length) % items.length;
      items.forEach((el, i) => el.classList.toggle('active', i === activeSuggestionIdx));
      items[activeSuggestionIdx].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && activeSuggestionIdx >= 0) {
      e.preventDefault();
      const code = items[activeSuggestionIdx].dataset.code;
      selectStudentByCode(code);
    } else if (e.key === 'Escape') {
      hideSuggestions();
    }
  });

  suggestionsBox.addEventListener('click', e => {
    const btn = e.target.closest('.suggestion-item');
    if (!btn) return;
    selectStudentByCode(btn.dataset.code);
  });

  document.addEventListener('click', e => {
    if (!e.target.closest('.input-wrap')) hideSuggestions();
  });

  clearBtn.addEventListener('click', () => {
    studentInput.value = '';
    clearBtn.classList.add('hidden');
    clearNotices();
    hideSuggestions();
    renderDefaultSchedule();
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('id');
      window.history.replaceState(null, '', url.toString());
    } catch {}
    studentInput.focus();
  });

  document.querySelectorAll('.chip-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.id;
      selectStudentByCode(code);
    });
  });

  showSeatToggle.addEventListener('change', () => {
    if (currentStudent) renderStudentSchedule(currentStudent);
  });

  downloadPngBtn.addEventListener('click', handleDownloadPng);
  downloadPdfBtn.addEventListener('click', handleDownloadPdf);
  printBtn.addEventListener('click', () => window.print());

  // Initialize from URL ?id=... if present, otherwise show base Excel schedule
  const params = new URLSearchParams(window.location.search);
  const initialId = toEnglishDigits(params.get('id') || '').trim();
  if (initialId && DATA.students[initialId]) {
    selectStudentByCode(initialId);
  } else {
    renderDefaultSchedule();
  }
})();
