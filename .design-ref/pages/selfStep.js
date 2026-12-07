function selfStep(d){selfStopAll();state.selfStep=Math.max(0,Math.min(2,(state.selfStep||0)+d));state.selfAnswer=null;render()}
