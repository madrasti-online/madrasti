function parentConfirmVerse(i){if(state.role!=='parent'||!selfQuran.marks[i]||!selfQuran.marks[i].self)return false;selfQuran.marks[i].parent=true;return true}
