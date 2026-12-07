function tutorToggleListing(id){const c=tutorData.classes.find(x=>x.id===id);if(!c)return;c.listed=!c.listed;render();showToast(c.listed?'Listed in market':'Removed from market')}
