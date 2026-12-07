function toggleTag(k){const s=findStudent(state.student);const i=s.tags.indexOf(k);i<0?s.tags.push(k):s.tags.splice(i,1);openDrawer('tags');render()}
