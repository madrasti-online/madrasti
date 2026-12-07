function selfPlacementQuestions(){return state.placeAnswers.Learn==='Quran'?PLACE_QURAN_TEST:state.placeAnswers.Learn==='Both'?PLACE_TEST.concat(PLACE_QURAN_TEST.slice(0,2)):PLACE_TEST}
