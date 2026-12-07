function selfParentGate(action){if(state.role!=='parent'){state.selfGate=String(action).slice(0,80);openDrawer('selfGate');return false}return true}
