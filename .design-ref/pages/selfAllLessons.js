function selfAllLessons(){return selfUnits.flatMap(u=>u.lessons.map(l=>({...l,unit:u.id})))}
