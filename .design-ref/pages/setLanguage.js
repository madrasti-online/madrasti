function setLanguage(language){if(!['English','Arabic'].includes(language))return;userPreferences[state.role]={email:true,push:true,reduced:false,...userPreferences[state.role],language};render()}
