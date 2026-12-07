function joinSession(id){if(!canJoinSession(id)){showToast('This class is not live');return false}state.liveSession=id;openDrawer('classroom');return true}
