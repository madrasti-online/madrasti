function selfStopAll(){if(qp.recording&&qp.rec){qp.rec.stop()}clearInterval(qp.timer);qp.timer=null;qp.playing=false;qp.word=-1;try{window.speechSynthesis&&speechSynthesis.cancel()}catch(e){}}
