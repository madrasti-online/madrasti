function bundleCompleted(b,id){return b.lessons.every(l=>(b.completion[id]||[]).includes(l))}
