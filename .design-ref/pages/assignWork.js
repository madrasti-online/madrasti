function assignWork(target){
 const c=classesData[state.cls];if(!c)return;
 const t=document.getElementById('wTitle').value.trim(),due=document.getElementById('wDue').value;
 if(!t){showToast('Add a title first');return}if(!due){showToast('Choose a due date');return}
 const k=document.getElementById('wType').value;
 const requested=target==='all'?c.students.map(s=>s.id):target==='extra'?(state.sel||[]):target==='one'?[state.student]:[];
 const ids=[...new Set(requested)].filter(id=>c.students.some(s=>s.id===id));
 if(!ids.length){showToast('Choose at least one student');return}
 const entry={k:'work',t:k+': '+t,d:'Due '+due+' · '+document.getElementById('wSubmission').value,due,submission:document.getElementById('wSubmission').value,text:document.getElementById('wInstructions').value.trim(),resource:document.getElementById('wResource').files?.[0]?.name||''};
 ids.forEach(id=>(studentLog[id]=studentLog[id]||[]).unshift({...entry}));
 if(target==='extra')state.sel=[];closeDrawer();render();showToast(k+' added for '+(ids.length===1?findStudent(ids[0]).name:ids.length+' students'))
}
