function selfPlaceAnswer(k,v){const q=PLACE_Q[state.placeStep];if(!q||q[0]!==k||!q[2].includes(v))return false;state.placeAnswers[k]=v;state.placeStep++;render();return true}
