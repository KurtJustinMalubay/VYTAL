(function () {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const state = {
    currentUser: null,
    chatHistoryPage: 1,
    chatHistoryHasNext: false,
    chatStreaming: false,
  };

  const EQUIPMENT = ["dumbbells","barbell","resistance_bands","gym_access","pull_bar","dip_bar","paralletes","gymnastic_rings","punching_bag","bike","none"];
  const STYLES = ["calisthenics","gym","cardio","parkour","cycling","martial_arts"];

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  function setStatus() {
    $('#health-status').textContent = $('#health-status').dataset.value || 'unknown';
    const token = Api.getToken();
    $('#auth-status').textContent = token ? 'token set' : 'logged out';
    $('#token-display').value = token ? `${token.slice(0, 24)}…` : '';
    $('#user-info').textContent = state.currentUser ? `${state.currentUser.name} <${state.currentUser.email}> (${state.currentUser.id})` : '-';
  }

  function showError(err) {
    const box = $('#global-error');
    box.textContent = formatError(err);
    box.classList.remove('hidden');
  }
  function clearGlobalError() { const g = $('#global-error'); g.textContent = ''; g.classList.add('hidden'); }

  function formatError(err) {
    if (!err) return 'Unknown error';
    if (typeof err === 'string') return err;
    const base = `[${err.status ?? 'ERR'}] ${err.code || 'ERROR'}: ${err.message || 'Request failed'}`;
    const details = err.details !== undefined && err.details !== null ? `\nDetails: ${JSON.stringify(err.details, null, 2)}` : '';
    return base + details;
  }

  function setOutput(id, data) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  }
  function val(id) { const el = document.getElementById(id); return el ? el.value : ''; }
  function numOrNull(id) { const v = val(id).trim(); if (v === '') return null; const n = Number(v); return Number.isNaN(n) ? null : n; }
  function strOrNull(id) { const v = val(id).trim(); return v === '' ? null : v; }

  async function safeRun(fn, outId) {
    clearGlobalError();
    try {
      const res = await fn();
      if (outId) setOutput(outId, res);
      return res;
    } catch (e) {
      if (outId) setOutput(outId, formatError(e));
      showError(e);
      throw e;
    }
  }

  function initTabs() {
    $$('#tabs button').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('#tabs button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.tab;
        $$('.tab-panel').forEach(p => p.classList.remove('active'));
        $(`#tab-${tab}`).classList.add('active');
      });
    });
  }

  function initChecks(containerId, values) {
    const c = document.getElementById(containerId);
    c.innerHTML = values.map(v => `<label><input type="checkbox" value="${v}"> ${v}</label>`).join('');
  }
  function getChecked(containerId) {
    return Array.from(document.querySelectorAll(`#${containerId} input[type=checkbox]:checked`)).map(i => i.value);
  }

  function initConnectionAuth() {
    $('#base-url').value = Api.getBaseUrl();
    $('#save-base-url').addEventListener('click', () => {
      Api.setBaseUrl($('#base-url').value);
      clearGlobalError();
      setOutput('assessment-output', { saved_base_url: Api.getBaseUrl() || '(same-origin)' });
    });
    $('#check-health').addEventListener('click', async () => {
      try {
        const res = await Api.request('/health', { auth: false });
        $('#health-status').dataset.value = res.status || JSON.stringify(res);
        setStatus(); clearGlobalError(); setOutput('assessment-output', res);
      } catch (e) {
        $('#health-status').dataset.value = `error`;
        setStatus(); showError(e); setOutput('assessment-output', formatError(e));
      }
    });
    $('#register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await safeRun(() => Api.request('/auth/register', { method: 'POST', auth: false, body: {
        email: fd.get('email'), password: fd.get('password'), name: fd.get('name')
      }}), 'assessment-output');
    });
    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await safeRun(() => Api.request('/auth/login', { method: 'POST', auth: false, body: {
          email: fd.get('email'), password: fd.get('password')
        }}), 'assessment-output');
        Api.setToken(res.access_token);
        setStatus();
        await loadMe(false);
        await refreshChatCodes();
      } catch (_) {}
    });
    $('#btn-me').addEventListener('click', () => loadMe(true));
    $('#btn-logout').addEventListener('click', async () => {
      try { await Api.request('/auth/logout', { method: 'POST' }); } catch (_) {}
      Api.setToken('');
      state.currentUser = null;
      setStatus();
      clearGlobalError();
      setOutput('assessment-output', { status: 'logged out (token cleared client-side)' });
    });
  }

  async function loadMe(showOutput = true) {
    try {
      const me = await Api.request('/auth/me');
      state.currentUser = me; setStatus();
      if (showOutput) setOutput('assessment-output', me);
      return me;
    } catch (e) {
      state.currentUser = null; setStatus();
      if (showOutput) { setOutput('assessment-output', formatError(e)); showError(e); }
      return null;
    }
  }

  function initAssessments() {
    initChecks('assessment-equipment', EQUIPMENT);
    initChecks('assessment-style', STYLES);
    $('#assessment-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const injuries = (fd.get('injuries') || '').trim();
      const safetyNotes = (fd.get('safety_notes') || '').trim();
      const body = {
        age: Number(fd.get('age')), weight_kg: Number(fd.get('weight_kg')), height_cm: Number(fd.get('height_cm')),
        fitness_level: fd.get('fitness_level'), equipment: getChecked('assessment-equipment'), workout_style: getChecked('assessment-style'),
        injuries: injuries ? injuries : null, days_per_week: Number(fd.get('days_per_week')),
        safety_has_red_flags: fd.get('safety_has_red_flags') === 'yes',
        safety_acknowledged: !!e.target.querySelector('[name="safety_acknowledged"]')?.checked,
        safety_notes: safetyNotes ? safetyNotes : null,
      };
      await safeRun(() => Api.request('/assessments', { method: 'POST', body }), 'assessment-output');
    });
    $('#assessment-latest').addEventListener('click', () => safeRun(() => Api.request('/assessments/latest'), 'assessment-output'));
    $('#assessment-list').addEventListener('click', () => safeRun(() => Api.request('/assessments', { query: { page: val('assessment-page') || 1, page_size: val('assessment-page-size') || 20 } }), 'assessment-output'));
  }

  function renderExerciseResults(items) {
    const container = document.getElementById('ex-results');
    if (!container) return;
    if (!Array.isArray(items) || items.length === 0) {
      container.innerHTML = '<div class="muted small">No results</div>';
      return;
    }
    container.innerHTML = items.map(ex => {
      const scope = ex.library_scope || (ex.is_official ? 'official' : 'personal');
      const badge = scope === 'official' ? 'official' : 'personal';
      const mg = Array.isArray(ex.muscle_groups) ? ex.muscle_groups.join(', ') : '';
      const eq = Array.isArray(ex.equipment_required) ? ex.equipment_required.join(', ') : '';
      return `<div class="result-item">
        <div class="result-main">
          <div><strong>${escapeHtml(ex.name || '(unnamed)')}</strong> <span class="badge ${badge}">${escapeHtml(badge)}</span></div>
          <div class="muted small mono">${escapeHtml(ex.id || '')}</div>
          <div class="small">type: ${escapeHtml(ex.exercise_type || '')} | mg: ${escapeHtml(mg)} | eq: ${escapeHtml(eq)}</div>
        </div>
        <div class="row wrap compact-row">
          <button data-ex-action="use" data-ex-id="${escapeHtml(ex.id || '')}">Use ID</button>
          ${scope === 'personal' ? `<button data-ex-action="edit" data-ex-id="${escapeHtml(ex.id || '')}">Edit</button><button data-ex-action="delete" data-ex-id="${escapeHtml(ex.id || '')}" class="danger">Delete</button>` : ''}
        </div>
      </div>`;
    }).join('');
  }

  function initExercises() {
    const search = () => safeRun(async () => {
      const res = await Api.request('/exercises', { query: {
        q: strOrNull('ex-q'), muscle_group: strOrNull('ex-muscle'), equipment: strOrNull('ex-equip'), exercise_type: strOrNull('ex-type')
      }});
      renderExerciseResults(res);
      return res;
    }, 'ex-output');
    $('#ex-search').addEventListener('click', search);

    $('#ex-create').addEventListener('click', async () => {
      const mg = val('ex-create-muscles').split(',').map(s=>s.trim()).filter(Boolean);
      const eq = val('ex-create-equip').split(',').map(s=>s.trim()).filter(Boolean);
      const body = { name: val('ex-create-name').trim(), muscle_groups: mg, equipment_required: eq, exercise_type: val('ex-create-type'), notes: strOrNull('ex-create-notes') };
      await safeRun(async () => {
        const res = await Api.request('/exercises', { method: 'POST', body });
        if (res && res.id) $('#ex-manage-id').value = res.id;
        return res;
      }, 'ex-output');
      await search().catch(()=>{});
    });

    $('#ex-update').addEventListener('click', async () => {
      const id = val('ex-manage-id').trim();
      const body = {};
      const name = val('ex-update-name').trim(); if (name) body.name = name;
      const mgRaw = val('ex-update-muscles').trim(); if (mgRaw) body.muscle_groups = mgRaw.split(',').map(s=>s.trim()).filter(Boolean);
      const eqRaw = val('ex-update-equip').trim(); if (eqRaw) body.equipment_required = eqRaw.split(',').map(s=>s.trim()).filter(Boolean);
      const et = val('ex-update-type'); if (et) body.exercise_type = et;
      const notesRaw = val('ex-update-notes'); if (notesRaw !== '') body.notes = notesRaw;
      await safeRun(() => Api.request(`/exercises/${id}`, { method: 'PATCH', body }), 'ex-output');
      await search().catch(()=>{});
    });

    $('#ex-delete').addEventListener('click', async () => {
      const id = val('ex-manage-id').trim();
      await safeRun(async () => {
        const res = await Api.request(`/exercises/${id}`, { method: 'DELETE' });
        return res ?? { status: 'deleted', id };
      }, 'ex-output');
      await search().catch(()=>{});
    });

    const results = document.getElementById('ex-results');
    if (results) {
      results.addEventListener('click', async (e) => {
        const btn = e.target.closest('button[data-ex-action]');
        if (!btn) return;
        const action = btn.dataset.exAction;
        const id = btn.dataset.exId;
        if (!id) return;
        if (action === 'use') {
          $('#ex-manage-id').value = id;
          $('#routine-ex-id').value = id;
          $('#set-ex-id').value = id;
          setOutput('ex-output', { selected_exercise_id: id, note: 'Copied to exercise manage/routine/session exercise ID fields.' });
          return;
        }
        if (action === 'edit') {
          $('#ex-manage-id').value = id;
          try {
            const ex = await Api.request(`/exercises/${id}`);
            $('#ex-update-name').value = ex.name || '';
            $('#ex-update-muscles').value = Array.isArray(ex.muscle_groups) ? ex.muscle_groups.join(',') : '';
            $('#ex-update-equip').value = Array.isArray(ex.equipment_required) ? ex.equipment_required.join(',') : '';
            $('#ex-update-type').value = ex.exercise_type || '';
            $('#ex-update-notes').value = ex.notes || '';
            setOutput('ex-output', ex);
          } catch (err) { setOutput('ex-output', formatError(err)); showError(err); }
          return;
        }
        if (action === 'delete') {
          $('#ex-manage-id').value = id;
          await safeRun(async () => {
            const res = await Api.request(`/exercises/${id}`, { method: 'DELETE' });
            return res ?? { status: 'deleted', id };
          }, 'ex-output');
          await search().catch(()=>{});
        }
      });
    }
  }

  function initRoutines() {
    $('#routine-list').addEventListener('click', () => safeRun(() => Api.request('/routines'), 'routine-output'));
    $('#routine-create').addEventListener('click', () => safeRun(async () => {
      const res = await Api.request('/routines', { method: 'POST', body: { name: val('routine-name').trim() } });
      if (res && res.id) $('#routine-id').value = res.id;
      return res;
    }, 'routine-output'));
    $('#routine-get').addEventListener('click', () => safeRun(() => Api.request(`/routines/${val('routine-id').trim()}`), 'routine-output'));
    $('#routine-patch').addEventListener('click', () => safeRun(() => Api.request(`/routines/${val('routine-id').trim()}`, { method: 'PATCH', body: { name: val('routine-name').trim() } }), 'routine-output'));
    $('#routine-delete').addEventListener('click', () => safeRun(() => Api.request(`/routines/${val('routine-id').trim()}`, { method: 'DELETE' }), 'routine-output'));

    const exPayload = () => {
      const p = { exercise_id: val('routine-ex-id').trim(), sets: Number(val('routine-sets')), rest_time_seconds: Number(val('routine-rest')), target_reps: numOrNull('routine-reps'), target_duration_seconds: numOrNull('routine-dur') };
      const ord = numOrNull('routine-order'); if (ord !== null) p.order = ord; return p;
    };
    $('#routine-add-ex').addEventListener('click', () => safeRun(() => Api.request(`/routines/${val('routine-id').trim()}/exercises`, { method: 'POST', body: exPayload() }), 'routine-output'));
    $('#routine-update-ex').addEventListener('click', () => safeRun(() => {
      const p = exPayload(); delete p.exercise_id;
      return Api.request(`/routines/${val('routine-id').trim()}/exercises/${val('routine-ex-id').trim()}`, { method: 'PATCH', body: p });
    }, 'routine-output'));
    $('#routine-remove-ex').addEventListener('click', () => safeRun(() => Api.request(`/routines/${val('routine-id').trim()}/exercises/${val('routine-ex-id').trim()}`, { method: 'DELETE' }), 'routine-output'));
    $('#routine-reorder').addEventListener('click', () => safeRun(() => {
      const ids = JSON.parse(val('routine-reorder-json') || '[]');
      return Api.request(`/routines/${val('routine-id').trim()}/exercises/reorder`, { method: 'POST', body: { ordered_exercise_ids: ids } });
    }, 'routine-output'));
  }

  function formatDuration(sec) {
    if (sec == null || Number.isNaN(Number(sec))) return '-';
    const s = Number(sec);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const r = s % 60;
    return r ? `${m}m ${r}s` : `${m}m`;
  }

  function formatRepTime(exEntry) {
    const type = exEntry && exEntry.exercise ? exEntry.exercise.exercise_type : null;
    if (type === 'reps') return exEntry.target_reps != null ? `${exEntry.target_reps} reps` : '-';
    if (type === 'timed') return exEntry.target_duration_seconds != null ? formatDuration(exEntry.target_duration_seconds) : '-';
    if (type === 'rep_failure') return 'To failure';
    if (type === 'timed_failure') return 'Timed failure';
    return '-';
  }

  function formatRestTime(sec) {
    if (sec == null || Number.isNaN(Number(sec))) return '-';
    return formatDuration(sec);
  }

  function titleizeToken(value) {
    return String(value || '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, c => c.toUpperCase());
  }

  function formatExerciseType(type) {
    const map = { reps: 'Reps', timed: 'Timed', rep_failure: 'Rep failure', timed_failure: 'Timed failure' };
    return map[type] || titleizeToken(type) || '-';
  }

  function formatPlanDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function formatStatusLabel(status) {
    const map = { draft: 'Draft', active: 'Active', archived: 'Archived' };
    return map[status] || titleizeToken(status) || 'Unknown';
  }

  const planUiState = { plans: [], selectedCode: null, selectedDayIndex: 0 };

  function getPlanKey(plan, idx) {
    return plan && plan.code ? String(plan.code) : `__plan_${idx}`;
  }

  function normalizePlanDays(plan) {
    const days = Array.isArray(plan && plan.days) ? plan.days.slice() : [];
    return days.sort((a, b) => (a.day_number || 0) - (b.day_number || 0));
  }

  function getSelectedPlan() {
    const plans = planUiState.plans;
    if (!Array.isArray(plans) || plans.length === 0) return null;
    const idx = plans.findIndex((p, i) => getPlanKey(p, i) === planUiState.selectedCode);
    return idx >= 0 ? plans[idx] : plans[0];
  }

  function renderPlanExerciseTable(exercises, dayLabelForAria) {
    if (!exercises.length) return '<div class="plan-empty">No exercises in this routine yet.</div>';
    return `
      <div class="plan-exercise-table" role="table" aria-label="Exercises for ${escapeHtml(dayLabelForAria || 'day')}">
        <div class="plan-exercise-row plan-exercise-head" role="row">
          <div role="columnheader">Exercise</div>
          <div role="columnheader">Target</div>
          <div role="columnheader">Sets</div>
          <div role="columnheader">Rest</div>
        </div>
        ${exercises.map(exEntry => {
          const ex = exEntry.exercise || {};
          const exName = ex.name || '(unnamed exercise)';
          const sets = exEntry.sets != null ? String(exEntry.sets) : '-';
          const muscleGroups = Array.isArray(ex.muscle_groups) ? ex.muscle_groups : [];
          const equipment = Array.isArray(ex.equipment_required) ? ex.equipment_required : [];
          const exType = ex.exercise_type || '';
          const scope = ex.library_scope || (ex.is_official ? 'official' : (ex.is_verified === false ? 'personal' : ''));
          const notes = ex.notes ? String(ex.notes) : '';
          const tags = [];
          if (exType) tags.push(`<span class="plan-tag plan-tag-type">${escapeHtml(formatExerciseType(exType))}</span>`);
          if (scope) tags.push(`<span class="plan-tag plan-tag-scope ${escapeHtml(scope)}">${escapeHtml(titleizeToken(scope))}</span>`);
          muscleGroups.forEach(g => tags.push(`<span class="plan-tag">${escapeHtml(titleizeToken(g))}</span>`));
          equipment.forEach(eq => tags.push(`<span class="plan-tag plan-tag-equip">${escapeHtml(titleizeToken(eq))}</span>`));
          return `<div class="plan-exercise-row" role="row">
            <div class="plan-ex-col-name" role="cell">
              <div class="plan-ex-name">${escapeHtml(exName)}</div>
              ${tags.length ? `<div class="plan-tag-row">${tags.join('')}</div>` : ''}
              ${notes ? `<div class="plan-ex-notes">${escapeHtml(notes)}</div>` : ''}
            </div>
            <div role="cell">${escapeHtml(formatRepTime(exEntry))}</div>
            <div role="cell">${escapeHtml(sets)}</div>
            <div role="cell">${escapeHtml(formatRestTime(exEntry.rest_time_seconds))}</div>
          </div>`;
        }).join('')}
      </div>
    `;
  }

  function renderSelectedPlanView() {
    const plan = getSelectedPlan();
    if (!plan) {
      return '<div class="empty-state"><strong>No workout plans to display.</strong><span class="muted small">Create a draft plan, fetch by code, or list plans to see details here.</span></div>';
    }

    const days = normalizePlanDays(plan);
    const selectedDayIndex = Math.min(Math.max(planUiState.selectedDayIndex || 0, 0), Math.max(days.length - 1, 0));
    planUiState.selectedDayIndex = selectedDayIndex;
    const selectedDay = days[selectedDayIndex] || null;

    const code = plan.code || '';
    const name = plan.name || '(unnamed plan)';
    const description = plan.description || '';
    const status = plan.status || '';
    const createdLabel = formatPlanDate(plan.created_at);
    const exerciseCount = days.reduce((sum, day) => sum + ((day.routine && Array.isArray(day.routine.exercises)) ? day.routine.exercises.length : 0), 0);
    const totalSets = days.reduce((sum, day) => {
      const exs = (day.routine && Array.isArray(day.routine.exercises)) ? day.routine.exercises : [];
      return sum + exs.reduce((s, ex) => s + (Number(ex.sets) || 0), 0);
    }, 0);

    const dayTabsHtml = days.length ? `
      <div class="plan-day-tabs" role="tablist" aria-label="Plan days">
        ${days.map((day, idx) => {
          const dayNum = day.day_number != null ? `Day ${day.day_number}` : `Day ${idx + 1}`;
          const label = day.label || '';
          const routineName = day.routine && day.routine.name ? day.routine.name : 'Routine';
          const isActive = idx === selectedDayIndex;
          const tabText = label || routineName || dayNum;
          return `<button type="button" class="plan-day-tab ${isActive ? 'active' : ''}" role="tab" aria-selected="${isActive ? 'true' : 'false'}" data-action="select-day" data-day-index="${idx}">
            <span class="plan-day-tab-top">${escapeHtml(dayNum)}</span>
            <span class="plan-day-tab-sub">${escapeHtml(tabText)}</span>
          </button>`;
        }).join('')}
      </div>
    ` : '<div class="plan-empty">No days or routines assigned to this plan yet.</div>';

    let dayPanelHtml = '';
    if (selectedDay) {
      const routine = selectedDay.routine || {};
      const routineName = routine.name || 'Untitled routine';
      const dayNum = selectedDay.day_number != null ? `Day ${selectedDay.day_number}` : `Day ${selectedDayIndex + 1}`;
      const label = selectedDay.label || '';
      const exercises = Array.isArray(routine.exercises)
        ? routine.exercises.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String((a.exercise && a.exercise.name) || '').localeCompare(String((b.exercise && b.exercise.name) || '')))
        : [];
      dayPanelHtml = `
        <div class="plan-day-panel" role="tabpanel">
          <div class="plan-day-panel-header">
            <div class="plan-day-title-row">
              <span class="plan-day-pill">${escapeHtml(dayNum)}</span>
              ${label ? `<span class="plan-day-label">${escapeHtml(label)}</span>` : ''}
            </div>
            <div class="plan-day-meta">
              <span class="plan-routine-name">${escapeHtml(routineName)}</span>
              <span class="plan-day-count">${exercises.length} exercise${exercises.length === 1 ? '' : 's'}</span>
            </div>
          </div>
          <div class="plan-routine-body">
            ${renderPlanExerciseTable(exercises, `${dayNum} ${label}`.trim())}
          </div>
        </div>`;
    }

    return `
      <article class="plan-card plan-collapsible">
        <header class="plan-summary">
          <div class="plan-summary-main">
            <div class="plan-title-row">
              ${code ? `<span class="mono plan-code">@${escapeHtml(code)}</span>` : '<span class="mono plan-code">no-code</span>'}
              ${status ? `<span class="plan-status-badge ${escapeHtml(status)}">${escapeHtml(formatStatusLabel(status))}</span>` : ''}
            </div>
            <h3 class="plan-name">${escapeHtml(name)}</h3>
            ${description ? `<p class="plan-description">${escapeHtml(description)}</p>` : ''}
          </div>
          <div class="plan-meta-grid" aria-label="Plan summary">
            <div class="plan-meta-item"><span class="plan-meta-label">Days</span><span class="plan-meta-value">${days.length}</span></div>
            <div class="plan-meta-item"><span class="plan-meta-label">Exercises</span><span class="plan-meta-value">${exerciseCount}</span></div>
            <div class="plan-meta-item"><span class="plan-meta-label">Total sets</span><span class="plan-meta-value">${totalSets}</span></div>
            ${createdLabel ? `<div class="plan-meta-item"><span class="plan-meta-label">Created</span><span class="plan-meta-value">${escapeHtml(createdLabel)}</span></div>` : ''}
          </div>
        </header>
        <div class="plan-body">
          <div class="plan-section-label">Days & routines</div>
          ${dayTabsHtml}
          ${dayPanelHtml}
        </div>
      </article>`;
  }

  function renderWorkoutPlanResults(data) {
    const container = document.getElementById('plan-results');
    if (!container) return;
    if (data == null) {
      planUiState.plans = [];
      planUiState.selectedCode = null;
      planUiState.selectedDayIndex = 0;
      container.innerHTML = '';
      return;
    }
    const plans = Array.isArray(data) ? data : [data];
    const validPlans = plans.filter(p => p && typeof p === 'object' && (p.code || p.name || Array.isArray(p.days)));
    if (validPlans.length === 0) {
      planUiState.plans = [];
      planUiState.selectedCode = null;
      planUiState.selectedDayIndex = 0;
      container.innerHTML = '<div class="empty-state"><strong>No workout plans to display.</strong><span class="muted small">Create a draft plan, fetch by code, or list plans to see details here.</span></div>';
      return;
    }

    planUiState.plans = validPlans;
    const keys = validPlans.map((p, i) => getPlanKey(p, i));
    if (!planUiState.selectedCode || !keys.includes(planUiState.selectedCode)) {
      planUiState.selectedCode = keys[0];
      planUiState.selectedDayIndex = 0;
    }

    const pickerHtml = validPlans.length > 1 ? `
      <div class="plan-picker" aria-label="Select a workout plan">
        <div class="plan-picker-label">Plans</div>
        <div class="plan-picker-list">
          ${validPlans.map((plan, idx) => {
            const key = getPlanKey(plan, idx);
            const code = plan.code || 'no-code';
            const name = plan.name || '(unnamed plan)';
            const status = plan.status || '';
            const isActive = key === planUiState.selectedCode;
            return `<button type="button" class="plan-pick ${isActive ? 'active' : ''}" data-action="select-plan" data-plan-code="${escapeHtml(key)}" aria-pressed="${isActive ? 'true' : 'false'}">
              <span class="plan-pick-code mono">${escapeHtml(code === 'no-code' ? code : '@' + code)}</span>
              <span class="plan-pick-name">${escapeHtml(name)}</span>
              ${status ? `<span class="plan-status-badge ${escapeHtml(status)}">${escapeHtml(formatStatusLabel(status))}</span>` : ''}
            </button>`;
          }).join('')}
        </div>
      </div>
    ` : '';

    container.innerHTML = `${pickerHtml}${renderSelectedPlanView()}`;
  }
  function initPlans() {
    const planResultsEl = document.getElementById('plan-results');
    if (planResultsEl) {
      planResultsEl.addEventListener('click', (e) => {
        const planBtn = e.target.closest('[data-action="select-plan"]');
        if (planBtn) {
          const code = planBtn.getAttribute('data-plan-code');
          if (code && code !== planUiState.selectedCode) {
            planUiState.selectedCode = code;
            planUiState.selectedDayIndex = 0;
            renderWorkoutPlanResults(planUiState.plans);
          }
          return;
        }
        const dayBtn = e.target.closest('[data-action="select-day"]');
        if (dayBtn) {
          const idx = Number(dayBtn.getAttribute('data-day-index'));
          if (!Number.isNaN(idx) && idx !== planUiState.selectedDayIndex) {
            planUiState.selectedDayIndex = idx;
            renderWorkoutPlanResults(planUiState.plans);
          }
        }
      });
    }

    const isPlanLike = (res) => res && typeof res === 'object' && !Array.isArray(res) && (Array.isArray(res.days) || (res.code && res.status));
    const renderIfPlanData = (res) => {
      if (Array.isArray(res)) renderWorkoutPlanResults(res);
      else if (isPlanLike(res)) renderWorkoutPlanResults(res);
    };

    const withPlanHint = async (fn, opts = {}) => {
      clearGlobalError();
      try {
        const res = await fn();
        setOutput('plan-output', res);
        if (opts.renderPlan) {
          if (opts.refetchCode) {
            try {
              const plan = await Api.request(`/workout-plans/${opts.refetchCode}`);
              renderWorkoutPlanResults(plan);
            } catch (_) { renderIfPlanData(res); }
          } else {
            renderIfPlanData(res);
          }
        } else if (opts.clearPlanResults) {
          renderWorkoutPlanResults(null);
        }
        return res;
      } catch (e) {
        let msg = formatError(e);
        const em = (e && (e.message || '')) + '';
        if (e && e.code === 'INVALID_PLAN_STATUS') {
          if (/Cannot activate plan/i.test(em)) {
            msg += '\n\nHint: Activation requires >= 1 plan day and every day must reference a routine with >= 1 exercise.';
          } else if (/Cannot modify an active plan directly/i.test(em)) {
            msg += '\n\nHint: Clone the plan first, then edit the draft clone.';
          } else if (/Only draft plans can be deleted/i.test(em)) {
            msg += '\n\nHint: Active/archived plans cannot be deleted by API; archive or keep them for history.';
          } else if (/Invalid plan status transition/i.test(em)) {
            msg += '\n\nHint: Allowed transitions: draft->active, draft->archived, active->archived, archived->active.';
          }
        }
        setOutput('plan-output', msg);
        showError(e);
        throw e;
      }
    };

    $('#plan-list').addEventListener('click', () => safeRun(async () => {
      const res = await Api.request('/workout-plans', { query: { status: strOrNull('plan-status-filter') } });
      renderWorkoutPlanResults(res);
      return res;
    }, 'plan-output'));
    $('#plan-codes').addEventListener('click', () => safeRun(() => Api.request('/workout-plans/codes'), 'plan-output'));
    $('#plan-create').addEventListener('click', () => safeRun(async () => {
      const res = await Api.request('/workout-plans', { method: 'POST', body: { name: val('plan-name').trim(), description: strOrNull('plan-desc') } });
      if (res && res.code) $('#plan-code').value = res.code;
      renderIfPlanData(res);
      await refreshChatCodes();
      return res;
    }, 'plan-output'));
    $('#plan-get').addEventListener('click', () => safeRun(async () => {
      const res = await Api.request(`/workout-plans/${val('plan-code').trim()}`);
      renderWorkoutPlanResults(res);
      return res;
    }, 'plan-output'));
    $('#plan-clone').addEventListener('click', () => safeRun(async () => {
      const res = await Api.request(`/workout-plans/${val('plan-code').trim()}/clone`, { method: 'POST' });
      if (res && res.new_code) {
        $('#compare-b').value = res.new_code;
        $('#plan-code').value = res.new_code;
        try {
          const plan = await Api.request(`/workout-plans/${res.new_code}`);
          renderWorkoutPlanResults(plan);
        } catch (_) {}
      }
      await refreshChatCodes();
      return res;
    }, 'plan-output'));
    $('#plan-activate').addEventListener('click', () => withPlanHint(async () => {
      const code = val('plan-code').trim();
      const res = await Api.request(`/workout-plans/${code}`, { method: 'PATCH', body: { status: 'active' } });
      await refreshChatCodes();
      return res;
    }, { renderPlan: true }));
    $('#plan-delete').addEventListener('click', () => withPlanHint(async () => {
      const res = await Api.request(`/workout-plans/${val('plan-code').trim()}`, { method: 'DELETE' });
      await refreshChatCodes();
      return res;
    }, { clearPlanResults: true }));
    $('#plan-patch').addEventListener('click', () => withPlanHint(async () => {
      const body = JSON.parse(val('plan-patch-json') || '{}');
      const res = await Api.request(`/workout-plans/${val('plan-code').trim()}`, { method: 'PATCH', body });
      await refreshChatCodes();
      return res;
    }, { renderPlan: true }));
    $('#plan-add-day').addEventListener('click', () => withPlanHint(() => {
      const code = val('plan-code').trim();
      return Api.request(`/workout-plans/${code}/days`, { method: 'POST', body: {
        day_number: Number(val('plan-day-num')), label: val('plan-day-label').trim(), routine_id: val('plan-day-routine').trim()
      }});
    }, { renderPlan: true, refetchCode: val('plan-code').trim() }));
    $('#plan-patch-day').addEventListener('click', () => withPlanHint(() => {
      const code = val('plan-code').trim();
      const body = {}; const label = val('plan-day-label').trim(); if (label) body.label = label; const rid = val('plan-day-routine').trim(); if (rid) body.routine_id = rid;
      return Api.request(`/workout-plans/${code}/days/${val('plan-day-num')}`, { method: 'PATCH', body });
    }, { renderPlan: true, refetchCode: val('plan-code').trim() }));
    $('#plan-remove-day').addEventListener('click', () => withPlanHint(() => {
      const code = val('plan-code').trim();
      return Api.request(`/workout-plans/${code}/days/${val('plan-day-num')}`, { method: 'DELETE' });
    }, { renderPlan: true, refetchCode: val('plan-code').trim() }));
    $('#plan-compare').addEventListener('click', async () => {
      const out = $('#plan-compare-output'); out.innerHTML = '';
      await safeRun(async () => {
        const a = await Api.request(`/workout-plans/${val('compare-a').trim()}`);
        const b = await Api.request(`/workout-plans/${val('compare-b').trim()}`);
        out.innerHTML = `
          <div class="card"><h4>Original: ${escapeHtml(a.code)} (id ${escapeHtml(a.id)})</h4><pre class="output">${escapeHtml(JSON.stringify(a, null, 2))}</pre></div>
          <div class="card"><h4>Clone: ${escapeHtml(b.code)} (id ${escapeHtml(b.id)})</h4><pre class="output">${escapeHtml(JSON.stringify(b, null, 2))}</pre></div>`;
        return { note: 'Deep copy should produce different plan/day/routine/routine-exercise IDs while original remains unchanged.' };
      }, 'plan-output');
    });
  }

  function initSessions() {
    const withSessionHint = async (fn) => {
      clearGlobalError();
      try {
        const res = await fn();
        setOutput('session-output', res);
        return res;
      } catch (e) {
        let msg = formatError(e);
        const em = (e && (e.message || '')) + '';
        if (e && e.code === 'VALIDATION_ERROR') {
          if (/actual_reps is required|actual_duration_seconds is required/i.test(em)) {
            msg += '\n\nHint: Set fields must match exercise type (reps/rep_failure -> actual_reps only; timed/timed_failure -> actual_duration_seconds only).';
          } else if (/must be null for/i.test(em)) {
            msg += '\n\nHint: Provide only the actual field valid for the exercise type (clear the other actual field).';
          } else if (/Exercise is not part of the session routine/i.test(em)) {
            msg += '\n\nHint: Log sets only for exercises included in the active session routine.';
          } else if (/Can only log sets for an active session/i.test(em)) {
            msg += '\n\nHint: Start or resume an active session before logging sets.';
          }
        }
        setOutput('session-output', msg);
        showError(e);
        throw e;
      }
    };

    $('#session-start').addEventListener('click', () => safeRun(async () => {
      const res = await Api.request('/sessions', { method: 'POST', body: { plan_id: val('session-plan-id').trim(), routine_id: val('session-routine-id').trim() } });
      if (res && res.id) $('#session-id').value = res.id; return res;
    }, 'session-output'));
    $('#session-active').addEventListener('click', () => safeRun(async () => {
      const res = await Api.request('/sessions/active'); if (res && res.id) $('#session-id').value = res.id; return res;
    }, 'session-output'));
    $('#session-list').addEventListener('click', () => safeRun(() => Api.request('/sessions', { query: { page: 1, page_size: 20 } }), 'session-output'));
    $('#session-get').addEventListener('click', () => safeRun(() => Api.request(`/sessions/${val('session-id').trim()}`), 'session-output'));
    $('#session-log-set').addEventListener('click', () => withSessionHint(() => Api.request(`/sessions/${val('session-id').trim()}/sets`, { method: 'POST', body: {
      exercise_id: val('set-ex-id').trim(), set_number: Number(val('set-number')),
      actual_reps: numOrNull('set-reps'), actual_duration_seconds: numOrNull('set-dur'), actual_weight: numOrNull('set-weight')
    }})));
    $('#session-complete').addEventListener('click', () => safeRun(() => Api.request(`/sessions/${val('session-id').trim()}`, { method: 'PATCH', body: { status: 'completed' } }), 'session-output'));
    $('#session-abandon').addEventListener('click', () => safeRun(() => Api.request(`/sessions/${val('session-id').trim()}`, { method: 'PATCH', body: { status: 'abandoned' } }), 'session-output'));
  }

  function initNutrition() {
    $('#nut-list').addEventListener('click', () => safeRun(() => Api.request('/nutrition', { query: { start_date: strOrNull('nut-start'), end_date: strOrNull('nut-end'), page: 1, page_size: 20 } }), 'nut-output'));
    $('#nut-summary').addEventListener('click', () => safeRun(() => Api.request('/nutrition/summary', { query: { date: val('nut-summary-date') } }), 'nut-output'));
    $('#nut-create').addEventListener('click', () => safeRun(async () => {
      const body = { meal_name: val('nut-name').trim(), meal_type: val('nut-type'), calories: Number(val('nut-cal')), protein_g: Number(val('nut-p')), carbs_g: Number(val('nut-c')), fats_g: Number(val('nut-f')), is_estimated: $('#nut-est').checked, timestamp: strOrNull('nut-ts'), notes: strOrNull('nut-notes') };
      const res = await Api.request('/nutrition', { method: 'POST', body }); if (res && res.id) $('#nut-id').value = res.id; return res;
    }, 'nut-output'));
    $('#nut-patch').addEventListener('click', () => safeRun(() => Api.request(`/nutrition/${val('nut-id').trim()}`, { method: 'PATCH', body: JSON.parse(val('nut-patch-json') || '{}') }), 'nut-output'));
    $('#nut-delete').addEventListener('click', () => safeRun(() => Api.request(`/nutrition/${val('nut-id').trim()}`, { method: 'DELETE' }), 'nut-output'));
  }

  function unitForMeasurementMetric(metric) {
    if (metric === 'weight') return 'kg';
    if (metric === 'body_fat') return '%';
    return 'cm';
  }

  function initMeasurements() {
    const syncUnit = () => { $('#meas-unit').value = unitForMeasurementMetric(val('meas-metric')); };
    $('#meas-metric').addEventListener('change', syncUnit);
    syncUnit();
    $('#meas-list').addEventListener('click', () => safeRun(() => Api.request('/measurements', { query: { metric: strOrNull('meas-metric-filter'), start_date: strOrNull('meas-start'), end_date: strOrNull('meas-end'), page: 1, page_size: 50 } }), 'meas-output'));
    $('#meas-create').addEventListener('click', () => safeRun(async () => {
      const metric = val('meas-metric');
      const body = { metric, value: Number(val('meas-value')), unit: (val('meas-unit').trim() || unitForMeasurementMetric(metric)), logged_at: strOrNull('meas-ts') };
      const res = await Api.request('/measurements', { method: 'POST', body });
      if (res && res.id) $('#meas-id').value = res.id; return res;
    }, 'meas-output'));
    $('#meas-delete').addEventListener('click', () => safeRun(() => Api.request(`/measurements/${val('meas-id').trim()}`, { method: 'DELETE' }), 'meas-output'));
  }

  function initGoals() {
    const applyGoalTypeUi = () => {
      const t = val('goal-type');
      const hints = {
        weight: 'weight: target_value in kg. No body_part/exercise/consistency/protein fields.',
        strength: 'strength: requires exercise_name and target_reps. target_value is target weight lifted (kg).',
        consistency: 'consistency: requires target_workouts_per_week (1-14). target_value required by schema.',
        body_measure: 'body_measure: requires body_part (waist,chest,arms,body_fat,legs,calves,forearms). target_value in metric unit.',
        nutrition: 'nutrition: requires protein_target_g (>=0). target_value is daily calorie target (spec semantics).',
      };
      $('#goal-hints').textContent = hints[t] || $('#goal-hints').textContent;
      // clear irrelevant fields to help strict v3 validation
      if (t !== 'strength') { $('#goal-ex-name').value = ''; $('#goal-reps').value = ''; }
      if (t !== 'body_measure') { $('#goal-body-part').value = ''; }
      if (t !== 'consistency') { $('#goal-per-week').value = ''; }
      if (t !== 'nutrition') { $('#goal-protein').value = ''; }
    };
    $('#goal-type').addEventListener('change', applyGoalTypeUi);
    applyGoalTypeUi();

    $('#goal-list').addEventListener('click', () => safeRun(() => Api.request('/goals', { query: { status: strOrNull('goal-status-filter'), page: 1, page_size: 20 } }), 'goal-output'));
    $('#goal-create').addEventListener('click', () => safeRun(async () => {
      const goalType = val('goal-type');
      const body = {
        goal_type: goalType,
        target_value: Number(val('goal-target')),
        deadline: strOrNull('goal-deadline'),
        exercise_name: (goalType === 'strength') ? strOrNull('goal-ex-name') : null,
        target_reps: (goalType === 'strength') ? numOrNull('goal-reps') : null,
        body_part: (goalType === 'body_measure') ? strOrNull('goal-body-part') : null,
        target_workouts_per_week: (goalType === 'consistency') ? numOrNull('goal-per-week') : null,
        protein_target_g: (goalType === 'nutrition') ? numOrNull('goal-protein') : null,
        notes: strOrNull('goal-notes'),
      };
      const res = await Api.request('/goals', { method: 'POST', body }); if (res && res.id) $('#goal-id').value = res.id; return res;
    }, 'goal-output'));
    $('#goal-patch').addEventListener('click', () => safeRun(() => Api.request(`/goals/${val('goal-id').trim()}`, { method: 'PATCH', body: JSON.parse(val('goal-patch-json') || '{}') }), 'goal-output'));
    $('#goal-delete').addEventListener('click', () => safeRun(() => Api.request(`/goals/${val('goal-id').trim()}`, { method: 'DELETE' }), 'goal-output'));
  }

  function renderDraftCard(draft) {
    if (!draft) return '';
    const code = draft.code || (draft.data && draft.data.code) || '';
    const type = draft.type || 'draft';
    const raw = JSON.stringify(draft, null, 2);
    return `<div class="draft-card" data-draft-code="${escapeHtml(code)}">
      <h4>Draft: ${escapeHtml(type)} ${code ? `<span class="mono">@${escapeHtml(code)}</span>` : ''}</h4>
      <div class="row wrap">
        ${code ? `<button data-action="view-plan" data-code="${escapeHtml(code)}">View/fetch plan</button>
        <button data-action="activate-plan" data-code="${escapeHtml(code)}" class="secondary">Activate draft</button>
        <button data-action="discard-plan" data-code="${escapeHtml(code)}" class="danger">Discard draft</button>` : ''}
      </div>
      <details><summary>Raw draft JSON</summary><pre class="output small">${escapeHtml(raw)}</pre></details>
    </div>`;
  }

  function isFieldVisible(field, values) {
    const cond = field && field.visible_if;
    if (!cond || typeof cond !== 'object') return true;
    const dep = cond.field;
    if (!dep) return true;
    const depVal = values ? values[dep] : undefined;
    if (Object.prototype.hasOwnProperty.call(cond, 'equals')) return String(depVal) === String(cond.equals);
    if (Array.isArray(cond.in)) return cond.in.map(String).includes(String(depVal));
    return true;
  }

  function clearFieldValue(formEl, field) {
    const name = field.name;
    const type = field.field_type || 'text';
    if (type === 'multiselect' || type === 'checkbox') {
      formEl.querySelectorAll(`input[type="checkbox"][name="${CSS.escape(name)}"]`).forEach(i => { i.checked = false; });
    } else if (type === 'radio') {
      formEl.querySelectorAll(`input[type="radio"][name="${CSS.escape(name)}"]`).forEach(i => { i.checked = false; });
    } else {
      const el = formEl.querySelector(`[name="${CSS.escape(name)}"]`);
      if (el) el.value = '';
    }
  }

  function syncFormVisibility(formEl, payload) {
    if (!formEl || !payload) return;
    const values = collectFormValues(formEl, payload, { includeHidden: true });
    const fields = Array.isArray(payload.fields) ? payload.fields : [];
    for (const field of fields) {
      const visible = isFieldVisible(field, values);
      const nodes = formEl.querySelectorAll(`[data-field-name="${CSS.escape(field.name)}"]`);
      nodes.forEach(node => {
        const wasHidden = node.classList.contains('hidden');
        node.classList.toggle('hidden', !visible);
        node.querySelectorAll('input,select,textarea').forEach(inp => { inp.disabled = !visible; });
        if (!visible && !wasHidden) clearFieldValue(formEl, field);
      });
    }
  }

  function renderFormField(field, prefill) {
    const name = escapeHtml(field.name || '');
    const label = escapeHtml(field.label || field.name || '');
    const type = field.field_type || 'text';
    const req = field.required ? 'required' : '';
    const help = field.help_text ? `<div class="muted small">${escapeHtml(field.help_text)}</div>` : '';
    const val = (prefill && prefill[field.name] !== undefined && prefill[field.name] !== null) ? prefill[field.name] : (field.default !== undefined ? field.default : '');
    const ph = field.placeholder ? `placeholder="${escapeHtml(field.placeholder)}"` : '';
    const visAttr = field.visible_if ? ` data-visible-if="${escapeHtml(JSON.stringify(field.visible_if))}"` : '';
    const fieldAttr = ` data-field-name="${name}"${visAttr}`;
    if (type === 'textarea') {
      return `<label class="form-field"${fieldAttr}><span>${label}${field.required ? ' *' : ''}</span><textarea name="${name}" ${req} ${ph}>${escapeHtml(String(val ?? ''))}</textarea>${help}</label>`;
    }
    if (type === 'select' || type === 'radio') {
      const opts = Array.isArray(field.options) ? field.options : [];
      if (type === 'radio') {
        const radios = opts.map(o => {
          const ov = typeof o === 'string' ? o : o.value;
          const ol = typeof o === 'string' ? o : (o.label ?? o.value);
          const checked = String(val) === String(ov) ? 'checked' : '';
          return `<label class="check"><input type="radio" name="${name}" value="${escapeHtml(String(ov))}" ${checked} ${req}/> ${escapeHtml(String(ol))}</label>`;
        }).join('');
        return `<fieldset class="form-field"${fieldAttr}><legend>${label}${field.required ? ' *' : ''}</legend><div class="checks">${radios}</div>${help}</fieldset>`;
      }
      const optionsHtml = `<option value="">Select...</option>` + opts.map(o => {
        const ov = typeof o === 'string' ? o : o.value;
        const ol = typeof o === 'string' ? o : (o.label ?? o.value);
        const sel = String(val) === String(ov) ? 'selected' : '';
        return `<option value="${escapeHtml(String(ov))}" ${sel}>${escapeHtml(String(ol))}</option>`;
      }).join('');
      return `<label class="form-field"${fieldAttr}><span>${label}${field.required ? ' *' : ''}</span><select name="${name}" ${req}>${optionsHtml}</select>${help}</label>`;
    }
    if (type === 'multiselect') {
      const opts = Array.isArray(field.options) ? field.options : [];
      const selected = Array.isArray(val) ? val.map(String) : [];
      const checks = opts.map(o => {
        const ov = typeof o === 'string' ? o : o.value;
        const ol = typeof o === 'string' ? o : (o.label ?? o.value);
        const checked = selected.includes(String(ov)) ? 'checked' : '';
        return `<label class="check"><input type="checkbox" name="${name}" value="${escapeHtml(String(ov))}" ${checked}/> ${escapeHtml(String(ol))}</label>`;
      }).join('');
      return `<fieldset class="form-field"${fieldAttr}><legend>${label}${field.required ? ' *' : ''}</legend><div class="checks" data-multiselect="${name}">${checks}</div>${help}</fieldset>`;
    }
    if (type === 'checkbox') {
      const opts = Array.isArray(field.options) ? field.options : [{ value: 'true', label }];
      const selected = Array.isArray(val) ? val.map(String) : (val ? [String(val)] : []);
      const checks = opts.map(o => {
        const ov = typeof o === 'string' ? o : o.value;
        const ol = typeof o === 'string' ? o : (o.label ?? o.value);
        const checked = selected.includes(String(ov)) ? 'checked' : '';
        return `<label class="check"><input type="checkbox" name="${name}" value="${escapeHtml(String(ov))}" ${checked}/> ${escapeHtml(String(ol))}</label>`;
      }).join('');
      return `<fieldset class="form-field"${fieldAttr}><legend>${label}${field.required ? ' *' : ''}</legend><div class="checks">${checks}</div>${help}</fieldset>`;
    }
    const attrs = [];
    if (type === 'number') {
      if (field.min !== undefined && field.min !== null) attrs.push(`min="${escapeHtml(String(field.min))}"`);
      if (field.max !== undefined && field.max !== null) attrs.push(`max="${escapeHtml(String(field.max))}"`);
      if (field.step !== undefined && field.step !== null) attrs.push(`step="${escapeHtml(String(field.step))}"`);
    }
    const knownTypes = new Set(['text','textarea','number','select','radio','multiselect','checkbox','date','email']);
    const unknownTypeWarning = !knownTypes.has(type)
      ? `<div class="field-warning small" style="color:#b45309">Warning: unsupported field type "${escapeHtml(type)}" - rendered as text. Please use a typed form template.</div>`
      : '';
    const inputType = ['number','date','text','email'].includes(type) ? type : 'text';
    return `<label class="form-field"${fieldAttr}><span>${label}${field.required ? ' *' : ''}</span><input type="${inputType}" name="${name}" value="${escapeHtml(String(val ?? ''))}" ${req} ${ph} ${attrs.join(' ')}/>${help}${unknownTypeWarning}</label>`;
  }

  function collectFormValues(formEl, payload, opts = {}) {
    const includeHidden = !!opts.includeHidden;
    const values = {};
    const fields = Array.isArray(payload.fields) ? payload.fields : [];
    for (const field of fields) {
      const name = field.name;
      const type = field.field_type || 'text';
      const container = formEl.querySelector(`[data-field-name="${CSS.escape(name)}"]`);
      const hidden = container ? container.classList.contains('hidden') : false;
      if (!includeHidden && hidden) {
        continue;
      }
      if (type === 'multiselect') {
        values[name] = Array.from(formEl.querySelectorAll(`input[type="checkbox"][name="${CSS.escape(name)}"]:checked`)).map(i => i.value);
      } else if (type === 'checkbox') {
        const checked = Array.from(formEl.querySelectorAll(`input[type="checkbox"][name="${CSS.escape(name)}"]:checked`)).map(i => i.value);
        // single acknowledgement checkbox -> boolean/string convenience
        if ((field.options || []).length <= 1) values[name] = checked.length > 0;
        else values[name] = checked;
      } else if (type === 'radio') {
        const checked = formEl.querySelector(`input[type="radio"][name="${CSS.escape(name)}"]:checked`);
        values[name] = checked ? checked.value : null;
      } else if (type === 'number') {
        const el = formEl.querySelector(`[name="${CSS.escape(name)}"]`);
        const raw = el ? el.value.trim() : '';
        if (raw === '') values[name] = null;
        else {
          const n = Number(raw);
          values[name] = Number.isFinite(n) ? n : raw;
        }
      } else {
        const el = formEl.querySelector(`[name="${CSS.escape(name)}"]`);
        const raw = el ? el.value : '';
        values[name] = raw === '' ? null : raw;
      }
    }
    return values;
  }

  function validateFormValues(payload, values) {
    const errors = [];
    const fields = Array.isArray(payload.fields) ? payload.fields : [];
    const visibleValues = Object.assign({}, values);
    for (const field of fields) {
      const name = field.name;
      const label = field.label || name;
      const type = field.field_type || 'text';
      const required = !!field.required;
      if (!isFieldVisible(field, visibleValues)) continue;
      const val = values[name];
      const isBlank = val === null || val === undefined || val === '' || (Array.isArray(val) && val.length === 0);
      if (isBlank) {
        if (required) errors.push(`${label} is required`);
        continue;
      }
      if (type === 'number') {
        const n = Number(val);
        if (!Number.isFinite(n)) { errors.push(`${label} must be a number`); continue; }
        if (field.min !== undefined && field.min !== null && n < Number(field.min)) errors.push(`${label} must be >= ${field.min}`);
        if (field.max !== undefined && field.max !== null && n > Number(field.max)) errors.push(`${label} must be <= ${field.max}`);
        if (field.step !== undefined && field.step !== null && Number(field.step) >= 1 && Number.isInteger(Number(field.step)) && !Number.isInteger(n)) errors.push(`${label} must be a whole number`);
      } else if (type === 'select' || type === 'radio') {
        const opts = (field.options || []).map(o => String(typeof o === 'string' ? o : o.value));
        if (opts.length && !opts.includes(String(val))) errors.push(`${label} has an invalid value`);
      } else if (type === 'multiselect' || type === 'checkbox') {
        const opts = (field.options || []).map(o => String(typeof o === 'string' ? o : o.value));
        const isSingleCheckbox = type === 'checkbox' && (field.options || []).length <= 1;
        if (isSingleCheckbox) {
          if (required && val !== true) errors.push(`${label} is required`);
        } else {
          const arr = Array.isArray(val) ? val.map(String) : [String(val)];
          const invalid = arr.filter(v => opts.length && !opts.includes(v));
          if (invalid.length) errors.push(`${label} has invalid value(s): ${invalid.join(', ')}`);
        }
      } else if (type === 'date') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(val))) errors.push(`${label} must be a valid date (YYYY-MM-DD)`);
      }
    }
    return errors;
  }

  function renderFormCard(formPayload) {
    if (!formPayload) return '';
    const payload = formPayload;
    const prefill = payload.prefill || {};
    const fieldsHtml = (Array.isArray(payload.fields) ? payload.fields : []).map(f => renderFormField(f, prefill)).join('');
    const raw = JSON.stringify(payload, null, 2);
    const formId = escapeHtml(payload.form_id || '');
    return `<div class="form-card" data-form-id="${formId}">
      <h4>${escapeHtml(payload.title || 'Form')}</h4>
      ${payload.description ? `<div class="muted small form-desc">${escapeHtml(payload.description)}</div>` : ''}
      <form class="chat-form" data-form-payload="${escapeHtml(raw)}">
        ${fieldsHtml}
        <div class="row wrap">
          <button type="submit" class="form-submit">${escapeHtml(payload.submit_label || 'Submit')}</button>
          <span class="muted small form-status"></span>
        </div>
      </form>
      <details><summary>Raw form JSON</summary><pre class="output small">${escapeHtml(raw)}</pre></details>
    </div>`;
  }

  function initChatForms(container) {
    if (!container) return;
    container.querySelectorAll('.chat-form').forEach(formEl => {
      let payload;
      try { payload = JSON.parse(formEl.dataset.formPayload || '{}'); } catch (_) { payload = {}; }
      syncFormVisibility(formEl, payload);
      if (formEl.dataset.visBound === '1') return;
      formEl.dataset.visBound = '1';
      const handler = () => {
        let p;
        try { p = JSON.parse(formEl.dataset.formPayload || '{}'); } catch (_) { p = {}; }
        syncFormVisibility(formEl, p);
      };
      formEl.addEventListener('change', handler);
      formEl.addEventListener('input', handler);
    });
  }

  function appendTranscriptMessage(role, content, draft = null, meta = '', formPayload = null, formSubmission = null) {
    const t = $('#chat-transcript');
    const div = document.createElement('div');
    div.className = `msg ${role}`;
    div.innerHTML = `<div class="role">${escapeHtml(role)} ${meta ? `<span class="muted">(${escapeHtml(meta)})</span>` : ''}</div><div class="content"></div><div class="submission-slot"></div><div class="draft-slot"></div><div class="form-slot"></div>`;
    div.querySelector('.content').textContent = content || '';
    if (formSubmission) div.querySelector('.submission-slot').innerHTML = renderFormSubmissionCard(formSubmission);
    if (draft) div.querySelector('.draft-slot').innerHTML = renderDraftCard(draft);
    if (formPayload) div.querySelector('.form-slot').innerHTML = renderFormCard(formPayload);
    initChatForms(div);
    t.appendChild(div);
    t.scrollTop = t.scrollHeight;
    return div;
  }

  async function refreshChatCodes() {
    const sel = $('#chat-code-select'); if (!sel) return;
    try {
      const codes = await Api.request('/workout-plans/codes');
      const cur = sel.value;
      sel.innerHTML = '<option value="">Insert @code…</option>' + (Array.isArray(codes) ? codes.map(c => `<option value="${escapeHtml(c.code)}">@${escapeHtml(c.code)} — ${escapeHtml(c.name || '')} (${escapeHtml(c.status || '')})</option>`).join('') : '');
      if (cur) sel.value = cur;
      return codes;
    } catch (_) { return null; }
  }

  async function refreshChatOnboardingHint() {
    const el = $('#chat-onboarding-hint');
    if (!el) return;
    if (!Api.getToken()) { el.className = 'hint-banner hidden'; el.innerHTML = ''; return; }
    try {
      let latest = null;
      try { latest = await Api.request('/assessments/latest'); } catch (e) { if (e && e.status !== 404) throw e; }
      let goals = [];
      try { const gr = await Api.request('/goals', { query: { status: 'active' } }); goals = Array.isArray(gr?.data) ? gr.data : (Array.isArray(gr) ? gr : []); } catch (_) {}

      const hints = [];
      let assessmentAgeDays = null;
      if (!latest) {
        hints.push({
          kind: 'assessment',
          text: 'No assessment found. Start with the guided onboarding assessment in chat, or use the Manual Assessment tab.',
          actionMsg: 'Start my onboarding assessment',
          actionLabel: 'Start assessment',
        });
      } else {
        const created = latest.created_at ? new Date(latest.created_at) : null;
        assessmentAgeDays = created ? Math.floor((Date.now() - created.getTime()) / 86400000) : null;
        if (assessmentAgeDays !== null && assessmentAgeDays >= 30) {
          hints.push({
            kind: 'reassessment',
            text: `Your latest assessment is ${assessmentAgeDays} days old. A reassessment check-in can keep your plan aligned with your current progress.`,
            actionMsg: 'I need a reassessment check-in',
            actionLabel: 'Start reassessment check-in',
          });
        }
      }
      if (latest && goals.length === 0) {
        hints.push({
          kind: 'goal',
          text: 'No active goal found. Set a simple first goal to personalize your plan.',
          actionMsg: 'Help me set a simple first goal',
          actionLabel: 'Set first goal',
        });
      }

      if (!hints.length) { el.className = 'hint-banner hidden'; el.innerHTML = ''; return; }
      const signature = hints.map(h => h.kind).join('|') + `|${assessmentAgeDays ?? 'na'}|g${goals.length}`;
      const dismissKey = `vytal_hint_dismissed:${signature}`;
      if (sessionStorage.getItem(dismissKey) === '1') { el.className = 'hint-banner hidden'; el.innerHTML = ''; return; }

      const hasReassessment = hints.some(h => h.kind === 'reassessment');
      el.className = `hint-banner${hasReassessment ? ' reassessment' : ''}`;
      el.innerHTML = '';

      const row = document.createElement('div');
      row.className = 'hint-row';
      const body = document.createElement('div');
      body.className = 'hint-body';
      const text = document.createElement('div');
      text.textContent = hints.map(h => h.text).join(' ');
      body.appendChild(text);

      const actions = document.createElement('div');
      actions.className = 'hint-actions';
      hints.forEach(h => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = h.kind === 'reassessment' ? '' : 'secondary';
        btn.textContent = h.actionLabel || 'Do it in chat';
        btn.addEventListener('click', () => {
          const msgInput = $('#chat-message');
          if (msgInput) msgInput.value = h.actionMsg;
          $('#chat-send')?.click();
        });
        actions.appendChild(btn);
      });
      body.appendChild(actions);

      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'hint-dismiss';
      dismiss.setAttribute('aria-label', 'Dismiss suggestion');
      dismiss.title = 'Dismiss';
      dismiss.textContent = '×';
      dismiss.addEventListener('click', () => {
        try { sessionStorage.setItem(dismissKey, '1'); } catch (_) {}
        el.className = 'hint-banner hidden';
        el.innerHTML = '';
      });

      row.appendChild(body);
      row.appendChild(dismiss);
      el.appendChild(row);
    } catch (_) {
      // non-blocking hint
    }
  }

  function initChat() {
    $('#chat-load-codes').addEventListener('click', () => safeRun(refreshChatCodes, 'chat-debug'));
    $('#chat-insert-code').addEventListener('click', () => {
      const code = $('#chat-code-select').value; if (!code) return;
      const ta = $('#chat-message'); const insert = `@${code} `;
      const start = ta.selectionStart ?? ta.value.length; const end = ta.selectionEnd ?? ta.value.length;
      ta.value = ta.value.slice(0, start) + insert + ta.value.slice(end);
      ta.focus(); const pos = start + insert.length; ta.selectionStart = ta.selectionEnd = pos;
    });
    $$('.chat-starter').forEach(btn => btn.addEventListener('click', () => {
      const msg = btn.dataset.msg || btn.textContent.trim();
      $('#chat-message').value = msg;
      $('#chat-send').click();
    }));
    $('#chat-send').addEventListener('click', async () => {
      if (state.chatStreaming) return;
      const msg = $('#chat-message').value.trim(); if (!msg) return;
      clearGlobalError(); $('#chat-debug').textContent = '';
      appendTranscriptMessage('user', msg);
      $('#chat-message').value = '';
      const assistantDiv = appendTranscriptMessage('assistant', '');
      const contentEl = assistantDiv.querySelector('.content');
      const draftSlot = assistantDiv.querySelector('.draft-slot');
      const formSlot = assistantDiv.querySelector('.form-slot');
      state.chatStreaming = true; $('#chat-send').disabled = true; $('#chat-stream-status').textContent = 'Streaming...';
      await Api.streamChat(msg, {
        onStart: () => { $('#chat-stream-status').textContent = 'Streaming...'; },
        onToken: (tok) => { contentEl.textContent += tok; $('#chat-transcript').scrollTop = $('#chat-transcript').scrollHeight; },
        onDraft: (draft) => { draftSlot.innerHTML = renderDraftCard(draft); setOutput('chat-debug', { event: 'draft', draft }); },
        onForm: (formPayload) => { formSlot.innerHTML = renderFormCard(formPayload); initChatForms(formSlot); setOutput('chat-debug', { event: 'form', form: formPayload }); },
        onDone: (d) => { $('#chat-stream-status').textContent = 'Done'; setOutput('chat-debug', { event: 'done', data: d }); },
        onError: (err) => { $('#chat-stream-status').textContent = 'Error'; contentEl.textContent += (contentEl.textContent ? '\n' : '') + `[ERROR] ${formatError(err)}`; setOutput('chat-debug', formatError(err)); showError(err); }
      });
      state.chatStreaming = false; $('#chat-send').disabled = false;
      refreshChatOnboardingHint();
    });

    $('#chat-history-load').addEventListener('click', async () => {
      state.chatHistoryPage = 1; $('#chat-transcript').innerHTML = ''; await loadChatHistoryPage(1, false);
    });
    $('#chat-history-more').addEventListener('click', async () => {
      if (!state.chatHistoryHasNext) { setOutput('chat-debug', 'No more history pages.'); return; }
      await loadChatHistoryPage(state.chatHistoryPage + 1, true);
    });
    $('#chat-history-clear').addEventListener('click', () => safeRun(async () => {
      const res = await Api.request('/chat/history', { method: 'DELETE' });
      $('#chat-transcript').innerHTML = ''; state.chatHistoryPage = 1; state.chatHistoryHasNext = false; $('#chat-history-meta').textContent = ''; return res;
    }, 'chat-debug'));

    $('#chat-transcript').addEventListener('submit', async (e) => {
      const formEl = e.target.closest('.chat-form');
      if (!formEl) return;
      e.preventDefault();
      if (state.chatStreaming) return;
      let payload;
      try { payload = JSON.parse(formEl.dataset.formPayload || '{}'); } catch (_) { payload = {}; }
      const values = collectFormValues(formEl, payload);
      const validationErrors = validateFormValues(payload, values);
      const statusEl = formEl.querySelector('.form-status');
      formEl.querySelectorAll('.field-error').forEach(el => el.remove());
      if (validationErrors.length) {
        if (statusEl) statusEl.textContent = 'Please fix the highlighted fields.';
        const errBox = document.createElement('div');
        errBox.className = 'field-error muted small';
        errBox.style.color = 'var(--danger, #b00020)';
        errBox.textContent = validationErrors.join(' | ');
        formEl.appendChild(errBox);
        return;
      }
      const summary = `Submitted ${payload.template || payload.context || 'questionnaire'} form`;
      const formSubmission = {
        form_id: payload.form_id || '',
        context: payload.context || 'custom',
        template: payload.template || null,
        values,
      };
      clearGlobalError(); $('#chat-debug').textContent = '';
      appendTranscriptMessage('user', summary, null, '', null, formSubmission);
      const assistantDiv = appendTranscriptMessage('assistant', '');
      const contentEl = assistantDiv.querySelector('.content');
      const draftSlot = assistantDiv.querySelector('.draft-slot');
      const formSlot = assistantDiv.querySelector('.form-slot');
      formEl.querySelectorAll('input,select,textarea,button').forEach(el => el.disabled = true);
      if (statusEl) statusEl.textContent = 'Submitted';
      state.chatStreaming = true; $('#chat-send').disabled = true; $('#chat-stream-status').textContent = 'Streaming...';
      await Api.streamChat(summary, {
        onStart: () => { $('#chat-stream-status').textContent = 'Streaming...'; },
        onToken: (tok) => { contentEl.textContent += tok; $('#chat-transcript').scrollTop = $('#chat-transcript').scrollHeight; },
        onDraft: (draft) => { draftSlot.innerHTML = renderDraftCard(draft); setOutput('chat-debug', { event: 'draft', draft }); },
        onForm: (fp) => { formSlot.innerHTML = renderFormCard(fp); initChatForms(formSlot); setOutput('chat-debug', { event: 'form', form: fp }); },
        onDone: (d) => { $('#chat-stream-status').textContent = 'Done'; setOutput('chat-debug', { event: 'done', data: d }); },
        onError: (err) => { $('#chat-stream-status').textContent = 'Error'; contentEl.textContent += (contentEl.textContent ? '\n' : '') + `[ERROR] ${formatError(err)}`; setOutput('chat-debug', formatError(err)); showError(err); if (statusEl) statusEl.textContent = 'Error - you can retry'; formEl.querySelectorAll('input,select,textarea,button').forEach(el => el.disabled = false); }
      }, formSubmission);
      state.chatStreaming = false; $('#chat-send').disabled = false;
      refreshChatOnboardingHint();
    });

    $('#chat-transcript').addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-action]'); if (!btn) return;
      const action = btn.dataset.action; const code = btn.dataset.code; if (!code) return;
      try {
        if (action === 'view-plan') {
          const plan = await Api.request(`/workout-plans/${code}`);
          setOutput('chat-debug', plan); $('#plan-code').value = code; setOutput('plan-output', plan);
        } else if (action === 'activate-plan') {
          const res = await Api.request(`/workout-plans/${code}`, { method: 'PATCH', body: { status: 'active' } });
          setOutput('chat-debug', res); await refreshChatCodes();
        } else if (action === 'discard-plan') {
          const res = await Api.request(`/workout-plans/${code}`, { method: 'DELETE' });
          setOutput('chat-debug', res); await refreshChatCodes();
        }
      } catch (err) { setOutput('chat-debug', formatError(err)); showError(err); }
    });
    refreshChatOnboardingHint();
  }

  async function loadChatHistoryPage(page, appendMore) {
    try {
      const res = await Api.request('/chat/history', { query: { page, page_size: 20 } });
      const items = Array.isArray(res.data) ? res.data.slice() : [];
      items.reverse(); // chronological
      const t = $('#chat-transcript');
      if (!appendMore) t.innerHTML = '';
      if (appendMore) {
        const frag = document.createDocumentFragment();
        items.forEach(m => { const wrap = document.createElement('div'); wrap.innerHTML = renderHistoryMessageHtml(m); while (wrap.firstChild) frag.appendChild(wrap.firstChild); });
        t.insertBefore(frag, t.firstChild);
      } else {
        items.forEach(m => { const wrap = document.createElement('div'); wrap.innerHTML = renderHistoryMessageHtml(m); while (wrap.firstChild) t.appendChild(wrap.firstChild); });
        t.scrollTop = t.scrollHeight;
      }
      state.chatHistoryPage = res.pagination ? res.pagination.page : page;
      state.chatHistoryHasNext = res.pagination ? !!res.pagination.has_next : false;
      $('#chat-history-meta').textContent = res.pagination ? `Page ${res.pagination.page}/${res.pagination.total_pages} (total ${res.pagination.total}, has_next=${res.pagination.has_next})` : '';
    } catch (e) { setOutput('chat-debug', formatError(e)); showError(e); }
  }

  function renderFormSubmissionCard(fs) {
    if (!fs || typeof fs !== 'object') return '';
    const values = fs.values && typeof fs.values === 'object' ? fs.values : {};
    const rows = Object.entries(values).map(([k, v]) => `<div class="kv-row"><span class="k">${escapeHtml(k)}</span><span class="v">${escapeHtml(Array.isArray(v) ? v.join(', ') : String(v ?? ''))}</span></div>`).join('');
    const title = fs.template || fs.context || 'form submission';
    return `<div class="submission-card"><div class="muted small">Submitted ${escapeHtml(title)}</div><div class="kv-list">${rows || '<div class="muted small">No values</div>'}</div></div>`;
  }

  function renderHistoryMessageHtml(m) {
    const role = m.role || 'assistant';
    const content = m.content || '';
    const draft = m.draft || null;
    const formPayload = m.form || null;
    const formSubmission = m.form_submission || null;
    const meta = m.created_at ? new Date(m.created_at).toLocaleString() : '';
    const submissionHtml = formSubmission ? renderFormSubmissionCard(formSubmission) : '';
    return `<div class="msg ${escapeHtml(role)}"><div class="role">${escapeHtml(role)} ${meta ? `<span class="muted">(${escapeHtml(meta)})</span>` : ''}</div><div class="content">${escapeHtml(content)}</div><div class="submission-slot">${submissionHtml}</div><div class="draft-slot">${draft ? renderDraftCard(draft) : ''}</div><div class="form-slot">${formPayload ? renderFormCard(formPayload) : ''}</div></div>`;
  }

  function initReport() {
    $('#report-generate').addEventListener('click', () => safeRun(async () => {
      const res = await Api.request('/reports/generate'); renderReport(res); return res;
    }, 'report-output'));
  }

  function renderReport(data) {
    const container = $('#report-sections'); container.innerHTML = '';
    if (!data || typeof data !== 'object') { container.textContent = 'No report data'; return; }
    const sections = [
      ['Latest assessment', data.latest_assessment ?? data.assessment],
      ['Active plans', data.active_plans ?? data.plans],
      ['Goals with progress', data.goals ?? data.goals_with_progress],
      ['30-day nutrition summary', data.nutrition_summary ?? data.nutrition_30_day_summary ?? data.nutrition_summary_30_day],
      ['30-day session history', data.session_history ?? data.sessions_30_day ?? data.workout_sessions_30_day],
      ['Measurement history', data.measurement_history ?? data.measurements],
    ];
    const known = new Set(['latest_assessment','assessment','active_plans','plans','goals','goals_with_progress','nutrition_summary','nutrition_30_day_summary','nutrition_summary_30_day','session_history','sessions_30_day','workout_sessions_30_day','measurement_history','measurements']);
    sections.forEach(([title, value]) => {
      if (value === undefined) return;
      const div = document.createElement('div'); div.className = 'report-section';
      div.innerHTML = `<h3>${escapeHtml(title)}</h3><pre class="output">${escapeHtml(JSON.stringify(value, null, 2))}</pre>`;
      container.appendChild(div);
    });
    Object.keys(data).forEach(k => {
      if (known.has(k)) return;
      const div = document.createElement('div'); div.className = 'report-section';
      div.innerHTML = `<h3>${escapeHtml(k)}</h3><pre class="output">${escapeHtml(JSON.stringify(data[k], null, 2))}</pre>`;
      container.appendChild(div);
    });
  }

  function init() {
    initTabs(); initConnectionAuth(); initAssessments(); initExercises(); initRoutines(); initPlans();
    initSessions(); initNutrition(); initMeasurements(); initGoals(); initChat(); initReport();
    setStatus();
    Api.request('/health', { auth: false }).then(r => { $('#health-status').dataset.value = r.status || 'ok'; setStatus(); }).catch(()=>{ $('#health-status').dataset.value = 'unreachable'; setStatus(); });
    if (Api.getToken()) { loadMe(false).then(() => { refreshChatCodes(); refreshChatOnboardingHint(); }); }
  }

  document.addEventListener('DOMContentLoaded', init);
})();