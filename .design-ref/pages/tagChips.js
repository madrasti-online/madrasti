function tagChips(t){return t.map(k=>`<span class="status-chip student-tag ${TAGS[k][0]}">${TAGS[k][1]}</span>`).join('')}
