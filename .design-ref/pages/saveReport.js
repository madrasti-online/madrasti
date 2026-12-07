function saveReport(){
 const s=classesData[state.cls]?.students.find(s=>s.id===state.student);if(!s)return;
 const txt=document.getElementById('rText').value.trim();if(!txt){showToast('Write the report first');return}
 const shared=document.getElementById('rShare').checked,rating=document.getElementById('rRating').value;
 (studentLog[s.id]=studentLog[s.id]||[]).unshift({k:'report',t:document.getElementById('rType').value,d:rating+' · '+(shared?'Parent & staff':'Staff only'),text:txt,rating,shared});
 closeDrawer();render();showToast('Report added for '+s.name)
}
