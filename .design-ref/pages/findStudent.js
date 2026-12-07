function findStudent(id){for(const c of Object.values(classesData)){const s=c.students.find(x=>x.id===id);if(s)return s}}
