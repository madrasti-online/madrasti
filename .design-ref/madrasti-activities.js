(function () {
  window.createMadrastiActivities = function ({ state, classesData, children, I, render, openDrawer, closeDrawer, showToast, workForm }) {
    const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    // Preview data is intentionally isolated from Cloud authorization and storage.
    const permissions = { q4: { attendance: true, homework: false, daily_check: true } };
    const daily = {};
    const clubs = [
      { id: 'reading', name: 'Reading & Story Club', time: 'Sunday · 12:00–12:45', room: 'Library', manager: 'Nadia Ahmed · Assistant', roles: ['assistant'], description: 'Stories, shared reading and vocabulary games.', students: ['yousef', 'hamza'], published: true },
      { id: 'science', name: 'Young Explorers Club', time: 'Sunday · 12:00–12:45', room: 'Activity room', manager: 'Mariam Hassan · Teacher', roles: ['teacher'], description: 'Hands-on science and creative discovery.', students: ['adam', 'noor'], published: true },
    ];
    const register = {};
    state.assistantPermissions = permissions;
    state.clubRegistrations = clubs;
    state.clubRegister = register;
    state.dailyChecks = daily;
    const preview = () => '<div class="activity-preview"><span class="status-chip amber">Preview only</span><span>Sample staff and clubs · changes reset on reload</span></div>';
    const can = (kind, cls = state.cls) => state.role === 'teacher' || (state.role === 'assistant' && permissions[cls]?.[kind] === true);
    const assigned = id => state.role === 'teacher' || (state.role === 'assistant' && Boolean(permissions[id]));
    const getStudent = id => Object.entries(classesData).flatMap(([cls, c]) => c.students.map(s => ({ ...s, cls, className: c.name }))).find(s => s.id === id);
    const getClub = id => clubs.find(c => c.id === id);
    const managed = c => c.roles.includes(state.role);
    function openClub(id) {
      const club = getClub(id);
      if (!club || (state.role === 'parent' ? !club.published : !managed(club))) return;
      state.club = id; state.page = 'clubs'; render();
    }
    function joinClub(id, child) {
      const club = getClub(id);
      if (state.role !== 'parent' || !club?.published || !Object.hasOwn(children, child)) return;
      if (!club.students.includes(child)) club.students.push(child);
      render(); showToast('Sample registration added for ' + children[child].name);
    }
    function leaveClub(id, child) {
      const club = getClub(id);
      if (state.role !== 'parent' || !club || !Object.hasOwn(children, child)) return;
      club.students = club.students.filter(s => s !== child);
      render(); showToast('Sample registration removed');
    }
    function markClub(id, child, date, status) {
      const club = getClub(id);
      if (!club || !managed(club) || !club.students.includes(child) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !['waiting', 'collected', 'absent', 'returned'].includes(status)) return;
      const previous = register[id + ':' + date + ':' + child] || 'waiting';
      if (status === 'returned' && previous !== 'collected') { showToast('Collect this student before marking returned'); render(); return; }
      register[id + ':' + date + ':' + child] = status; render();
    }
    function setClubDate(value) { if (/^\d{4}-\d{2}-\d{2}$/.test(value)) { state.clubDate = value; render(); } }
    function clubsPage() {
      const current = getClub(state.club);
      if (current && (state.role === 'parent' ? current.published : managed(current))) return clubPage(current);
      const visible = clubs.filter(c => state.role === 'parent' ? c.published : managed(c));
      return `<div class="greeting"><div><div class="eyebrow">School activities</div><h1>${state.role === 'parent' ? 'Clubs for your kids' : 'My activity clubs'}</h1></div></div>${preview()}<div class="activity-clubs">${visible.map(c => `<button class="activity-club" onclick="openClub('${c.id}')"><div class="row"><span class="list-icon ${c.id === 'science' ? 'amber' : 'blue'}">${I.book}</span><span class="status-chip">${state.role === 'parent' ? 'Registration open' : c.students.length + ' students'}</span></div><h2>${c.name}</h2><p>${c.description}</p><div class="muted">${c.time} · ${c.room}</div><div class="muted">${c.manager}</div><span class="activity-link">${state.role === 'parent' ? 'Choose children' : 'Open collection list'} →</span></button>`).join('') || '<p class="empty-note">No clubs assigned.</p>'}</div>`;
    }
    function clubPage(c) {
      const date = state.clubDate || new Date().toLocaleDateString('en-CA');
      const heading = `<button class="btn soft" onclick="closeClub()">← Clubs</button><div class="greeting section"><div><div class="eyebrow">${c.time}</div><h1>${c.name}</h1><p class="muted">${c.room} · ${c.manager}</p></div></div>${preview()}`;
      if (state.role === 'parent') return heading + `<p class="activity-description">${c.description}</p><div class="section"><div class="section-head"><h2>Your children</h2></div>${Object.entries(children).map(([id, child]) => `<div class="list-item"><span class="avatar">${child.avatar}</span><div class="list-body"><b>${child.name}</b><small>${c.students.includes(id) ? 'Registered' : 'Not registered'}</small></div><button class="btn ${c.students.includes(id) ? '' : 'primary'}" onclick="${c.students.includes(id) ? 'leaveClub' : 'joinClub'}('${c.id}','${id}')">${c.students.includes(id) ? 'Withdraw' : 'Register'}</button></div>`).join('')}</div>`;
      const groups = {};
      c.students.forEach(id => { const s = getStudent(id); if (s) (groups[s.cls] ||= []).push(s); });
      const collected = c.students.filter(id => register[c.id + ':' + date + ':' + id] === 'collected').length;
      const returned = c.students.filter(id => register[c.id + ':' + date + ':' + id] === 'returned').length;
      return heading + `<div class="field section"><label for="clubDate">Activity date</label><input id="clubDate" type="date" value="${date}" onchange="setClubDate(this.value)"></div><div class="activity-counts"><span><b>${c.students.length}</b> Registered</span><span><b>${collected}</b> Collected</span><span><b>${returned}</b> Returned</span></div>${Object.entries(groups).map(([cls, students]) => `<section class="section"><div class="section-head"><h2>Collect from ${classesData[cls].name}</h2><span class="status-chip blue">${students.length}</span></div>${students.map(s => { const status = register[c.id + ':' + date + ':' + s.id] || 'waiting'; return `<div class="list-item activity-register-row"><span class="avatar">${s.name.split(' ').map(x => x[0]).join('')}</span><div class="list-body"><b>${s.name}</b><small>${status === 'waiting' ? 'Waiting in class' : status.charAt(0).toUpperCase() + status.slice(1)}</small></div><select aria-label="Status for ${s.name}" onchange="markClub('${c.id}','${s.id}','${date}',this.value)">${['waiting', 'collected', 'absent', 'returned'].map(v => `<option value="${v}" ${v === status ? 'selected' : ''}>${v.charAt(0).toUpperCase() + v.slice(1)}</option>`).join('')}</select></div>`; }).join('')}</section>`);
    }
    function closeClub() { state.club = null; render(); }
    function grantPermission(cls, kind, enabled) {
      if (state.role !== 'teacher' || !permissions[cls] || !['attendance', 'homework', 'daily_check'].includes(kind)) return;
      permissions[cls][kind] = Boolean(enabled); render();
    }
    function permissionPage() {
      return `<div class="greeting"><div><div class="eyebrow">Teaching team</div><h1>Assistant permissions</h1></div></div>${preview()}<div class="section row"><div class="avatar blue">NA</div><div class="list-body"><b>Nadia Ahmed</b><small>Assistant · Quran Level 4</small></div><span class="status-chip blue">Limited access</span></div><div class="section">${[['attendance', 'Attendance'], ['homework', 'Assign homework'], ['daily_check', 'Daily homework & activity checks']].map(([key, label]) => `<label class="activity-permission"><span>${label}</span><input role="switch" aria-label="${label}" type="checkbox" ${permissions.q4[key] ? 'checked' : ''} onchange="grantPermission('q4','${key}',this.checked)"></label>`).join('')}</div><div class="section muted">School administration, club creation and private reports are not included.</div>`;
    }
    function assistantHome() {
      return `<div class="greeting"><div><div class="eyebrow">Assistant workspace</div><h1>Hello, Nadia</h1></div><span class="avatar blue">NA</span></div>${preview()}<div class="section activity-summary"><span class="status-chip blue">Assigned class</span><h2>Quran Level 4</h2><p class="muted">Supporting Mariam Hassan · ${classesData.q4.students.length} students</p></div><div class="section quick-grid">${can('attendance', 'q4') ? `<button class="quick" onclick="openAssistantChecks('attendance')">${I.check}<b>Attendance</b><small>Assigned class register</small></button>` : ''}${can('homework', 'q4') ? `<button class="quick" onclick="openAssistantHomework('q4')">${I.file}<b>Homework</b><small>Whole-class assignment</small></button>` : ''}${can('daily_check', 'q4') ? `<button class="quick" onclick="openAssistantChecks('daily_check')">${I.file}<b>Daily checks</b><small>Homework and practice</small></button>` : ''}<button class="quick" onclick="go('clubs')">${I.people}<b>My clubs</b><small>Registered students</small></button><button class="quick" onclick="go('classes')">${I.book}<b>My class</b><small>Student list</small></button></div>`;
    }
    function assistantClasses() {
      return `<div class="greeting"><div><div class="eyebrow">Assistant</div><h1>Assigned students</h1></div></div>${preview()}${Object.keys(permissions).map(cls => `<section class="section"><div class="section-head"><h2>${classesData[cls].name}</h2></div>${classesData[cls].students.map(s => `<div class="list-item"><div class="avatar">${s.name.split(' ').map(x => x[0]).join('')}</div><div class="list-body"><b>${s.name}</b><small>Homework ${s.hw}</small></div></div>`).join('')}${can('homework', cls) ? `<button class="btn primary full" onclick="openAssistantHomework('${cls}')">Assign class homework</button>` : ''}</section>`).join('')}`;
    }
    function openAssistantHomework(cls) { if (!can('homework', cls) || !assigned(cls)) return; state.cls = cls; openDrawer('hwAll'); }
    function openAssistantChecks(kind) { state.checkKind = kind; state.page = 'checks'; render(); }
    function markDaily(cls, child, kind, date, value) {
      const options = kind === 'attendance' ? ['not_set', 'present', 'late', 'absent'] : ['not_set', 'done', 'needs_support', 'not_done'];
      if (!can(kind, cls) || !classesData[cls]?.students.some(s => s.id === child) || !options.includes(value) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      daily[cls + ':' + child + ':' + kind + ':' + date] = value; render();
    }
    function checksPage() {
      const allowed = ['attendance', 'daily_check'].filter(k => can(k, 'q4'));
      if (!allowed.length) return `<div class="greeting"><h1>Daily checks</h1></div>${preview()}<p class="empty-note section">No check permissions assigned.</p>`;
      const kind = allowed.includes(state.checkKind) ? state.checkKind : allowed[0];
      const date = state.checkDate || new Date().toLocaleDateString('en-CA');
      const labels = { attendance: 'Attendance', daily_check: 'Daily homework & practice' };
      const options = kind === 'attendance' ? ['not_set', 'present', 'late', 'absent'] : ['not_set', 'done', 'needs_support', 'not_done'];
      return `<div class="greeting"><div><div class="eyebrow">Quran Level 4</div><h1>Daily checks</h1></div></div>${preview()}<div class="segment section">${allowed.map(k => `<button class="${k === kind ? 'active' : ''}" onclick="openAssistantChecks('${k}')">${labels[k]}</button>`).join('')}</div><div class="field section"><label for="checkDate">Date</label><input type="date" id="checkDate" value="${date}" onchange="setCheckDate(this.value)"></div>${classesData.q4.students.map(s => `<div class="list-item activity-register-row"><div class="list-body"><b>${s.name}</b></div><select aria-label="${labels[kind]} for ${s.name}" onchange="markDaily('q4','${s.id}','${kind}','${date}',this.value)">${options.map(v => `<option value="${v}" ${daily['q4:' + s.id + ':' + kind + ':' + date] === v ? 'selected' : ''}>${v.replaceAll('_', ' ')}</option>`).join('')}</select></div>`).join('')}`;
    }
    function setCheckDate(date) { if (/^\d{4}-\d{2}-\d{2}$/.test(date)) { state.checkDate = date; render(); } }
    function assistantAccount() { return `<div class="greeting"><div><div class="eyebrow">Assistant account</div><h1>Nadia Ahmed</h1></div></div>${preview()}<div class="section"><h2>My permissions</h2>${Object.entries(permissions.q4).map(([k, enabled]) => `<div class="list-item"><div class="list-body"><b>${esc(k.replaceAll('_', ' '))}</b></div><span class="status-chip ${enabled ? '' : 'amber'}">${enabled ? 'Allowed' : 'Not granted'}</span></div>`).join('')}</div>`; }
    Object.assign(window, { openClub, closeClub, joinClub, leaveClub, markClub, setClubDate, grantPermission, openAssistantChecks, openAssistantHomework, markDaily, setCheckDate });
    return { can, assigned, preview, clubsPage, permissionPage, assistantHome, assistantClasses, checksPage, assistantAccount };
  };
})();