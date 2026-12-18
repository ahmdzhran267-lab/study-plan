/* مخطط المذاكرة الذكي - script.js (النسخة النهائية) */
(() => {
  'use strict';

  const STORAGE_KEY = 'study-planner-v1';
  const DIFFICULTY_LABELS = { '1': 'سهل', '1.5': 'متوسط', '2': 'صعب' };
  const DEFAULTS = { days: 7, hours: 4, restEvery: 3, reminder: { time: '18:00', before: 10 } };
  const REMINDER_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  const REMINDER_BEFORE = [0, 10, 30, 60];
  const THEME_KEY = 'study-planner-theme';
  const SOUND_KEY = 'study-planner-sound';
  const VIEWS = ['subjects', 'time', 'schedule'];
  const reduceMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  // ---------- عناصر الصفحة ----------
  const $ = (id) => document.getElementById(id);
  const form = $('subject-form');
  const nameInput = $('subject-name');
  const lessonsInput = $('lessons-count');
  const difficultySelect = $('difficulty');
  const errorBox = $('form-error');
  const subjectsList = $('subjects-list');
  const daysInput = $('days-left');
  const hoursInput = $('hours-per-day');
  const restSelect = $('rest-every');
  const themeToggle = $('theme-toggle');
  const soundToggle = $('sound-toggle');
  const timeError = $('time-error');
  const scheduleError = $('schedule-error');
  const badge = $('badge');
  const daysLeftEl = $('days-left-count');
  const celebrateEl = $('celebrate');
  const toastEl = $('toast');
  const confettiCanvas = $('confetti');
  const rescheduleBtn = $('reschedule-btn');
  const subjectProgress = $('subject-progress');
  const importInput = $('import-input');
  const reminderTime = $('reminder-time');
  const reminderBefore = $('reminder-before');
  const icsBtn = $('ics-btn');
  const generateBtn = $('generate-btn');
  const resetBtn = $('reset-btn');
  const printBtn = $('print-btn');
  const summary = $('summary');
  const progressText = $('progress-text');
  const progressFill = $('progress-fill');
  const progressBar = $('progress-bar');
  const output = $('schedule-output');

  // عناصر اختيار الصف والمواد
  const stageSelect = $('stage-select');
  const gradeSelect = $('grade-select');
  const trackGroup = $('track-group');
  const trackSelect = $('track-select');
  const pickGroup = $('pick-group');
  const pickLabel = $('pick-label');
  const pickSelect = $('pick-select');
  const pickerSubjects = $('picker-subjects');
  const addPickedBtn = $('add-picked-btn');
  const CURRICULUM = window.CURRICULUM || [];

  // ---------- الحالة ----------
  // subjects: [{id, name, lessons, difficulty}]
  // schedule: null أو مصفوفة أيام، كل يوم مصفوفة دروس {key, subject, n, minutes}
  // done: مفاتيح الدروس المخلصة (بتفضل محفوظة حتى لو ولّدت الجدول تاني)
  let state = {
    subjects: [],
    days: DEFAULTS.days,
    hours: DEFAULTS.hours,
    restEvery: DEFAULTS.restEvery,
    startDate: null,
    notes: {},
    reminder: { ...DEFAULTS.reminder },
    schedule: null,
    done: [],
  };
  let currentView = 'subjects';
  let editingId = null;
  let lastFocus = null;

  // ---------- تحققات (validators) ----------
  const isValidDays = (n) => Number.isInteger(n) && n >= 1 && n <= 365;
  const isValidHours = (n) => Number.isFinite(n) && n >= 0.5 && n <= 18;
  const isValidRestEvery = (n) => Number.isInteger(n) && n >= 0 && n <= 6;

  const isValidSubject = (s) =>
    s &&
    typeof s.id === 'string' &&
    typeof s.name === 'string' &&
    s.name.length > 0 &&
    Number.isInteger(s.lessons) &&
    s.lessons >= 1 &&
    s.lessons <= 200 &&
    typeof s.difficulty === 'number' &&
    Boolean(DIFFICULTY_LABELS[String(s.difficulty)]);

  const isValidTask = (t) =>
    t &&
    typeof t.key === 'string' &&
    typeof t.subject === 'string' &&
    Number.isFinite(t.n) &&
    Number.isFinite(t.minutes);

  const isValidSchedule = (sch) =>
    Array.isArray(sch) &&
    sch.length > 0 &&
    sch.every((day) => Array.isArray(day) && day.every(isValidTask)) &&
    sch.some((day) => day.length > 0);

  // ---------- حفظ وتحميل ----------
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      /* المتصفح مانع التخزين: الأداة تفضل شغالة من غير حفظ */
    }
  }

  // بتنضّف أي بيانات جاية من التخزين أو من ملف مستورد
  function sanitize(data) {
    if (!data || typeof data !== 'object') return null;
    return {
      subjects: Array.isArray(data.subjects) ? data.subjects.filter(isValidSubject) : [],
      days: isValidDays(data.days) ? data.days : DEFAULTS.days,
      hours: isValidHours(data.hours) ? data.hours : DEFAULTS.hours,
      restEvery: isValidRestEvery(data.restEvery) ? data.restEvery : DEFAULTS.restEvery,
      startDate:
        typeof data.startDate === 'string' && /^\d{4}-\d{1,2}-\d{1,2}$/.test(data.startDate)
          ? data.startDate
          : null,
      notes:
        data.notes && typeof data.notes === 'object'
          ? Object.fromEntries(
              Object.entries(data.notes)
                .filter(([k, v]) => /^\d+$/.test(k) && typeof v === 'string')
                .map(([k, v]) => [k, v.slice(0, 80)])
            )
          : {},
      reminder: {
        time:
          data.reminder && REMINDER_TIME.test(data.reminder.time) ? data.reminder.time : DEFAULTS.reminder.time,
        before:
          data.reminder && REMINDER_BEFORE.includes(data.reminder.before)
            ? data.reminder.before
            : DEFAULTS.reminder.before,
      },
      schedule: isValidSchedule(data.schedule) ? data.schedule : null,
      done: Array.isArray(data.done) ? data.done.filter((k) => typeof k === 'string') : [],
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const next = raw ? sanitize(JSON.parse(raw)) : null;
      if (next) state = next;
    } catch (e) {
      /* بيانات تالفة: نبدأ من الأول */
    }
  }

  // ---------- أدوات مساعدة ----------
  function showError(msg, type = 'error') {
    const box = { subjects: errorBox, time: timeError, schedule: scheduleError }[currentView] || errorBox;
    box.textContent = msg;
    box.classList.toggle('is-error', type === 'error');
    box.classList.toggle('is-warning', type === 'warning');
    box.hidden = false;
  }

  function clearError() {
    [errorBox, timeError, scheduleError].forEach((box) => {
      box.textContent = '';
      box.classList.remove('is-error', 'is-warning');
      box.hidden = true;
    });
  }

  // رقم يوم النهارده جوه الخطة (0 = أول يوم، سالب = لسه ما بدأتش)
  function todayIndex() {
    if (!state.startDate) return 0;
    const [y, m, d] = state.startDate.split('-').map(Number);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((today - new Date(y, m - 1, d)) / 86400000);
  }

  const dateFormat = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
  function dayDateText(i) {
    const [y, m, d] = state.startDate.split('-').map(Number);
    return dateFormat.format(new Date(y, m - 1, d + i));
  }

  // لما المواد تتغير الجدول القديم بيتمسح، فننبّه الطالب (علاماته ✓ محفوظة)
  function invalidateSchedule() {
    if (!state.schedule) return;
    state.schedule = null;
    state.notes = {};
    showToast('الجدول اتمسح عشان موادك اتغيّرت. ولّد جدول جديد من صفحة "وقتي" (علاماتك ✓ محفوظة).');
  }

  const todayStr = () => {
    const n = new Date();
    return `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`;
  };

  function formatMinutes(min) {
    if (min < 60) return `${min} د`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `${h} س و${m} د` : `${h} س`;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // textContent عشان نمنع حقن HTML
    return node;
  }

  // معرّف فريد (حتى لو أضفنا كذا مادة في نفس اللحظة)
  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // ---------- توليد الجدول ----------
  // يوم راحة ثابت بعد كل N أيام مذاكرة (N = 0 معناها بدون أيام راحة ثابتة)
  const isRestDay = (dayIndex, restEvery) =>
    restEvery > 0 && (dayIndex + 1) % (restEvery + 1) === 0;

  const byOrder = (a, b) =>
    a.position - b.position ||
    b.weight - a.weight || // الأصعب الأول في نفس المرحلة
    a.order - b.order;

  // بتوزّع الدروس على أيام محددة (studyDays) جوه result
  function distribute(lessons, studyDays, result) {
    if (lessons.length <= studyDays.length) {
      // دروس قليلة: كل درس في يوم لوحده وموزعين بالتساوي (الأيام الفاضية = راحة)
      lessons.forEach((l, i) => {
        const slot = Math.floor((i * studyDays.length) / lessons.length);
        result[studyDays[slot]].push(l);
      });
      return;
    }
    // دروس كتير: توزيع بالوزن، وكل يوم مذاكرة ياخد درس على الأقل
    let remainingWeight = lessons.reduce((sum, l) => sum + l.weight, 0);
    let index = 0;
    studyDays.forEach((day, k) => {
      const daysLeft = studyDays.length - k;
      const isLastDay = daysLeft === 1;
      const target = remainingWeight / daysLeft;
      let acc = 0;
      while (index < lessons.length) {
        const l = lessons[index];
        const lessonsLeft = lessons.length - index;
        if (!isLastDay && acc > 0 && (acc + l.weight / 2 > target || lessonsLeft < daysLeft)) break;
        result[day].push(l);
        acc += l.weight;
        index++;
      }
      remainingWeight -= acc;
    });
  }

  // دقايق كل يوم بنسبة وزن دروسه (وبحد أقصى معقول للدرس الواحد)
  function assignMinutes(result, hours) {
    const totalMinutes = Math.round(hours * 60);
    result.forEach((dayLessons) => {
      const acc = dayLessons.reduce((sum, l) => sum + l.weight, 0);
      const mins = dayLessons.map((l) =>
        Math.max(5, Math.min(Math.round((totalMinutes * l.weight) / acc), Math.round(90 * l.weight), totalMinutes))
      );
      // لو المجموع عدّى وقت الطالب (بسبب الحد الأدنى) نصغّر الكل بنفس النسبة
      const sum = mins.reduce((a, b) => a + b, 0);
      const k = sum > totalMinutes ? totalMinutes / sum : 1;
      dayLessons.forEach((l, i) => {
        l.minutes = Math.max(1, Math.round(mins[i] * k));
      });
    });
  }

  function buildSchedule(subjects, days, hours, restEvery) {
    const lessons = [];
    subjects.forEach((s, order) => {
      for (let i = 1; i <= s.lessons; i++) {
        lessons.push({
          key: `${s.id}-${i}`,
          subject: s.name,
          n: i,
          weight: s.difficulty,
          position: i / s.lessons,
          order,
        });
      }
    });
    lessons.sort(byOrder);

    const studyDays = [];
    for (let d = 0; d < days; d++) {
      if (!isRestDay(d, restEvery)) studyDays.push(d);
    }
    const result = Array.from({ length: days }, () => []);
    distribute(lessons, studyDays, result);
    assignMinutes(result, hours);
    return result;
  }

  // إعادة توزيع الدروس اللي لسه ما اتعملتش على باقي الأيام (من النهارده)
  function redistributeRemaining() {
    clearError();
    if (!state.schedule) return;
    const total = state.schedule.length;
    const from = Math.max(0, todayIndex());
    if (from >= total) {
      return showError('أيام الخطة خلصت. زوّد عدد الأيام من صفحة "وقتي" وولّد جدول جديد.');
    }
    const pending = state.schedule.flat().filter((t) => !state.done.includes(t.key)).sort(byOrder);
    if (pending.length === 0) return showToast('كل دروسك خلصت 🎉');

    // اللي اتعمل بيفضل في يومه، واللي لسه بيتوزع من جديد
    const result = state.schedule.map((day) => day.filter((t) => state.done.includes(t.key)));
    let days = [];
    for (let d = from; d < total; d++) {
      if (!isRestDay(d, state.restEvery)) days.push(d);
    }
    if (days.length === 0) days = [total - 1];

    distribute(pending, days, result);
    assignMinutes(result, state.hours);
    state.schedule = result;
    state.notes = {};
    save();
    renderSchedule();
    showToast(`اتوزّع المتبقي (${pending.length} درس) على ${days.length} يوم`);
  }

  // ---------- الرسم على الصفحة ----------
  function renderSubjects() {
    subjectsList.textContent = '';

    if (state.subjects.length === 0) {
      subjectsList.appendChild(
        el('li', 'empty-msg', 'لسه مفيش مواد، ضيف أول مادة من الفورم فوق.')
      );
      return;
    }

    state.subjects.forEach((s) => {
      const li = el('li', 'subject-item');
      const act = (label, name, cls) => {
        const btn = el('button', `btn btn-small ${cls}`, label);
        btn.type = 'button';
        btn.dataset.id = s.id;
        btn.dataset.act = name;
        btn.setAttribute('aria-label', `${label} ${s.name}`);
        return btn;
      };

      if (s.id === editingId) {
        li.classList.add('editing');
        const lessons = document.createElement('input');
        lessons.type = 'number';
        lessons.className = 'edit-lessons';
        lessons.min = '1';
        lessons.max = '200';
        lessons.inputMode = 'numeric';
        lessons.value = String(s.lessons);
        lessons.setAttribute('aria-label', `عدد دروس ${s.name}`);

        const diff = document.createElement('select');
        diff.className = 'edit-difficulty';
        diff.setAttribute('aria-label', `صعوبة ${s.name}`);
        Object.keys(DIFFICULTY_LABELS).forEach((v) => {
          const o = document.createElement('option');
          o.value = v;
          o.textContent = DIFFICULTY_LABELS[v];
          diff.appendChild(o);
        });
        diff.value = String(s.difficulty);

        const fields = el('span', 'edit-fields');
        fields.append(lessons, diff);
        li.append(el('span', 'subject-info', s.name), fields, act('حفظ', 'save', 'btn-success'), act('إلغاء', 'cancel', 'btn-secondary'));
      } else {
        li.append(
          el('span', 'subject-info', `${s.name} — ${s.lessons} درس — ${DIFFICULTY_LABELS[String(s.difficulty)]}`),
          act('تعديل', 'edit', 'btn-secondary'),
          act('حذف', 'delete', 'btn-danger')
        );
      }
      subjectsList.appendChild(li);
    });
  }

  function renderSchedule() {
    output.textContent = '';

    if (!state.schedule) {
      output.appendChild(
        el(
          'p',
          'empty-msg',
          'أضف موادك من صفحة "موادي"، وبعدين اضغط "ولّد جدولي 🚀" من صفحة "وقتي" عشان يظهر جدولك هنا.'
        )
      );
      summary.hidden = true;
      printBtn.disabled = rescheduleBtn.disabled = icsBtn.disabled = true;
      updateProgress();
      return;
    }

    const tIdx = state.startDate ? todayIndex() : -1;
    state.schedule.forEach((day, i) => {
      const card = el('article', 'day-card');
      const title = el('h3', 'day-title', `اليوم ${i + 1}`);
      if (state.startDate) title.appendChild(el('span', 'day-date', dayDateText(i)));
      if (i === tIdx) {
        card.classList.add('is-today');
        title.appendChild(el('span', 'day-tag', 'النهارده'));
      }
      card.appendChild(title);
      const note = state.notes && state.notes[i];
      if (note) card.appendChild(el('p', 'day-note', note));

      if (day.length === 0) {
        if (!note) card.appendChild(el('p', 'rest-day', 'يوم راحة 🎉'));
        output.appendChild(card);
        return;
      }

      const ul = el('ul', 'task-list');
      day.forEach((task, idx) => {
        const li = el('li', 'task');
        const checkId = `task-${i}-${idx}`;

        const label = el('label', 'task-label');
        label.htmlFor = checkId;

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.id = checkId;
        checkbox.dataset.key = task.key;
        checkbox.checked = state.done.includes(task.key);
        if (checkbox.checked) li.classList.add('done');

        const text = el('span', 'task-text', `${task.subject} — درس ${task.n}`);
        label.append(checkbox, text);

        const time = el('span', 'task-time', `~${formatMinutes(task.minutes)}`);
        li.append(label, time);
        ul.appendChild(li);
      });

      card.appendChild(ul);
      if (i < state.schedule.length - 1) {
        const postpone = el('button', 'btn btn-small btn-secondary postpone-btn', '⏭ رحّل اللي ما اتعملش لليوم اللي بعده');
        postpone.type = 'button';
        postpone.dataset.day = String(i);
        card.appendChild(postpone);
      }
      output.appendChild(card);
    });

    renderSummary();
    printBtn.disabled = rescheduleBtn.disabled = icsBtn.disabled = false;
    updateProgress();
    markCompleteDays();
  }

  function renderSummary() {
    const total = state.schedule.flat().length;
    const days = state.schedule.length;
    $('sum-total').textContent = total;
    $('sum-days').textContent = days;
    $('sum-avg').textContent = (total / days).toFixed(1);
    summary.hidden = false;
  }

  const TIERS = [
    [0, '🚀', 'ابدأ دلوقتي'],
    [1, '🌱', 'بداية قوية'],
    [25, '🔥', 'ماشي صح'],
    [50, '💪', 'نص الطريق'],
    [75, '⭐', 'قربت تخلص'],
    [100, '🏆', 'بطل! خلصت الخطة'],
  ];
  let shownPercent = 0;
  let shownTier = -1;

  function animateNumber(from, to) {
    if (reduceMotion || from === to || !window.requestAnimationFrame) {
      progressText.textContent = `${to}%`;
      return;
    }
    const start = performance.now();
    (function step(now) {
      const t = Math.min(1, (now - start) / 500);
      progressText.textContent = `${Math.round(from + (to - from) * t)}%`;
      if (t < 1) requestAnimationFrame(step);
    })(start);
  }

  // الأيام المتبقية من أول يوم بدأت فيه الخطة
  function daysRemaining() {
    if (!state.schedule || !state.startDate) return null;
    return Math.max(0, state.schedule.length - Math.max(0, todayIndex()));
  }

  // تقدم كل مادة لوحدها
  function renderSubjectProgress() {
    const list = $('subject-progress-list');
    list.textContent = '';
    if (!state.schedule) {
      subjectProgress.hidden = true;
      return;
    }
    const map = new Map();
    state.schedule.flat().forEach((t) => {
      const e = map.get(t.subject) || { done: 0, total: 0 };
      e.total++;
      if (state.done.includes(t.key)) e.done++;
      map.set(t.subject, e);
    });
    map.forEach((e, name) => {
      const row = el('div', 'sp-row');
      const head = el('div', 'sp-head');
      head.append(el('span', 'sp-name', name), el('span', 'sp-count', `${e.done}/${e.total}`));
      const bar = el('div', 'sp-bar');
      const fill = el('div', 'sp-fill');
      fill.style.width = `${Math.round((e.done / e.total) * 100)}%`;
      bar.appendChild(fill);
      row.append(head, bar);
      list.appendChild(row);
    });
    subjectProgress.hidden = false;
  }

  function updateProgress() {
    let percent = 0;
    if (state.schedule) {
      const tasks = state.schedule.flat();
      const doneCount = tasks.filter((t) => state.done.includes(t.key)).length;
      percent = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;
    }
    animateNumber(shownPercent, percent);
    shownPercent = percent;
    progressFill.style.width = `${percent}%`;
    progressBar.setAttribute('aria-valuenow', String(percent));

    // الشارة التشجيعية حسب النسبة
    let tier = 0;
    TIERS.forEach((t, i) => {
      if (percent >= t[0]) tier = i;
    });
    badge.dataset.tier = String(tier);
    badge.textContent = `${TIERS[tier][1]} ${TIERS[tier][2]}`;
    if (shownTier !== -1 && tier !== shownTier) {
      badge.classList.remove('pop');
      void badge.offsetWidth; // نعيد تشغيل الحركة
      badge.classList.add('pop');
    }
    shownTier = tier;

    // عداد الأيام
    const left = daysRemaining();
    daysLeftEl.textContent = percent === 100 ? '🎉' : left === null ? '—' : String(left);
    renderSubjectProgress();
  }

  function markCompleteDays() {
    output.querySelectorAll('.day-card').forEach((card, i) => {
      const day = state.schedule[i];
      const complete = Boolean(day) && day.length > 0 && day.every((t) => state.done.includes(t.key));
      card.classList.toggle('day-complete', complete);
      card.classList.toggle('is-late', Boolean(day) && day.length > 0 && !complete && i < todayIndex());
    });
  }

  // ---------- الأحداث ----------
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearError();

    const name = nameInput.value.trim();
    const lessons = parseInt(lessonsInput.value, 10);
    const difficulty = parseFloat(difficultySelect.value);

    if (!name) return showError('اكتب اسم المادة.');
    if (!Number.isInteger(lessons) || lessons < 1 || lessons > 200) {
      return showError('عدد الدروس لازم يكون رقم من 1 لـ 200.');
    }
    if (state.subjects.some((s) => s.name === name)) {
      return showError('المادة دي مضافة قبل كده.');
    }

    state.subjects.push({ id: newId(), name, lessons, difficulty });
    invalidateSchedule();
    save();
    renderSubjects();
    renderSchedule();
    form.reset();
    difficultySelect.value = '1.5';
    nameInput.focus();
  });

  subjectsList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    clearError();
    const { id, act } = btn.dataset;

    if (act === 'delete') {
      state.subjects = state.subjects.filter((s) => s.id !== id);
      invalidateSchedule();
    } else if (act === 'edit') {
      editingId = id;
    } else if (act === 'cancel') {
      editingId = null;
    } else if (act === 'save') {
      const li = btn.closest('li');
      const lessons = parseInt(li.querySelector('.edit-lessons').value, 10);
      if (!Number.isInteger(lessons) || lessons < 1 || lessons > 200) {
        return showError('عدد الدروس لازم يكون رقم من 1 لـ 200.');
      }
      const difficulty = parseFloat(li.querySelector('.edit-difficulty').value);
      const subject = state.subjects.find((s) => s.id === id);
      if (subject && (subject.lessons !== lessons || subject.difficulty !== difficulty)) {
        subject.lessons = lessons;
        subject.difficulty = difficulty;
        invalidateSchedule();
      }
      editingId = null;
    }

    save();
    renderSubjects();
    renderSchedule();
    if (act === 'edit') {
      const input = subjectsList.querySelector('.edit-lessons');
      if (input) input.focus();
    }
  });

  [daysInput, hoursInput, restSelect].forEach((input) => {
    input.addEventListener('change', () => {
      const days = parseInt(daysInput.value, 10);
      const hours = parseFloat(hoursInput.value);
      const restEvery = parseInt(restSelect.value, 10);
      if (isValidDays(days)) state.days = days;
      if (isValidHours(hours)) state.hours = hours;
      if (isValidRestEvery(restEvery)) state.restEvery = restEvery;
      save();
    });
  });

  generateBtn.addEventListener('click', () => {
    clearError();

    const days = parseInt(daysInput.value, 10);
    const hours = parseFloat(hoursInput.value);

    if (state.subjects.length === 0) return showError('ضيف مادة واحدة على الأقل الأول.');
    if (!isValidDays(days)) return showError('عدد الأيام لازم يكون من 1 لـ 365.');
    if (!isValidHours(hours)) return showError('ساعات المذاكرة في اليوم لازم تكون من 0.5 لـ 18.');

    const restEvery = parseInt(restSelect.value, 10);
    state.days = days;
    state.hours = hours;
    state.restEvery = isValidRestEvery(restEvery) ? restEvery : DEFAULTS.restEvery;
    state.schedule = buildSchedule(state.subjects, days, hours, state.restEvery);

    // نشيل علامات الدروس اللي مبقتش موجودة في الجدول الجديد
    const validKeys = new Set(state.schedule.flat().map((t) => t.key));
    state.done = state.done.filter((k) => validKeys.has(k));

    save();
    state.startDate = todayStr();
    state.notes = {};
    save();
    renderSchedule();
    goTo('schedule');

    // تحذير لو الوقت ضيق (مش بيمنع التوليد)
    let studyDaysCount = 0;
    for (let d = 0; d < days; d++) {
      if (!isRestDay(d, state.restEvery)) studyDaysCount++;
    }
    const perLesson = Math.round((hours * 60 * studyDaysCount) / state.schedule.flat().length);
    if (perLesson < 10) {
      showError(`الوقت ضيق شوية: متوسط الدرس حوالي ${perLesson} دقايق. جرّب تزوّد عدد الأيام أو ساعات المذاكرة.`, 'warning');
    }
  });

  output.addEventListener('change', (e) => {
    const box = e.target;
    if (!box.matches('input[type="checkbox"][data-key]')) return;

    const dayIdx = [...output.children].indexOf(box.closest('.day-card'));
    const wasDay = dayDone(dayIdx);
    const wasAll = allDone();

    const key = box.dataset.key;
    if (box.checked) {
      if (!state.done.includes(key)) state.done.push(key);
    } else {
      state.done = state.done.filter((k) => k !== key);
    }
    box.closest('.task').classList.toggle('done', box.checked);
    save();
    updateProgress();
    markCompleteDays();

    if (box.checked) {
      if (allDone() && !wasAll) celebrate('plan');
      else if (dayDone(dayIdx) && !wasDay) celebrate('day');
    }
  });

  resetBtn.addEventListener('click', () => {
    if (!confirm('متأكد إنك عايز تمسح كل حاجة؟')) return;
    state = {
      subjects: [],
      days: DEFAULTS.days,
      hours: DEFAULTS.hours,
      restEvery: DEFAULTS.restEvery,
      startDate: null,
      notes: {},
      reminder: { ...DEFAULTS.reminder },
      schedule: null,
      done: [],
    };
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      /* مفيش مشكلة */
    }
    daysInput.value = DEFAULTS.days;
    hoursInput.value = DEFAULTS.hours;
    restSelect.value = String(DEFAULTS.restEvery);
    clearError();
    renderSubjects();
    renderSchedule();
  });

  printBtn.addEventListener('click', () => window.print());

  // ---------- اختيار الصف والمواد ----------
  const findById = (list, id) => (list || []).find((x) => x.id === id);
  // المادة ممكن تكون نص عادي أو { name, branches }
  const asItem = (x) => (typeof x === 'string' ? { name: x } : x);
  let pickCounter = 0;

  function fillSelect(select, items, placeholder) {
    select.textContent = '';
    const first = document.createElement('option');
    first.value = '';
    first.textContent = placeholder;
    select.appendChild(first);
    items.forEach((item) => {
      const o = document.createElement('option');
      o.value = item.id;
      o.textContent = item.label;
      select.appendChild(o);
    });
  }

  function getGrade() {
    const stage = findById(CURRICULUM, stageSelect.value);
    return stage ? findById(stage.grades, gradeSelect.value) : null;
  }

  // بترجّع المواد الأساسية والإضافية للاختيار الحالي (أو null لو لسه ناقص اختيار)
  function currentConfig() {
    const grade = getGrade();
    if (!grade) return null;
    const source = grade.tracks ? findById(grade.tracks, trackSelect.value) : grade;
    if (!source) return null;

    const core = source.core.map(asItem);
    if (source.pick && pickSelect.value) core.push({ name: pickSelect.value });
    return {
      core,
      extra: (source.extra || []).map(asItem),
      needsPick: Boolean(source.pick) && !pickSelect.value,
    };
  }

  // حقل عدد الدروس + اختيار الصعوبة (مشترك بين صف المادة وصف الفرع)
  function makeControls(fullName, prev, minLessons) {
    const lessons = document.createElement('input');
    lessons.type = 'number';
    lessons.className = 'pick-lessons';
    lessons.min = String(minLessons);
    lessons.max = '200';
    lessons.inputMode = 'numeric';
    lessons.placeholder = minLessons === 0 ? 'المتبقي' : 'عدد الدروس';
    lessons.value = prev ? prev.lessons : '';
    lessons.setAttribute('aria-label', `عدد الدروس الباقية في ${fullName}`);

    const difficulty = document.createElement('select');
    difficulty.className = 'pick-difficulty';
    difficulty.setAttribute('aria-label', `صعوبة ${fullName}`);
    Object.keys(DIFFICULTY_LABELS).forEach((value) => {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = DIFFICULTY_LABELS[value];
      difficulty.appendChild(o);
    });
    difficulty.value = prev ? prev.difficulty : '1.5';
    return { lessons, difficulty };
  }

  // مادة عادية: checkbox + عدد دروس + صعوبة
  function buildPickRow(name, defaultChecked, prev) {
    const n = pickCounter++;
    const row = el('div', 'pick-row');
    row.dataset.name = name;

    const label = el('label', 'pick-check');
    label.htmlFor = `pick-${n}`;
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = `pick-${n}`;
    checkbox.checked = prev ? prev.checked : defaultChecked;
    label.append(checkbox, el('span', 'pick-name', name));

    const { lessons, difficulty } = makeControls(name, prev, 1);

    const sync = () => {
      lessons.disabled = difficulty.disabled = !checkbox.checked;
      row.classList.toggle('is-off', !checkbox.checked);
    };
    checkbox.addEventListener('change', sync);
    sync();

    row.append(label, lessons, difficulty);
    return row;
  }

  // فرع من مادة (جرامر، نحو، ...): من غير checkbox، الفاضي = مش عليا
  function buildBranchRow(fullName, branch, prev) {
    const row = el('div', 'pick-row branch-row');
    row.dataset.name = fullName;
    row.dataset.branch = '1';
    const { lessons, difficulty } = makeControls(fullName, prev, 0);
    row.append(el('span', 'pick-name', branch), lessons, difficulty);
    return row;
  }

  function buildBranchBlock(item, prev) {
    const block = el('div', 'pick-branches');
    block.appendChild(el('h5', 'pick-branches-title', item.name));
    block.appendChild(
      el('p', 'pick-branches-note', 'اكتب المتبقي في كل فرع، وسيب الفرع فاضي لو خلصته.')
    );
    item.branches.forEach((branch) => {
      const fullName = `${item.name} (${branch})`;
      block.appendChild(buildBranchRow(fullName, branch, prev[fullName]));
    });
    return block;
  }

  function renderPickerSubjects(reset = false) {
    // نحتفظ بالقيم اللي الطالب كتبها لو بنعيد الرسم بس (مثلاً بعد اختيار المادة التخصصية)
    const prev = {};
    if (!reset) {
      pickerSubjects.querySelectorAll('.pick-row').forEach((row) => {
        const box = row.querySelector('input[type="checkbox"]');
        prev[row.dataset.name] = {
          checked: box ? box.checked : true,
          lessons: row.querySelector('.pick-lessons').value,
          difficulty: row.querySelector('.pick-difficulty').value,
        };
      });
    }

    pickerSubjects.textContent = '';
    const cfg = currentConfig();
    if (!cfg) {
      addPickedBtn.hidden = true;
      return;
    }

    if (cfg.needsPick) {
      pickerSubjects.appendChild(
        el('p', 'picker-hint', 'اختار مادتك التخصصية من فوق عشان تكمل قايمة موادك.')
      );
    }

    const addGroup = (title, items, defaultChecked) => {
      if (items.length === 0) return;
      const group = el('div', 'pick-group');
      group.appendChild(el('h4', 'pick-group-title', title));
      items.forEach((item) => {
        group.appendChild(
          item.branches
            ? buildBranchBlock(item, prev)
            : buildPickRow(item.name, defaultChecked, prev[item.name])
        );
      });
      pickerSubjects.appendChild(group);
    };

    addGroup('المواد الأساسية', cfg.core, true);
    addGroup('مواد إضافية (خارج المجموع)', cfg.extra, false);
    addPickedBtn.hidden = false;
  }

  function initPicker() {
    fillSelect(stageSelect, CURRICULUM, 'اختار المرحلة');
    fillSelect(gradeSelect, [], 'اختار المرحلة الأول');
    gradeSelect.disabled = true;
    renderPickerSubjects(true);
  }

  stageSelect.addEventListener('change', () => {
    const stage = findById(CURRICULUM, stageSelect.value);
    fillSelect(gradeSelect, stage ? stage.grades : [], stage ? 'اختار الصف' : 'اختار المرحلة الأول');
    gradeSelect.disabled = !stage;
    trackGroup.hidden = true;
    pickGroup.hidden = true;
    renderPickerSubjects(true);
  });

  gradeSelect.addEventListener('change', () => {
    const grade = getGrade();
    if (grade && grade.tracks) {
      fillSelect(trackSelect, grade.tracks, 'اختار الشعبة / المسار');
      trackGroup.hidden = false;
    } else {
      trackGroup.hidden = true;
    }
    pickGroup.hidden = true;
    renderPickerSubjects(true);
  });

  trackSelect.addEventListener('change', () => {
    const grade = getGrade();
    const track = grade && findById(grade.tracks, trackSelect.value);
    if (track && track.pick) {
      pickLabel.textContent = track.pick.label;
      fillSelect(
        pickSelect,
        track.pick.choices.map((c) => ({ id: c, label: c })),
        'اختار مادتك'
      );
      pickGroup.hidden = false;
    } else {
      pickGroup.hidden = true;
    }
    renderPickerSubjects(true);
  });

  pickSelect.addEventListener('change', () => renderPickerSubjects());

  addPickedBtn.addEventListener('click', () => {
    clearError();

    const toAdd = [];
    for (const row of pickerSubjects.querySelectorAll('.pick-row')) {
      const isBranch = row.dataset.branch === '1';
      const box = row.querySelector('input[type="checkbox"]');
      if (!isBranch && !box.checked) continue; // مادة مش معلّمة

      const name = row.dataset.name;
      const lessonsInput = row.querySelector('.pick-lessons');
      const raw = lessonsInput.value.trim();
      if (isBranch && (raw === '' || raw === '0')) continue; // الفرع ده خلصان أو مش عليه

      const lessons = parseInt(raw, 10);
      if (!Number.isInteger(lessons) || lessons < 1 || lessons > 200) {
        lessonsInput.focus();
        return showError(`اكتب عدد الدروس الباقية في ${name} (من 1 لـ 200).`);
      }
      toAdd.push({
        name,
        lessons,
        difficulty: parseFloat(row.querySelector('.pick-difficulty').value),
      });
    }
    if (toAdd.length === 0) {
      return showError('علّم على مادة واحدة على الأقل واكتب عدد دروسها.');
    }

    const existing = new Set(state.subjects.map((s) => s.name));
    const skipped = [];
    toAdd.forEach((item) => {
      if (existing.has(item.name)) {
        skipped.push(item.name);
        return;
      }
      state.subjects.push({ id: newId(), ...item });
    });

    invalidateSchedule();
    save();
    renderSubjects();
    renderSchedule();
    renderPickerSubjects(true);

    if (skipped.length > 0) {
      showError(`المواد دي كانت مضافة قبل كده فمتكررتش: ${skipped.join('، ')}`, 'warning');
    }
  });

  // ---------- الصفحات (خطوات) ----------
  function showView(name) {
    if (!VIEWS.includes(name)) name = 'subjects';
    currentView = name;
    VIEWS.forEach((v) => {
      $(`view-${v}`).hidden = v !== name;
      const link = document.querySelector(`.steps a[data-view="${v}"]`);
      if (v === name) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    try {
      window.scrollTo(0, 0);
      const today = name === 'schedule' && output.querySelector('.is-today');
      if (today && today.scrollIntoView) today.scrollIntoView({ block: 'center' });
    } catch (e) {
      /* مش مهم */
    }
  }

  function goTo(name) {
    if (location.hash !== `#${name}`) location.hash = name;
    showView(name);
  }

  window.addEventListener('hashchange', () => showView(location.hash.slice(1)));

  $('to-time-btn').addEventListener('click', () => {
    clearError();
    if (state.subjects.length === 0) return showError('ضيف مادة واحدة على الأقل الأول.');
    goTo('time');
  });
  $('back-subjects-btn').addEventListener('click', () => goTo('subjects'));

  // ---------- صوت واحتفال ----------
  let soundOn = true;
  try {
    soundOn = localStorage.getItem(SOUND_KEY) !== 'off';
  } catch (e) {
    /* مفيش مشكلة */
  }
  let audioCtx = null;

  function renderSound() {
    soundToggle.textContent = soundOn ? '🔊 صوت' : '🔇 صامت';
    soundToggle.setAttribute('aria-pressed', String(soundOn));
  }

  // نغمات بسيطة بنولّدها بالمتصفح (من غير ملفات صوت): [تردد, بداية, مدة]
  function playTones(notes) {
    if (!soundOn) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      notes.forEach(([freq, at, dur]) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const t0 = audioCtx.currentTime + at;
        osc.type = 'triangle';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.05);
      });
    } catch (e) {
      /* الصوت مش متاح */
    }
  }

  const particles = [];
  let confettiRunning = false;

  function confetti(count) {
    if (reduceMotion || !window.requestAnimationFrame) return;
    let ctx = null;
    try {
      ctx = confettiCanvas.getContext('2d');
    } catch (e) {
      /* مش متاح */
    }
    if (!ctx) return;
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
    const colors = ['#08a997', '#1d2c4d', '#f59e0b', '#facc15', '#22d3ee', '#34d399'];
    for (let i = 0; i < count; i++) {
      particles.push({
        x: window.innerWidth / 2 + (Math.random() - 0.5) * 240,
        y: window.innerHeight * 0.45,
        vx: (Math.random() - 0.5) * 14,
        vy: -4 - Math.random() * 12,
        size: 6 + Math.random() * 6,
        rot: Math.random() * 6,
        vrot: (Math.random() - 0.5) * 0.4,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 140,
      });
    }
    if (confettiRunning) return;
    confettiRunning = true;
    (function tick() {
      ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vy += 0.35;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        if (--p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
      if (particles.length > 0) requestAnimationFrame(tick);
      else confettiRunning = false;
    })();
  }

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3500);
  }

  const dayDone = (i) =>
    Boolean(state.schedule && state.schedule[i]) &&
    state.schedule[i].length > 0 &&
    state.schedule[i].every((t) => state.done.includes(t.key));

  const allDone = () => {
    const tasks = state.schedule ? state.schedule.flat() : [];
    return tasks.length > 0 && tasks.every((t) => state.done.includes(t.key));
  };

  function celebrate(kind) {
    if (kind === 'plan') {
      playTones([[523, 0, 0.2], [659, 0.15, 0.2], [784, 0.3, 0.2], [1047, 0.45, 0.5], [784, 0.85, 0.15], [1047, 1, 0.7]]);
      if (navigator.vibrate) navigator.vibrate([200, 80, 200, 80, 400]);
      confetti(160);
      lastFocus = document.activeElement;
      celebrateEl.hidden = false;
      $('celebrate-close').focus();
    } else {
      playTones([[523, 0, 0.18], [659, 0.12, 0.18], [784, 0.24, 0.35]]);
      if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
      confetti(60);
      showToast('🎉 خلصت مذاكرة اليوم! كمّل كده يا بطل');
    }
  }

  function closeCelebrate() {
    if (celebrateEl.hidden) return;
    celebrateEl.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus(); // نرجّع الفوكس لمكانه
  }

  $('celebrate-close').addEventListener('click', closeCelebrate);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeCelebrate();
  });

  soundToggle.addEventListener('click', () => {
    soundOn = !soundOn;
    try {
      localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off');
    } catch (e) {
      /* مفيش مشكلة */
    }
    renderSound();
    playTones([[660, 0, 0.12]]);
  });

  // ترحيل دروس يوم واحد (اللي ما اتعملتش) لأقرب يوم مذاكرة بعده
  function postponeDay(i) {
    const target = i + 1;
    if (target >= state.schedule.length) return showToast('ده آخر يوم في الخطة.');
    const moving = state.schedule[i].filter((t) => !state.done.includes(t.key));
    if (moving.length === 0) return;
    state.schedule[i] = state.schedule[i].filter((t) => state.done.includes(t.key));
    state.schedule[target].push(...moving);
    assignMinutes([state.schedule[i], state.schedule[target]], state.hours);
    state.notes = state.notes || {};
    state.notes[i] = `اتنقل ${moving.length} درس لـ اليوم ${target + 1}`;
    save();
    renderSchedule();
    showToast(`اتنقل ${moving.length} درس لـ اليوم ${target + 1}`);
  }

  output.addEventListener('click', (e) => {
    const btn = e.target.closest('.postpone-btn');
    if (btn) postponeDay(Number(btn.dataset.day));
  });

  // ---------- تذكير في تقويم الموبايل (ملف .ics) ----------
  const MOTIVATION = [
    'يلا يا بطل! خطوة صغيرة النهارده بتفرق قوي 💪',
    'كل درس بتخلصه بيقرّبك من هدفك 🎯',
    'ابدأ دلوقتي وبعدين ارتاح بضمير مرتاح 😎',
    'خمس دقايق بس وهتلاقي نفسك كمّلت 🔥',
    'انت أقوى من الكسل. افتح الكتاب وابدأ ⚡',
    'النجاح بيتبني يوم ورا يوم، واليوم ده دورك 🏆',
    'ابدأ بأصعب درس وانت لسه نشيط! 🚀',
  ];

  const pad2 = (n) => String(n).padStart(2, '0');
  // وقت محلي "عايم" (من غير منطقة زمنية) فبيظهر بنفس الساعة على موبايل الطالب
  const icsLocal = (d) =>
    `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}00`;
  const icsUtc = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const icsEscape = (t) =>
    String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

  // الملف بيطلب سطور مش أطول من 75 بايت، فنطوي السطر من غير ما نقطع حرف عربي في نصه
  function icsFold(line) {
    const enc = new TextEncoder();
    const out = [];
    let cur = '';
    let bytes = 0;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (bytes + b > 75) {
        out.push(cur);
        cur = ' ';
        bytes = 1;
      }
      cur += ch;
      bytes += b;
    }
    out.push(cur);
    return out.join('\r\n');
  }

  // بتبني ملف التقويم: حدث لكل يوم (من النهارده) فيه دروس لسه ما اتعملتش
  function buildIcs() {
    const [hh, mm] = state.reminder.time.split(':').map(Number);
    const [y, m, d] = state.startDate.split('-').map(Number);
    const canonical = document.querySelector('link[rel="canonical"]');
    const site = (canonical && canonical.href) || location.origin + location.pathname;
    const from = Math.max(0, todayIndex());
    const stamp = icsUtc(new Date());
    const seq = Math.floor(Date.now() / 1000); // رقم بيزيد عشان الاستيراد التاني يحدّث الأحداث
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Rafiq Al-Mokhatat//Study Planner//AR',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + icsEscape('رفيق المخطط'),
    ];
    let count = 0;

    state.schedule.forEach((day, i) => {
      if (i < from) return;
      const pending = day.filter((t) => !state.done.includes(t.key));
      if (pending.length === 0) return;

      const start = new Date(y, m - 1, d + i, hh, mm);
      const total = Math.min(720, Math.max(15, pending.reduce((sum, t) => sum + (t.minutes || 30), 0)));
      const end = new Date(start.getTime() + total * 60000);
      const cheer = MOTIVATION[i % MOTIVATION.length];
      const first = pending.slice(0, 2).map((t) => t.subject).join('، ');
      const more = pending.length > 2 ? ` و${pending.length - 2} كمان` : '';
      const description = [
        `📚 رفيق المخطط — اليوم ${i + 1} من ${state.schedule.length}`,
        '',
        ...pending.map((t) => `• ${t.subject} — درس ${t.n} (حوالي ${t.minutes} دقيقة)`),
        '',
        cheer,
        '',
        `افتح الموقع وعلّم اللي خلصته ✅ ${site}`,
      ].join('\n');

      lines.push(
        'BEGIN:VEVENT',
        `UID:rafiq-${state.startDate}-d${i + 1}@rafiq-al-mokhatat`,
        `DTSTAMP:${stamp}`,
        `SEQUENCE:${seq}`,
        `DTSTART:${icsLocal(start)}`,
        `DTEND:${icsLocal(end)}`,
        'SUMMARY:' + icsEscape(`🔥 يلا نذاكر! ${first}${more}`),
        'DESCRIPTION:' + icsEscape(description),
        `URL:${site}`,
        'STATUS:CONFIRMED',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'DESCRIPTION:' + icsEscape(`⏰ وقت المذاكرة! ${cheer}`),
        state.reminder.before === 0 ? 'TRIGGER:PT0S' : `TRIGGER:-PT${state.reminder.before}M`,
        'END:VALARM',
        'END:VEVENT'
      );
      count++;
    });

    if (count === 0) return null;
    lines.push('END:VCALENDAR');
    return lines.map(icsFold).join('\r\n') + '\r\n';
  }

  function saveReminderSettings() {
    const before = parseInt(reminderBefore.value, 10);
    if (REMINDER_TIME.test(reminderTime.value)) state.reminder.time = reminderTime.value;
    if (REMINDER_BEFORE.includes(before)) state.reminder.before = before;
    save();
  }
  reminderTime.addEventListener('change', saveReminderSettings);
  reminderBefore.addEventListener('change', saveReminderSettings);

  icsBtn.addEventListener('click', () => {
    clearError();
    if (!state.schedule || !state.startDate) return;
    if (!REMINDER_TIME.test(reminderTime.value)) return showError('اختار ساعة صح للتذكير.');
    saveReminderSettings();

    const text = buildIcs();
    if (!text) return showToast('مفيش دروس متبقية تتضاف للتقويم 🎉');
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'rafiq-al-mokhatat.ics';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('نزّل الملف! افتحه من كروم أو سفاري وهيتضاف لتقويمك 📅');
    } catch (e) {
      showToast('معرفتش أجهّز الملف ❌');
    }
  });

  // ---------- إعادة التوزيع والنسخة الاحتياطية ----------
  rescheduleBtn.addEventListener('click', redistributeRemaining);

  function exportData() {
    try {
      const payload = JSON.stringify({ app: 'study-planner', version: 1, state }, null, 2);
      const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `study-planner-${todayStr()}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('اتحفظت نسخة احتياطية 💾');
    } catch (e) {
      showToast('معرفتش أحفظ النسخة ❌');
    }
  }

  function refreshAll() {
    daysInput.value = state.days;
    hoursInput.value = state.hours;
    restSelect.value = String(state.restEvery);
    reminderTime.value = state.reminder.time;
    reminderBefore.value = String(state.reminder.before);
    renderSubjects();
    renderSchedule();
    goTo(state.schedule ? 'schedule' : 'subjects');
  }

  $('export-btn').addEventListener('click', exportData);
  $('import-btn').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', () => {
    const file = importInput.files && importInput.files[0];
    if (!file) return;
    file
      .text()
      .then((text) => {
        const data = JSON.parse(text);
        const next = sanitize(data && data.state);
        if (!next || (next.subjects.length === 0 && !next.schedule)) throw new Error('empty');
        if (state.subjects.length > 0 && !confirm('ده هيستبدل بياناتك الحالية بالنسخة اللي اخترتها. متأكد؟')) return;
        state = next;
        if (state.schedule && !state.startDate) state.startDate = todayStr();
        save();
        refreshAll();
        showToast('اتسترجعت بياناتك ✅');
      })
      .catch(() => showToast('الملف ده مش نسخة صالحة ❌'))
      .finally(() => {
        importInput.value = '';
      });
  });

  // ---------- الوضع الليلي ----------
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    themeToggle.setAttribute('aria-pressed', String(theme === 'dark'));
    themeToggle.textContent = theme === 'dark' ? '☀️ وضع نهاري' : '🌙 وضع ليلي';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#07131a' : '#08a997');
  }

  function initTheme() {
    let theme = null;
    try {
      theme = localStorage.getItem(THEME_KEY);
    } catch (e) {
      /* مفيش مشكلة */
    }
    if (theme !== 'dark' && theme !== 'light') {
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      theme = prefersDark ? 'dark' : 'light';
    }
    applyTheme(theme);
  }

  themeToggle.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (e) {
      /* مفيش مشكلة */
    }
  });

  // ---------- تشغيل أولي ----------
  initPicker();
  load();
  daysInput.value = state.days;
  hoursInput.value = state.hours;
  restSelect.value = String(state.restEvery);
  reminderTime.value = state.reminder.time;
  reminderBefore.value = String(state.reminder.before);
  if (state.schedule && !state.startDate) state.startDate = todayStr();
  initTheme();
  renderSound();
  const hashView = location.hash.slice(1);
  goTo(VIEWS.includes(hashView) ? hashView : state.schedule ? 'schedule' : 'subjects');
  renderSubjects();
  renderSchedule();
})();
