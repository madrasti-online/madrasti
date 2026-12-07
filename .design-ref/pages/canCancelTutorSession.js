function canCancelTutorSession(id){const c=sessionList().find(c=>c.id===id);return state.role==='tutor'&&Boolean(c&&c.mode==='Online'&&['scheduled','live'].includes(c.status))}
