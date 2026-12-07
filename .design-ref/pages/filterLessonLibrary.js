function filterLessonLibrary(value){document.querySelectorAll('[data-library-name]').forEach(el=>{el.hidden=!el.dataset.libraryName.includes(value.toLowerCase())})}
