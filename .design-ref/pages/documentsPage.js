function documentsPage(){return menuHeading('My documents')+`<div>${staffDocs[state.role].map(docRow).join('')}</div>`}
