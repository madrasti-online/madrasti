function setTheme(t){if(!['light','dark','system'].includes(t))return false;themePref=t;try{localStorage.setItem('madrasti-theme',t)}catch(e){}applyTheme();render();return true}
