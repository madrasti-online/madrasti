function openClass(id){if(!classesData[id])return;state.page='classes';state.cls=id;state.student=null;state.sel=[];state.filter='all';render();document.getElementById('main').scrollTop=0}
