function openTutorCancel(id){if(!canCancelTutorSession(id))return false;state.cancelSession=id;openDrawer('tutorCancel');return true}
