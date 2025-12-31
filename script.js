(() => {
  'use strict';

  const STORAGE_KEY = 'smartStudyPlanner_tasks_v1';
  const REMINDER_MINUTES = 5;
  const REMINDER_CHECK_INTERVAL = 20_000;

  const form = document.getElementById('task-form');
  const input = document.getElementById('task-input');
  const dateInput = document.getElementById('task-date');
  const startInput = document.getElementById('start-time');
  const endInput = document.getElementById('end-time');
  const prioritySelect = document.getElementById('priority');
  const listEl = document.getElementById('task-list');
  const completionMessageEl = document.getElementById('completion-message');
  const alertSound = document.getElementById('alert-sound');

  let tasks = [];

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function saveTasks() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }

  function loadTasks() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      console.error('Failed to load tasks:', e);
      return [];
    }
  }

  function parseDateTime(dateStr, timeStr) {
    if (!dateStr || !timeStr) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    const [hh, mm] = timeStr.split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm, 0, 0);
  }

  function formatDateDisplay(dateStr) { return dateStr; }
  function formatTimeDisplay(timeStr) {
    const [hh, mm] = timeStr.split(':').map(Number);
    const ampm = hh >= 12 ? 'PM' : 'AM';
    const hr = hh % 12 === 0 ? 12 : hh % 12;
    return `${pad(hr)}:${pad(mm)} ${ampm}`;
  }
  function pad(n) { return n.toString().padStart(2, '0'); }

  function createTaskElement(task) {
    const li = document.createElement('li');
    li.className = 'task-item';
    li.dataset.id = task.id;

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'task-checkbox';
    cb.checked = !!task.completed;
    cb.addEventListener('change', () => toggleComplete(task.id, cb.checked));

    const textDiv = document.createElement('div');
    textDiv.className = 'task-text';

    const titleLine = document.createElement('div');
    titleLine.style.display = 'flex';
    titleLine.style.justifyContent = 'space-between';

    const titleSpan = document.createElement('span');
    titleSpan.textContent = task.title;
    titleSpan.style.fontWeight = '600';

    const priorityBadge = document.createElement('div');
    priorityBadge.className = `priority ${task.priority || 'low'}`;
    priorityBadge.textContent = (task.priority || 'low').toUpperCase();

    titleLine.appendChild(titleSpan);
    titleLine.appendChild(priorityBadge);

    const detailLine = document.createElement('div');
    detailLine.style.display = 'flex';
    detailLine.style.justifyContent = 'space-between';

    const timeText = document.createElement('small');
    timeText.textContent = `${formatTimeDisplay(task.start)} - ${formatTimeDisplay(task.end)}   ${formatDateDisplay(task.date)}`;

    const actionsDiv = document.createElement('div');
    actionsDiv.style.display = 'flex';
    actionsDiv.style.gap = '6px';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => startEdit(task.id));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => deleteTaskAnimated(task.id));

    actionsDiv.appendChild(editBtn);
    actionsDiv.appendChild(delBtn);

    detailLine.appendChild(timeText);
    detailLine.appendChild(actionsDiv);

    textDiv.appendChild(titleLine);
    textDiv.appendChild(detailLine);

    if (task.completed) {
      titleSpan.classList.add('completed-task');
      timeText.classList.add('completed-task');
    }

    li.appendChild(cb);
    li.appendChild(textDiv);
    return li;
  }

  function renderTasks() {
    listEl.innerHTML = '';
    const sorted = tasks.slice().sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.start !== b.start) return a.start < b.start ? -1 : 1;
      return 0;
    });
    for (const t of sorted) listEl.appendChild(createTaskElement(t));
  }

  function addTask({ title, date, start, end, priority }) {
    const overlap = tasks.find(t => t.date === date && !(end <= t.start || start >= t.end));
    if (overlap) {
      const ok = confirm(`Warning: This task overlaps with "${overlap.title}" (${overlap.start} - ${overlap.end}). Add anyway?`);
      if (!ok) return;
    }
    const newTask = {
      id: uid(),
      title: title.trim(),
      date, start, end, priority: priority || 'low',
      completed: false, reminded: false, startReminded: false
    };
    tasks.push(newTask);
    saveTasks();
    renderTasks();
    showTempMessage(`Task "${newTask.title}" added.`);
  }

  function deleteTaskAnimated(id) {
    const el = listEl.querySelector(`li[data-id="${id}"]`);
    if (!el) {
      tasks = tasks.filter(t => t.id !== id);
      saveTasks();
      renderTasks();
      return;
    }
    el.classList.add('fade-out');
    setTimeout(() => {
      tasks = tasks.filter(t => t.id !== id);
      saveTasks();
      renderTasks();
    }, 800);
  }

  function toggleComplete(id, isCompleted) {
    const t = tasks.find(x => x.id === id);
    if (!t) return;
    t.completed = !!isCompleted;
    saveTasks();
    renderTasks();
    if (t.completed) showTempMessage(`Task "${t.title}" completed!`);
  }

  function startEdit(id) {
    const t = tasks.find(x => x.id === id);
    if (!t) return;
    input.value = t.title;
    dateInput.value = t.date;
    startInput.value = t.start;
    endInput.value = t.end;
    prioritySelect.value = t.priority;
    tasks = tasks.filter(x => x.id !== id);
    saveTasks();
    renderTasks();
  }

  let tempMsgTimer = null;
  function showTempMessage(msg, duration = 4000) {
    completionMessageEl.textContent = msg;
    completionMessageEl.style.display = 'block';
    if (tempMsgTimer) clearTimeout(tempMsgTimer);
    tempMsgTimer = setTimeout(() => completionMessageEl.style.display = 'none', duration);
  }

  function checkReminders() {
    const now = new Date();
    for (const t of tasks) {
      if (t.completed) continue;

      const startDT = parseDateTime(t.date, t.start);
      const endDT = parseDateTime(t.date, t.end);
      if (!startDT || !endDT) continue;

      const fiveMinMs = REMINDER_MINUTES * 60_000;

      // Before start reminder
      const diffStart = startDT - now;
      if (diffStart > 0 && diffStart <= fiveMinMs && !t.startReminded) {
        t.startReminded = true;
        saveTasks();
        alert(`⏰ Reminder: Task "${t.title}" starts in ${REMINDER_MINUTES} minutes!`);
        playAlertSound();
      }

      // Before end reminder
      const diffEnd = endDT - now;
      if (diffEnd > 0 && diffEnd <= fiveMinMs && !t.reminded) {
        t.reminded = true;
        saveTasks();
        alert(`⚠️ Only 5 minutes left to complete task "${t.title}"!`);
        playAlertSound();
      }
    }
  }

  function playAlertSound() {
    if (alertSound && typeof alertSound.play === 'function') {
      try { alertSound.currentTime = 0; alertSound.play(); } catch (e) { }
    }
  }

  function addDays(dt, n) { const d = new Date(dt.getTime()); d.setDate(d.getDate() + n); return d; }
  function localDateStr(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

  function init() {
    tasks = loadTasks().map(t => ({ startReminded: false, reminded: false, ...t }));
    saveTasks();
    renderTasks();

    form.addEventListener('submit', e => {
      e.preventDefault();
      const title = input.value.trim();
      const date = dateInput.value;
      const start = startInput.value;
      const end = endInput.value;
      const priority = prioritySelect.value;
      if (!title || !date || !start || !end) { alert('Please fill all fields.'); return; }
      if (parseDateTime(date, end) <= parseDateTime(date, start)) { alert('End time must be later than start.'); return; }
      addTask({ title, date, start, end, priority });
      form.reset();
      dateInput.value = localDateStr(new Date());
    });

    dateInput.value = localDateStr(new Date());

    setInterval(checkReminders, REMINDER_CHECK_INTERVAL);
    checkReminders();
  }

  init();
  window._smartStudyPlanner = { getTasks: () => tasks, addTaskManual: addTask, deleteTaskAnimated };
})();    