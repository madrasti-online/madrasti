function subjectOf(name){const n=String(name).toLowerCase();return /tajweed/.test(n)?'tajweed':/quran|hifz/.test(n)?'quran':/arabic/.test(n)?'arabic':/school/.test(n)?'school':'other'}
