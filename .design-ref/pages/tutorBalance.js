function tutorBalance(){return Math.round((tutorData.sales.reduce((sum,s)=>sum+s.gross-s.fee,0)-tutorData.payouts.reduce((sum,p)=>sum+p.amount,0))*100)/100}
