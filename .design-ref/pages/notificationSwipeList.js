function notificationSwipeList(role){
 const items=role==='teacher'?[['11 submissions to review','Arabic A2 · due today'],['Parent meeting at 14:30','Yousef Saleh · Online'],['New guardian message','Omar Saleh · 8 min ago']]:role==='student'?[['Homework due Friday','Arabic Reading · Pages 24–28'],['Teacher feedback ready','Arabic vocabulary quiz'],['Class reminder','Wednesday Arabic · tomorrow 18:00']]:[['School update','Parent meeting timetable changed'],['Homework due','Yousef · Arabic Reading'],['Payment receipt','£45.00 received']];
 return `<div class="swipe-hint"><span>← Delete</span><span>Mark read →</span></div>${items.map((x,i)=>swipeItem(x[0],x[1],'Read','Delete',i%2?'blue':'' )).join('')}`
}
