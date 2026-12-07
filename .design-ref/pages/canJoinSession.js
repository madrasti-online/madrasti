function canJoinSession(id){if(inSelf())return false;const c=sessionList().find(c=>c.id===id);return Boolean(c&&c.status==='live'&&c.mode==='Online')}
