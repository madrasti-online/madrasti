function openQuranHw(id){if(!quranHomework.some(q=>q.id===id))return;hwStop();if(hwRec.id!==id){hwRec.url=null;hwRec.secs=0}hwRec.id=id;state.quranHw=id;state.page='quran';render()}
