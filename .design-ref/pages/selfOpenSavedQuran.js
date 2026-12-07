function selfOpenSavedQuran(kind,i){selfStartQuran(kind==='quranolder'?'older':kind==='quranrecent'?'revision':'new');qp.verse=Math.max(0,Math.min(currentSelfQuran().verses.length-1,i));render()}
