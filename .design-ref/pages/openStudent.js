function openStudent(id){if(!classesData[state.cls]?.students.some(s=>s.id===id))return;state.page='classes';state.student=id;render();document.getElementById('main').scrollTop=0}
